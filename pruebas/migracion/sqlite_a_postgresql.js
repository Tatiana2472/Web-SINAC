import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool } = pg;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const ejecutar = process.argv.includes('--execute');
const sourceArg = process.argv.find((arg) => arg.startsWith('--source='));
if (!sourceArg) throw new Error('Debe indicar --source=RUTA_EXPLICITA; no se selecciona automaticamente una SQLite del repositorio.');
const sourceDbPath = path.resolve(sourceArg.slice('--source='.length));
const repoDatabaseDir = path.resolve(rootDir, 'database') + path.sep;

function configPostgres() {
  if (process.env.DATABASE_URL) {
    const url = new URL(process.env.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
      throw new Error('DATABASE_URL debe usar postgres:// o postgresql://');
    }
    if (!url.hostname || !url.username || !url.password) {
      throw new Error('DATABASE_URL incompleta');
    }
    return {
      host: url.hostname,
      port: Number(url.port || 5432),
      database: decodeURIComponent(url.pathname.slice(1)),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      ssl: { rejectUnauthorized: true, servername: url.hostname },
    };
  }

  const required = ['DB_HOST', 'DB_PORT', 'DB_DATABASE', 'DB_USERNAME', 'DB_PASSWORD'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Faltan variables PostgreSQL: ${missing.join(', ')}`);

  const local = ['127.0.0.1', 'localhost'].includes(process.env.DB_HOST.toLowerCase());
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    ...(String(process.env.PGSSLMODE || '').toLowerCase() === 'require' || !local
      ? { ssl: { rejectUnauthorized: true, servername: process.env.DB_HOST } }
      : {}),
  };
}

function validarFilas(db) {
  const integridad = db.prepare('PRAGMA integrity_check;').get().integrity_check;
  if (integridad !== 'ok') throw new Error(`SQLite integrity_check falló: ${integridad}`);

  const required = ['id', 'codigo_reserva', 'parque_id', 'nombre_visitante', 'email_visitante',
    'telefono_visitante', 'cantidad_visitantes', 'fecha_visita', 'monto_total', 'estado', 'created_at'];
  const columns = db.prepare('PRAGMA table_info(reservaciones);').all().map((row) => row.name);
  const missing = required.filter((name) => !columns.includes(name));
  if (missing.length) throw new Error(`Esquema SQLite incompleto. Faltan columnas: ${missing.join(', ')}`);

  const rows = db.prepare(`
    SELECT id, codigo_reserva, parque_id, nombre_visitante, email_visitante,
           telefono_visitante, cantidad_visitantes, fecha_visita, monto_total, estado, created_at
    FROM reservaciones ORDER BY id ASC
  `).all();

  const seen = new Set();
  const errores = [];
  for (const row of rows) {
    const problemas = [];
    if (!row.codigo_reserva || String(row.codigo_reserva).trim() === '') problemas.push('codigo_reserva vacío');
    else if (seen.has(row.codigo_reserva)) problemas.push('codigo_reserva duplicado');
    else seen.add(row.codigo_reserva);
    if (!row.nombre_visitante || String(row.nombre_visitante).trim() === '') problemas.push('nombre vacío');
    if (!row.email_visitante || String(row.email_visitante).trim() === '') problemas.push('email vacío');
    if (!row.fecha_visita || String(row.fecha_visita).trim() === '') problemas.push('fecha vacía');
    if (!Number.isSafeInteger(Number(row.cantidad_visitantes)) || Number(row.cantidad_visitantes) < 1 || Number(row.cantidad_visitantes) > 100) problemas.push('cantidad inválida: debe estar entre 1 y 100');
    const monto = Number(row.monto_total);
    if (row.monto_total === null || row.monto_total === undefined || !Number.isFinite(monto) || monto < 0) problemas.push('monto inválido: debe ser numérico y no negativo');
    if (row.created_at === null || row.created_at === undefined || Number.isNaN(new Date(row.created_at).getTime())) problemas.push('created_at inválido');
    if (problemas.length) errores.push({ id: row.id, codigo_reserva: row.codigo_reserva, problemas });
  }

  return { integridad, rows, errores, uniqueCodes: seen.size };
}

function valoresComparables(row) {
  return [row.parque_id ?? null, row.nombre_visitante, row.email_visitante,
    row.telefono_visitante ?? null, Number(row.cantidad_visitantes), row.fecha_visita,
    Number(row.monto_total), row.estado || 'Pendiente',
    row.created_at ? new Date(row.created_at).toISOString() : null];
}

function sonIguales(origen, destino) {
  return JSON.stringify(valoresComparables(origen)) === JSON.stringify(valoresComparables(destino));
}

async function main() {
  if (!fs.existsSync(sourceDbPath)) throw new Error(`No existe la base SQLite: ${sourceDbPath}`);
  if (ejecutar && sourceDbPath.toLowerCase().startsWith(repoDatabaseDir.toLowerCase())) {
    throw new Error('Ejecucion bloqueada: una SQLite dentro del repositorio no puede ser origen de una migracion real.');
  }

  const db = new DatabaseSync(sourceDbPath, { readOnly: true });
  let validacion;
  try {
    validacion = validarFilas(db);
  } finally {
    db.close();
  }

  if (validacion.errores.length) {
    throw new Error(`Validación SQLite falló con ${validacion.errores.length} registro(s) inválido(s); no se realizará ninguna escritura`);
  }

  const total = validacion.rows.length;
  const hash = crypto.createHash('sha256');
  for (const row of validacion.rows) hash.update(JSON.stringify(row));

  const report = {
    timestamp: new Date().toISOString(),
    mode: ejecutar ? 'EXECUTE_SOLICITADO' : 'DRY_RUN',
    sourceDbPath,
    sourceCount: total,
    uniqueSourceCodes: validacion.uniqueCodes,
    integrityCheck: validacion.integridad,
    sourceRowsChecksumSha256: hash.digest('hex'),
    errors: [],
    targetCountBefore: null,
    targetCountAfter: null,
    migratedOrUpdated: null,
    conflicts: [],
  };

  const pgConfig = configPostgres();
  const pool = new Pool({ ...pgConfig, max: 3, connectionTimeoutMillis: 15000 });

  try {
    const connection = await pool.query('SELECT current_database() AS database_name, inet_server_addr() AS server_addr');
    const databaseName = connection.rows[0].database_name;

    let confirmSource = '';
    if (ejecutar) {
      const confirmArg = process.argv.find((arg) => arg.startsWith('--confirm-target='));
      const confirmTarget = confirmArg ? confirmArg.slice('--confirm-target='.length) : '';
      const confirmSourceArg = process.argv.find((arg) => arg.startsWith('--confirm-source='));
      confirmSource = confirmSourceArg ? path.resolve(confirmSourceArg.slice('--confirm-source='.length)) : '';
      if (process.env.SINAC_MIGRATION_AUTHORIZED !== '1') {
        throw new Error('Ejecución bloqueada: configure SINAC_MIGRATION_AUTHORIZED=1 explícitamente');
      }
      if (!confirmTarget || confirmTarget !== databaseName) {
        throw new Error(`Ejecución bloqueada: confirme exactamente --confirm-target=${databaseName}`);
      }
    }

    if (ejecutar && (!confirmSource || confirmSource !== sourceDbPath)) {
      throw new Error(`Execution blocked: confirm exactly --confirm-source=${sourceDbPath}`);
    }

    const tableExists = await pool.query("SELECT to_regclass('public.reservaciones') IS NOT NULL AS exists");
    if (!ejecutar && tableExists.rows[0].exists) {
      const existingRows = await pool.query(`SELECT id, codigo_reserva, parque_id, nombre_visitante,
        email_visitante, telefono_visitante, cantidad_visitantes, fecha_visita, monto_total, estado, created_at
        FROM reservaciones WHERE codigo_reserva = ANY($1::text[])`,
      [validacion.rows.map((row) => row.codigo_reserva)]);
      const byCode = new Map(existingRows.rows.map((row) => [row.codigo_reserva, row]));
      for (const row of validacion.rows) {
        const existing = byCode.get(row.codigo_reserva);
        if (existing && !sonIguales(row, existing)) report.conflicts.push({ codigo_reserva: row.codigo_reserva });
      }
      if (report.conflicts.length) throw new Error('Conflictos de codigo_reserva; no se sobrescribiran datos');
    }

    if (ejecutar) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS reservaciones (
          id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
          codigo_reserva TEXT NOT NULL UNIQUE,
          parque_id TEXT,
          nombre_visitante TEXT NOT NULL,
          email_visitante TEXT NOT NULL,
          telefono_visitante TEXT,
          cantidad_visitantes INTEGER NOT NULL DEFAULT 1,
          fecha_visita TEXT NOT NULL,
          monto_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
          estado TEXT NOT NULL DEFAULT 'Pendiente',
          created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
          CONSTRAINT reservaciones_codigo_no_vacio_check CHECK (btrim(codigo_reserva) <> ''),
          CONSTRAINT reservaciones_nombre_no_vacio_check CHECK (btrim(nombre_visitante) <> ''),
          CONSTRAINT reservaciones_email_no_vacio_check CHECK (btrim(email_visitante) <> ''),
          CONSTRAINT reservaciones_fecha_no_vacia_check CHECK (btrim(fecha_visita) <> ''),
          CONSTRAINT reservaciones_cantidad_check CHECK (cantidad_visitantes BETWEEN 1 AND 100),
          CONSTRAINT reservaciones_monto_check CHECK (monto_total >= 0),
          CONSTRAINT reservaciones_estado_no_vacio_check CHECK (btrim(estado) <> '')
        )
      `);
    }

    const tableExistsAfter = await pool.query("SELECT to_regclass('public.reservaciones') IS NOT NULL AS exists");
    if (!ejecutar && tableExistsAfter.rows[0].exists) {
      const before = await pool.query('SELECT COUNT(*)::int AS count FROM reservaciones');
      report.targetCountBefore = before.rows[0].count;
    }

    if (ejecutar) {
      const client = await pool.connect();
      let transaccionIniciada = false;
      try {
        await client.query('BEGIN');
        transaccionIniciada = true;
        if (tableExistsAfter.rows[0].exists) {
          const before = await client.query('SELECT COUNT(*)::int AS count FROM reservaciones');
          report.targetCountBefore = before.rows[0].count;
        }
        const existingRows = await client.query(`SELECT id, codigo_reserva, parque_id, nombre_visitante,
          email_visitante, telefono_visitante, cantidad_visitantes, fecha_visita, monto_total, estado, created_at
          FROM reservaciones WHERE codigo_reserva = ANY($1::text[])`,
        [validacion.rows.map((row) => row.codigo_reserva)]);
        const byCode = new Map(existingRows.rows.map((row) => [row.codigo_reserva, row]));
        for (const row of validacion.rows) {
          const existing = byCode.get(row.codigo_reserva);
          if (existing && !sonIguales(row, existing)) {
            throw new Error(`Conflicto de codigo_reserva; no se sobrescribiran datos: ${row.codigo_reserva}`);
          }
        }

        let migrated = 0;
        for (const row of validacion.rows) {
          const existing = await client.query('SELECT id FROM reservaciones WHERE codigo_reserva=$1', [row.codigo_reserva]);
          if (existing.rowCount === 0) {
            const idCollision = await client.query('SELECT 1 FROM reservaciones WHERE id=$1', [row.id]);
            const idValue = idCollision.rowCount === 0 ? row.id : null;
            if (idValue === null) {
              await client.query(`
                INSERT INTO reservaciones (codigo_reserva, parque_id, nombre_visitante, email_visitante,
                  telefono_visitante, cantidad_visitantes, fecha_visita, monto_total, estado, created_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
              `, [row.codigo_reserva, row.parque_id, row.nombre_visitante, row.email_visitante,
                row.telefono_visitante, row.cantidad_visitantes, row.fecha_visita,
                row.monto_total, row.estado || 'Pendiente', row.created_at]);
            } else {
              await client.query(`
                INSERT INTO reservaciones (id,codigo_reserva,parque_id,nombre_visitante,email_visitante,
                  telefono_visitante,cantidad_visitantes,fecha_visita,monto_total,estado,created_at)
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
              `, [row.id, row.codigo_reserva, row.parque_id, row.nombre_visitante, row.email_visitante,
                row.telefono_visitante, row.cantidad_visitantes, row.fecha_visita,
                row.monto_total, row.estado || 'Pendiente', row.created_at]);
            }
            migrated += 1;
          }
        }
        await client.query(`
          SELECT setval(
            pg_get_serial_sequence('reservaciones','id'),
            COALESCE((SELECT MAX(id) FROM reservaciones), 1),
            true
          )
        `);
        await client.query('COMMIT');
        transaccionIniciada = false;
        report.migratedOrUpdated = migrated;
      } catch (error) {
        if (transaccionIniciada) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            console.error('[MIGRACION] Error al revertir:', rollbackError.message);
          }
        }
        throw error;
      } finally {
        client.release();
      }
    }

    if (tableExistsAfter.rows[0].exists) {
      const after = await pool.query('SELECT COUNT(*)::int AS count FROM reservaciones');
      report.targetCountAfter = after.rows[0].count;

      const duplicateTarget = await pool.query('SELECT COUNT(*)::int AS count FROM (SELECT codigo_reserva FROM reservaciones GROUP BY codigo_reserva HAVING COUNT(*)>1) d');
      if (duplicateTarget.rows[0].count !== 0) throw new Error('PostgreSQL contiene códigos duplicados después de la operación');
    }

    console.log(JSON.stringify({
      estado: ejecutar ? 'EJECUCION_COMPLETADA_EN_TRANSACCION' : 'VALIDACION_COMPLETADA_SIN_ESCRITURA',
      baseOrigen: path.basename(sourceDbPath),
      baseDestino: databaseName,
      origen: report.sourceCount,
      destinosAntes: report.targetCountBefore,
      destinosDespues: report.targetCountAfter,
      chequeoIntegridad: report.integrityCheck,
      filasProcesadas: report.migratedOrUpdated,
    }, null, 2));

    const reportDir = path.join(__dirname, 'evidencias');
    fs.mkdirSync(reportDir, { recursive: true });
    fs.writeFileSync(path.join(reportDir, 'ultimo_resultado_migracion.json'), JSON.stringify(report, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
