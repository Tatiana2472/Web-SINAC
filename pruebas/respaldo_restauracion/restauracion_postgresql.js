import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PG_BIN_DIR = process.env.PG_BIN_DIR || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const pgRestoreBin = fs.existsSync(path.join(PG_BIN_DIR, 'pg_restore.exe'))
  ? path.join(PG_BIN_DIR, 'pg_restore.exe')
  : 'pg_restore';
const psqlBin = fs.existsSync(path.join(PG_BIN_DIR, 'psql.exe'))
  ? path.join(PG_BIN_DIR, 'psql.exe')
  : 'psql';

function parseDatabaseUrl(databaseUrl) {
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL no tiene un formato PostgreSQL válido');
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL debe usar el esquema postgres:// o postgresql://');
  }

  return {
    host: parsed.hostname,
    port: parsed.port || '5432',
    sourceDatabase: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
  };
}

let dbConfig;
if (process.env.DATABASE_URL) {
  const parsed = parseDatabaseUrl(process.env.DATABASE_URL);
  dbConfig = {
    ...parsed,
    cleanDatabase: process.env.DB_RESTORE_DATABASE || 'sinac_lab_restore_prueba',
  };
} else {
  const missing = [
    ['DB_HOST', process.env.DB_HOST],
    ['DB_PORT', process.env.DB_PORT],
    ['DB_DATABASE', process.env.DB_DATABASE],
    ['DB_USERNAME', process.env.DB_USERNAME],
    ['DB_PASSWORD', process.env.DB_PASSWORD],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    console.error(`[SEGURIDAD] Configuración incompleta. Falta: ${missing.join(', ')}.`);
    process.exit(1);
  }

  dbConfig = {
    host: process.env.DB_HOST,
    port: String(process.env.DB_PORT),
    sourceDatabase: process.env.DB_DATABASE,
    cleanDatabase: process.env.DB_RESTORE_DATABASE || 'sinac_lab_restore_prueba',
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
  };
}

// Protección contra restauraciones destructivas.
if (!['127.0.0.1', 'localhost'].includes(dbConfig.host.toLowerCase()) || String(dbConfig.port) !== '15432') {
  console.error('[SEGURIDAD] La restauración de laboratorio requiere localhost:15432.');
  process.exit(1);
}
const nombreDestino = dbConfig.cleanDatabase;

if (!/^sinac_lab_restore_[a-z0-9_]+$/.test(nombreDestino)) {
  console.error('[SEGURIDAD] Restauración bloqueada: el destino debe ser una base de laboratorio sinac_lab_restore_*.');
  process.exit(1);
}

if (nombreDestino === dbConfig.sourceDatabase) {
  console.error('[SEGURIDAD] Restauración bloqueada: origen y destino no pueden ser la misma base.');
  process.exit(1);
}

if (process.env.SINAC_RESTORE_LAB_AUTHORIZED !== '1') {
  console.error('[SEGURIDAD] Restauración bloqueada: se requiere SINAC_RESTORE_LAB_AUTHORIZED=1.');
  process.exit(1);
}

if (!process.env.BACKUP_DIR) {
  console.error('[SEGURIDAD] Debe configurarse explícitamente BACKUP_DIR.');
  process.exit(1);
}

const externalBackupDir = path.resolve(process.env.BACKUP_DIR);
const reportDir = process.env.BACKUP_EVIDENCE_DIR ? path.resolve(process.env.BACKUP_EVIDENCE_DIR) : __dirname;
const metaPath = process.env.BACKUP_MANIFEST_PATH
  ? path.resolve(process.env.BACKUP_MANIFEST_PATH)
  : path.join(reportDir, 'ultimo_respaldo_pg.json');
const logPath = path.join(reportDir, 'restauracion_postgresql.log');
// La clave de cifrado debe configurarse fuera del código.
const passphrase = process.env.BACKUP_PASSPHRASE;

if (!passphrase) {
  console.error(
    '[SEGURIDAD] Falta configurar BACKUP_PASSPHRASE.'
  );
  process.exit(1);
}

function buildPgEnv() {
  const env = { ...process.env };
  if (dbConfig.password) {
    env.PGPASSWORD = dbConfig.password;
  }
  return env;
}

function ejecutarPsqlQuery(sql, database = 'postgres') {
  const args = [
    '-X', '--no-password', '-v', 'ON_ERROR_STOP=1',
    '-h',
    dbConfig.host,
    '-p',
    dbConfig.port,
    '-U',
    dbConfig.user,
    '-d',
    database,
    '-t',
    '-A',
    '-c',
    sql,
  ];
  return execFileSync(psqlBin, args, {
    env: buildPgEnv(),
    encoding: 'utf8',
  }).trim();
}

function ejecutarRestauracionPostgreSQL() {
  const logs = [];
  const log = (msg) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    logs.push(line);
  };

  if (!fs.existsSync(metaPath)) {
    throw new Error('No se encontró ultimo_respaldo_pg.json. Ejecute primero respaldo_postgresql.js');
  }

  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  } catch {
    throw new Error('El manifiesto ultimo_respaldo_pg.json es inválido o está incompleto');
  }

  if (!meta.encryptedFileName || !meta.hashFileName || !meta.sha256Encrypted || !meta.sha256Original) {
    throw new Error('Manifiesto incompleto: faltan nombres de archivo o hashes SHA-256');
  }

  for (const fileName of [meta.encryptedFileName, meta.hashFileName]) {
    if (path.basename(fileName) !== fileName || fileName.includes('..')) {
      throw new Error('Manifiesto inválido: se detectó una ruta insegura');
    }
  }

  if (!/^\.[0-9a-f]{64}$/i.test('.' + meta.sha256Encrypted) ||
      !/^\.[0-9a-f]{64}$/i.test('.' + meta.sha256Original)) {
    throw new Error('Manifiesto inválido: los hashes SHA-256 tienen formato incorrecto');
  }

  const encryptedBackupPath = path.join(externalBackupDir, meta.encryptedFileName);
  const hashBackupPath = path.join(externalBackupDir, meta.hashFileName);

  if (!fs.existsSync(encryptedBackupPath)) {
    throw new Error(`No se encontró el archivo cifrado: ${meta.encryptedFileName}`);
  }
  if (!fs.existsSync(hashBackupPath)) {
    throw new Error(`No se encontró el archivo independiente de hashes: ${meta.hashFileName}`);
  }

  const payload = fs.readFileSync(encryptedBackupPath);
  if (payload.length < 44) {
    throw new Error('El archivo cifrado está incompleto (menos de 44 bytes)');
  }

  const hashCalculado = crypto.createHash('sha256').update(payload).digest('hex');
  if (hashCalculado !== meta.sha256Encrypted) {
    throw new Error('ERROR DE INTEGRIDAD: El hash SHA-256 de la copia cifrada no coincide con el manifiesto');
  }

  const hashSidecar = fs.readFileSync(hashBackupPath, 'utf8');
  const sidecarMatch = hashSidecar.match(/^SHA256_ENCRYPTED=([0-9a-f]{64})\s+(.+)$/m);
  if (!sidecarMatch || sidecarMatch[1] !== meta.sha256Encrypted || sidecarMatch[2] !== meta.encryptedFileName) {
    throw new Error('El archivo independiente de hashes no coincide con el manifiesto ni con el archivo cifrado');
  }

  const inicioRto = performance.now();

  log('=== INICIO DE RESTAURACIÓN DE POSTGRESQL 18.6 EN AMBIENTE LIMPIO ===');
  log(`Archivo cifrado en la ubicación configurada: ${meta.encryptedFileName}`);
  log('Nota: el manifiesto y el hash independiente deben estar disponibles fuera de la base que se intenta recuperar.');
  log(`Base de datos origen de referencia: ${dbConfig.sourceDatabase}`);
  log(`Base de datos destino (ambiente limpio y separado): ${dbConfig.cleanDatabase}`);

  // 1. Verificar Hash SHA-256 del archivo cifrado antes de descifrar
  const t0Hash = performance.now();
  const hashEsperado = meta.sha256Encrypted;
  const hashCalculadoAntes = crypto.createHash('sha256').update(payload).digest('hex');
  const tiempoHashMs = (performance.now() - t0Hash).toFixed(2);

  log(`Hash SHA-256 esperado (.dump.enc):  ${hashEsperado}`);
  log(`Hash SHA-256 calculado (.dump.enc): ${hashCalculadoAntes}`);

  if (hashCalculadoAntes !== hashEsperado) {
    throw new Error('ERROR DE INTEGRIDAD: El hash SHA-256 de la copia cifrada no coincide');
  }
  log(`Verificación criptográfica SHA-256 en almacenamiento externo: OK (${tiempoHashMs} ms)`);

  // 2. Descifrar con AES-256-GCM y verificar AuthTag
  const t0Decrypt = performance.now();
  const salt = payload.subarray(0, 16);
  const iv = payload.subarray(16, 28);
  const authTag = payload.subarray(28, 44);
  const ciphertext = payload.subarray(44);

  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const dumpBuffer = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const sha256DumpRestaurado = crypto.createHash('sha256').update(dumpBuffer).digest('hex');
  const tiempoDecryptMs = (performance.now() - t0Decrypt).toFixed(2);

  if (sha256DumpRestaurado !== meta.sha256Original) {
    throw new Error('ERROR: El hash SHA-256 del volcado descifrado no coincide con el original');
  }
  log(`Descifrado AES-256-GCM y verificación de etiqueta de autenticación: OK (${tiempoDecryptMs} ms)`);
  log(`Hash SHA-256 del volcado pg_dump descifrado: ${sha256DumpRestaurado} (coincidencia exacta)`);

  // Guardar archivo temporal .dump para pg_restore
  const tempRestoreDump = path.join(os.tmpdir(), `sinac_restore_${process.pid}_${Date.now()}.dump`);
  fs.writeFileSync(tempRestoreDump, dumpBuffer);

  try {
    const catalogo = execFileSync(pgRestoreBin, ['--list', tempRestoreDump], { encoding: 'utf8' });
    if (!catalogo.trim()) {
      throw new Error('El catálogo pg_restore --list está vacío');
    }
  } catch (err) {
    if (fs.existsSync(tempRestoreDump)) {
      fs.unlinkSync(tempRestoreDump);
    }
    throw new Error('Error al ejecutar pg_restore --list sobre el volcado temporal: ' + err.message);
  }

  try {
    // 3. Preparar ambiente limpio y separado en PostgreSQL
    const t0Clean = performance.now();
    // Comprobar que la base de laboratorio todavía no existe.
    // Nunca eliminar ni sobrescribir bases existentes.
    const existeDestino = ejecutarPsqlQuery(
      `SELECT 1 FROM pg_database WHERE datname = '${dbConfig.cleanDatabase}';`,
      'postgres'
    );

    if (existeDestino.trim() === '1') {
      throw new Error(
        `[SEGURIDAD] La base ${dbConfig.cleanDatabase} ya existe. ` +
        'La restauración se cancela para evitar modificar datos existentes.'
      );
    }

    // Crear únicamente una base nueva y vacía.
    ejecutarPsqlQuery(
      `CREATE DATABASE "${dbConfig.cleanDatabase}";`,
      'postgres'
    );
    const tablasAntes = Number(
      ejecutarPsqlQuery(
        "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';",
        dbConfig.cleanDatabase
      )
    );
    const tiempoCleanMs = (performance.now() - t0Clean).toFixed(2);
    log(`Ambiente limpio '${dbConfig.cleanDatabase}' creado y verificado (${tablasAntes} tablas iniciales) en ${tiempoCleanMs} ms`);

    // 4. Ejecutar pg_restore sobre la base de datos limpia
    const t0Restore = performance.now();
    execFileSync(
      pgRestoreBin,
      [
        '-h',
        dbConfig.host,
        '-p',
        dbConfig.port,
        '-U',
        dbConfig.user,
        '-d',
        dbConfig.cleanDatabase,
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        '--single-transaction',
        tempRestoreDump,
      ],
      { env: buildPgEnv() }
    );
    const tiempoPgRestoreMs = (performance.now() - t0Restore).toFixed(2);
    log(`Ejecución de pg_restore en '${dbConfig.cleanDatabase}': OK (código de salida 0, ${tiempoPgRestoreMs} ms)`);
  } finally {
    if (fs.existsSync(tempRestoreDump)) {
      fs.unlinkSync(tempRestoreDump);
    }
  }

  // 5. Verificar integridad, conteos y unicidad después de la restauración
  const conteoRestaurado = Number(
    ejecutarPsqlQuery('SELECT COUNT(*) FROM reservaciones;', dbConfig.cleanDatabase)
  );
  const codigosUnicos = Number(
    ejecutarPsqlQuery('SELECT COUNT(DISTINCT codigo_reserva) FROM reservaciones;', dbConfig.cleanDatabase)
  );
  const duplicados = conteoRestaurado - codigosUnicos;
  const conteoEsperado = Number.isInteger(meta.totalReservaciones) ? meta.totalReservaciones : null;
  const faltantes = conteoEsperado === null ? null : conteoEsperado - conteoRestaurado;
  if (conteoEsperado === null || faltantes !== 0 || duplicados !== 0) {
    throw new Error('La base restaurada no coincide con el conteo del manifiesto o contiene códigos duplicados.');
  }

  const rtoTotalMs = (performance.now() - inicioRto).toFixed(2);
  const rtoTotalSeg = (Number(rtoTotalMs) / 1000).toFixed(4);

  log(`Conteo de registros esperado según manifiesto: ${conteoEsperado}`);
  log(`Conteo de registros en base restaurada ('${dbConfig.cleanDatabase}'): ${conteoRestaurado}`);
  log(`Códigos de reserva únicos verificados: ${codigosUnicos} (Duplicados: ${duplicados} | Faltantes respecto al manifiesto: ${faltantes === null ? 'no registrado' : faltantes})`);
  log('Comprobación técnica de integridad de la restauración PostgreSQL: completada; no incluye validación de la aplicación web ni del servicio completo.');
  log(`Tiempo técnico medido de restauración PostgreSQL: ${rtoTotalMs} ms (${rtoTotalSeg} segundos)`);
  log('RPO y RTO operativo no se declaran cumplidos hasta realizar pruebas reales documentadas.');
  log('=== RESTAURACIÓN DE POSTGRESQL EN AMBIENTE LIMPIO FINALIZADA (CÓDIGO 0) ===');

  fs.writeFileSync(logPath, logs.join('\n') + '\n', 'utf8');

  fs.writeFileSync(
    path.join(reportDir, 'resultado_restauracion_pg.json'),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        sourceDatabase: dbConfig.sourceDatabase,
        cleanDatabase: dbConfig.cleanDatabase,
        encryptedFileName: meta.encryptedFileName,
        sha256Verified: true,
        aes256GcmVerified: true,
        conteoRestaurado,
        codigosUnicos,
        duplicados,
        faltantesRespectoAlManifiesto: faltantes,
        rtoTecnicoPostgreSQLMs: Number(rtoTotalMs),
        rtoTecnicoPostgreSQLSeg: Number(rtoTotalSeg),
        rtoOperativoWebSinacMedido: false,
        rpoMedido: false,
      },
      null,
      2
    ),
    'utf8'
  );
}

try {
  ejecutarRestauracionPostgreSQL();
} catch (err) {
  console.error('[ERROR] Falló la restauración de PostgreSQL:', err.message);
  process.exit(1);
}
