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

function getArg(name) {
  const item = process.argv.find((value) => value.startsWith(`--${name}=`));
  return item ? item.slice(name.length + 3) : '';
}

const sourceSha256Arg = getArg('source-sha256').trim().toLowerCase();
const provenanceManifestPath = getArg('provenance-manifest')
  ? path.resolve(getArg('provenance-manifest'))
  : '';
const responsible = getArg('responsible').trim();
const cutoverDate = getArg('cutover-date').trim();
const confirmTargetHost = getArg('confirm-target-host').trim().toLowerCase();
const confirmTargetPort = getArg('confirm-target-port').trim();
const confirmTargetDatabase = getArg('confirm-target').trim();

if (!/^[0-9a-f]{64}$/.test(sourceSha256Arg)) {
  throw new Error('Debe indicar --source-sha256=SHA256_DEL_ARCHIVO_SQLITE_COMPLETO.');
}
if (ejecutar && (!provenanceManifestPath || !responsible || !cutoverDate)) {
  throw new Error('La ejecución real requiere --provenance-manifest, --responsible y --cutover-date.');
}
if (ejecutar && provenanceManifestPath && fs.existsSync(provenanceManifestPath)) {
  throw new Error(`El manifiesto de procedencia ya existe y no se sobrescribirá: ${provenanceManifestPath}`);
}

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
  const seenIds = new Set();
  const errores = [];
  for (const row of rows) {
    const problemas = [];
    const id = Number(row.id);
    if (!Number.isSafeInteger(id) || id < 1 || seenIds.has(id)) problemas.push('id inválido o duplicado');
    else seenIds.add(id);
    if (!row.codigo_reserva || String(row.codigo_reserva).trim() === '') problemas.push('codigo_reserva vacío');
    else if (seen.has(row.codigo_reserva)) problemas.push('codigo_reserva duplicado');
    else seen.add(row.codigo_reserva);
    if (!row.nombre_visitante || String(row.nombre_visitante).trim() === '') problemas.push('nombre vacío');
    if (!row.email_visitante || String(row.email_visitante).trim() === '') problemas.push('email vacío');
    if (!row.fecha_visita || String(row.fecha_visita).trim() === '') problemas.push('fecha vacía');
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(String(row.fecha_visita)) || Number.isNaN(new Date(`${row.fecha_visita}T00:00:00Z`).getTime()) || new Date(`${row.fecha_visita}T00:00:00Z`).toISOString().slice(0, 10) !== row.fecha_visita) problemas.push('fecha inválida');
    if (row.email_visitante && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(row.email_visitante).trim())) problemas.push('email inválido');
    if (row.telefono_visitante && !/^[\d+()\s-]+$/.test(String(row.telefono_visitante).trim())) problemas.push('teléfono inválido');
    if (!Number.isSafeInteger(Number(row.cantidad_visitantes)) || Number(row.cantidad_visitantes) < 1 || Number(row.cantidad_visitantes) > 100) problemas.push('cantidad inválida: debe estar entre 1 y 100');
    const monto = Number(row.monto_total);
    if (row.monto_total === null || row.monto_total === undefined || !Number.isFinite(monto) || monto < 0 || monto > 9999999999.99 || Math.abs(monto - Math.round(monto * 100) / 100) > 1e-8) problemas.push('monto inválido: debe ser numérico, no negativo y compatible con NUMERIC(12,2)');
    if (!row.estado || String(row.estado).trim() === '') problemas.push('estado vacío');
    if (row.created_at === null || row.created_at === undefined || Number.isNaN(new Date(row.created_at).getTime())) problemas.push('created_at inválido');
    if (problemas.length) errores.push({ id: row.id, codigo_reserva: row.codigo_reserva, problemas });
  }

  return { integridad, rows, errores, uniqueCodes: seen.size, uniqueIds: seenIds.size };
}

function valoresComparables(row) {
  return [row.parque_id ?? null, row.nombre_visitante, row.email_visitante,
    row.telefono_visitante ?? null, Number(row.cantidad_visitantes), row.fecha_visita,
    Number(row.monto_total), row.estado || 'Pendiente',
    row.created_at ? new Date(row.created_at).toISOString() : null];
}

function sonIguales(origen, destino) {
  return Number(origen.id) === Number(destino.id) &&
    JSON.stringify(valoresComparables(origen)) === JSON.stringify(valoresComparables(destino));
}

const expectedColumns = {
  id: { data_type: 'bigint', is_nullable: 'NO' },
  codigo_reserva: { data_type: 'text', is_nullable: 'NO' },
  parque_id: { data_type: 'text', is_nullable: 'YES' },
  nombre_visitante: { data_type: 'text', is_nullable: 'NO' },
  email_visitante: { data_type: 'text', is_nullable: 'NO' },
  telefono_visitante: { data_type: 'text', is_nullable: 'YES' },
  cantidad_visitantes: { data_type: 'integer', is_nullable: 'NO' },
  fecha_visita: { data_type: 'text', is_nullable: 'NO' },
  monto_total: { data_type: 'numeric', is_nullable: 'NO' },
  estado: { data_type: 'text', is_nullable: 'NO' },
  created_at: { data_type: 'timestamp with time zone', is_nullable: 'NO' },
};

async function validarEsquemaDestino(client) {
  const result = await client.query(`
    SELECT column_name, data_type, is_nullable, is_identity
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'reservaciones'
    ORDER BY ordinal_position
  `);
  const actual = new Map(result.rows.map((row) => [row.column_name, row]));
  const mismatches = [];
  for (const [name, expected] of Object.entries(expectedColumns)) {
    const column = actual.get(name);
    if (!column || column.data_type !== expected.data_type || column.is_nullable !== expected.is_nullable) {
      mismatches.push(name);
    }
  }
  if (mismatches.length || actual.size !== Object.keys(expectedColumns).length) {
    throw new Error(`Esquema PostgreSQL incompatible en reservaciones: ${mismatches.join(', ') || 'columnas adicionales o faltantes'}`);
  }

  const idColumn = actual.get('id');
  if (!idColumn || idColumn.is_identity !== 'YES') {
    throw new Error('Esquema PostgreSQL incompatible: id debe ser GENERATED ... AS IDENTITY');
  }

  const sequence = await client.query("SELECT pg_get_serial_sequence('reservaciones', 'id') AS sequence_name");
  if (!sequence.rows[0]?.sequence_name) {
    throw new Error('Esquema PostgreSQL incompatible: reservaciones.id no tiene secuencia asociada');
  }

  const constraints = await client.query(`
    SELECT conname, contype
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public' AND t.relname = 'reservaciones'
      AND (c.conname = ANY($1::text[]) OR c.contype = 'u')
  `, [[
    'reservaciones_pkey',
    'reservaciones_codigo_no_vacio_check',
    'reservaciones_nombre_no_vacio_check',
    'reservaciones_email_no_vacio_check',
    'reservaciones_fecha_no_vacia_check',
    'reservaciones_cantidad_check',
    'reservaciones_monto_check',
    'reservaciones_estado_no_vacio_check',
  ]]);
  if (constraints.rowCount < 9 || !constraints.rows.some((row) => row.contype === 'u')) {
    throw new Error('Esquema PostgreSQL incompatible: faltan restricciones obligatorias de reservaciones.');
  }
}

async function compararDestinoConOrigen(client, rows) {
  const result = await client.query(`
    SELECT id, codigo_reserva, parque_id, nombre_visitante, email_visitante,
           telefono_visitante, cantidad_visitantes, fecha_visita, monto_total, estado, created_at
    FROM reservaciones ORDER BY id ASC
  `);
  const targetCodes = new Set(result.rows.map((row) => row.codigo_reserva));
  const sourceCodes = new Set(rows.map((row) => row.codigo_reserva));
  const missing = [...sourceCodes].filter((code) => !targetCodes.has(code));
  const extra = [...targetCodes].filter((code) => !sourceCodes.has(code));
  const targetById = new Map(result.rows.map((row) => [Number(row.id), row]));
  const idMismatches = rows.filter((row) => {
    const target = targetById.get(Number(row.id));
    return target && !sonIguales(row, target);
  });
  if (missing.length || extra.length || idMismatches.length) {
    throw new Error(`Verificación final falló: códigos faltantes=${missing.length}, códigos extra=${extra.length}, IDs/contenido incompatibles=${idMismatches.length}`);
  }
  return { targetCount: result.rowCount, targetUniqueCodes: targetCodes.size, extraCodes: extra.length };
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

  const sourceFile = fs.readFileSync(sourceDbPath);
  const sourceSha256 = crypto.createHash('sha256').update(sourceFile).digest('hex');
  if (sourceSha256 !== sourceSha256Arg) {
    throw new Error(`SHA-256 SQLite no coincide: esperado ${sourceSha256Arg}, calculado ${sourceSha256}`);
  }

  const total = validacion.rows.length;
  const hash = crypto.createHash('sha256');
  for (const row of validacion.rows) hash.update(JSON.stringify(row));

  const report = {
    timestamp: new Date().toISOString(),
    mode: ejecutar ? 'EXECUTE_SOLICITADO' : 'DRY_RUN',
    sourceDbPath,
    sourceSha256,
    sourceSizeBytes: sourceFile.length,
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
    const targetHost = pgConfig.host.toLowerCase();
    const targetPort = String(pgConfig.port);

    let confirmSource = '';
    if (ejecutar) {
      const confirmSourceArg = process.argv.find((arg) => arg.startsWith('--confirm-source='));
      confirmSource = confirmSourceArg ? path.resolve(confirmSourceArg.slice('--confirm-source='.length)) : '';
      if (process.env.SINAC_MIGRATION_AUTHORIZED !== '1') {
        throw new Error('Ejecución bloqueada: configure SINAC_MIGRATION_AUTHORIZED=1 explícitamente');
      }
      if (!confirmTargetDatabase || confirmTargetDatabase !== databaseName) {
        throw new Error(`Ejecución bloqueada: confirme exactamente --confirm-target=${databaseName}`);
      }
      if (!confirmTargetHost || confirmTargetHost !== targetHost) {
        throw new Error(`Ejecución bloqueada: confirme exactamente --confirm-target-host=${targetHost}`);
      }
      if (!confirmTargetPort || confirmTargetPort !== targetPort) {
        throw new Error(`Ejecución bloqueada: confirme exactamente --confirm-target-port=${targetPort}`);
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
    if (ejecutar && !tableExistsAfter.rows[0].exists) {
      throw new Error('No se pudo verificar la tabla reservaciones después de preparar el destino.');
    }
    if (tableExistsAfter.rows[0].exists) {
      const schemaClient = await pool.connect();
      try {
        await validarEsquemaDestino(schemaClient);
      } finally {
        schemaClient.release();
      }
    }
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
            if (idCollision.rowCount !== 0) {
              throw new Error(`Conflicto de id; no se puede conservar el identificador de origen: ${row.id}`);
            }
            await client.query(`
              INSERT INTO reservaciones (id,codigo_reserva,parque_id,nombre_visitante,email_visitante,
                telefono_visitante,cantidad_visitantes,fecha_visita,monto_total,estado,created_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            `, [row.id, row.codigo_reserva, row.parque_id, row.nombre_visitante, row.email_visitante,
              row.telefono_visitante, row.cantidad_visitantes, row.fecha_visita,
              row.monto_total, row.estado, row.created_at]);
            migrated += 1;
          }
        }
        const duplicateTarget = await client.query('SELECT COUNT(*)::int AS count FROM (SELECT codigo_reserva FROM reservaciones GROUP BY codigo_reserva HAVING COUNT(*)>1) d');
        if (duplicateTarget.rows[0].count !== 0) {
          throw new Error('PostgreSQL contiene códigos duplicados antes del COMMIT');
        }
        await compararDestinoConOrigen(client, validacion.rows);
        await client.query(`
          SELECT setval(
            pg_get_serial_sequence('reservaciones','id'),
            COALESCE((SELECT MAX(id) FROM reservaciones), 1),
            COALESCE((SELECT COUNT(*) > 0 FROM reservaciones), false)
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
      if (duplicateTarget.rows[0].count !== 0) {
        throw new Error('PostgreSQL contiene códigos duplicados después de la operación');
      }
      await compararDestinoConOrigen(pool, validacion.rows);
    }

    report.targetDb = databaseName;
    report.targetHost = targetHost;
    report.targetPort = Number(targetPort);

    if (ejecutar && provenanceManifestPath) {
      const manifest = {
        schema: 'SINAC_SQLITE_PROVENANCE_V2',
        generatedAt: new Date().toISOString(),
        cutoverDate,
        responsible,
        sourcePath: sourceDbPath,
        sourceSha256,
        sourceSizeBytes: sourceFile.length,
        sqliteIntegrity: validacion.integridad,
        reservationCount: total,
        uniqueReservationCodes: validacion.uniqueCodes,
        maxReservationId: validacion.rows.length ? Math.max(...validacion.rows.map((row) => Number(row.id))) : null,
        executionRequested: true,
        productionExecution: false,
        target: { host: targetHost, port: Number(targetPort), database: databaseName },
        note: 'Manifiesto de procedencia generado sin filas personales ni secretos; no se sobrescribe ni acredita producción por sí solo.',
      };
      fs.mkdirSync(path.dirname(provenanceManifestPath), { recursive: true });
      fs.writeFileSync(provenanceManifestPath, JSON.stringify(manifest, null, 2), { encoding: 'utf8', flag: 'wx' });
      report.provenanceManifest = provenanceManifestPath;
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
