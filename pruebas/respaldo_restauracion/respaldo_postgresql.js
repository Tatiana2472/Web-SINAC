import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PG_BIN_DIR = process.env.PG_BIN_DIR || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const pgDumpBin = fs.existsSync(path.join(PG_BIN_DIR, 'pg_dump.exe'))
  ? path.join(PG_BIN_DIR, 'pg_dump.exe')
  : 'pg_dump';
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
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
  };
}

let dbConfig;
if (process.env.DATABASE_URL) {
  dbConfig = parseDatabaseUrl(process.env.DATABASE_URL);
} else {
  const missing = [
    ['DB_HOST', process.env.DB_HOST],
    ['DB_PORT', process.env.DB_PORT],
    ['DB_DATABASE', process.env.DB_DATABASE],
    ['DB_USERNAME', process.env.DB_USERNAME],
    ['DB_PASSWORD', process.env.DB_PASSWORD],
  ].filter(([, value]) => !value).map(([name]) => name);

  if (missing.length > 0) {
    console.error(
      `[SEGURIDAD] Configuración incompleta. Falta: ${missing.join(', ')}. ` +
      'Configure DATABASE_URL o todas las variables DB_*.'
    );
    process.exit(1);
  }

  dbConfig = {
    host: process.env.DB_HOST,
    port: String(process.env.DB_PORT),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
  };
}

if (!dbConfig.host || !dbConfig.port || !dbConfig.database || !dbConfig.user || !dbConfig.password) {
  console.error('[SEGURIDAD] La configuración de PostgreSQL debe incluir host, puerto, base, usuario y contraseña.');
  process.exit(1);
}

if (!process.env.BACKUP_DIR) {
  console.error('[SEGURIDAD] Debe configurarse explícitamente BACKUP_DIR.');
  process.exit(1);
}

// Almacenamiento privado configurado explícitamente por el operador.
const externalBackupDir = path.resolve(process.env.BACKUP_DIR);
const logPath = path.join(__dirname, 'respaldo_postgresql.log');
// La clave de cifrado debe configurarse fuera del código.
const passphrase = process.env.BACKUP_PASSPHRASE;

if (!passphrase) {
  console.error('[SEGURIDAD] Falta configurar BACKUP_PASSPHRASE.');
  process.exit(1);
}

function buildPgEnv() {
  const env = { ...process.env };
  if (dbConfig.password) {
    env.PGPASSWORD = dbConfig.password;
  }
  return env;
}

function ejecutarPsqlQuery(sql, database = dbConfig.database) {
  const args = ['-h', dbConfig.host, '-p', dbConfig.port, '-U', dbConfig.user, '-d', database, '-t', '-A', '-c', sql];
  return execFileSync(psqlBin, args, { env: buildPgEnv(), encoding: 'utf8' }).trim();
}

async function ejecutarRespaldoPostgreSQL() {
  const inicio = performance.now();
  const timestamp = new Date().toISOString();
  const fileStamp = timestamp.replace(/[:.]/g, '-');
  const modoEjecucion = process.argv.includes('--auto')
    ? 'SOLICITUD CON --auto (requiere comprobación del Programador de tareas)'
    : 'MANUAL BAJO DEMANDA';

  fs.mkdirSync(externalBackupDir, { recursive: true });

  const nombreArchivoBase = `pg_sinac_${fileStamp}`;
  const tempDumpPath = path.join(
    externalBackupDir,
    `${nombreArchivoBase}.dump`
  );
  const encryptedBackupPath = path.join(
    externalBackupDir,
    `${nombreArchivoBase}.dump.enc`
  );
  const hashFilePath = path.join(
    externalBackupDir,
    `${nombreArchivoBase}.sha256`
  );

  const logs = [];
  const log = (msg) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    logs.push(line);
  };

  log('=== INICIO DE RESPALDO DE POSTGRESQL 18.6 ===');
  log(`Modo de ejecución registrado: ${modoEjecucion}`);
  log(`Motor de base de datos: PostgreSQL 18.6 (pg_dump formato personalizado -Fc)`);
  log(`Base de datos origen: ${dbConfig.database} (Host: ${dbConfig.host}:${dbConfig.port})`);
  log(`Directorio configurado para la copia cifrada: ${externalBackupDir}`);
  log('Nota: la ubicación configurada es una carpeta local privada; no se declara copia externa independiente.');

  // 1. Consultar estado y conteo de registros antes del respaldo
  const versionPg = ejecutarPsqlQuery('SHOW server_version;');
  const totalReservaciones = Number(
    ejecutarPsqlQuery('SELECT COUNT(*) FROM reservaciones;')
  );
  log(`Versión del servidor PostgreSQL verificada: ${versionPg}`);
  log(`Registros confirmados en tabla 'reservaciones' antes del respaldo: ${totalReservaciones}`);

  // 2. Ejecutar pg_dump en formato personalizado comprimido (-Fc)
  const t0Dump = performance.now();
  execFileSync(
    pgDumpBin,
    [
      '-h',
      dbConfig.host,
      '-p',
      dbConfig.port,
      '-U',
      dbConfig.user,
      '-d',
      dbConfig.database,
      '-Fc',
      '--no-owner',
      '--no-privileges',
      '-f',
      tempDumpPath,
    ],
    { env: buildPgEnv() }
  );
  const tiempoDumpMs = (performance.now() - t0Dump).toFixed(2);
  log(`Volcado consistente pg_dump (-Fc) generado en ${tiempoDumpMs} ms: ${path.basename(tempDumpPath)}`);

  // 3. Verificar catálogo interno del volcado con pg_restore --list
  const catalogoDump = execFileSync(pgRestoreBin, ['--list', tempDumpPath], {
    encoding: 'utf8',
  });
  const objetosCatalogo = catalogoDump
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith(';')).length;
  log(`Verificación de estructura con pg_restore --list: OK (${objetosCatalogo} objetos en catálogo)`);

  // 4. Cifrar el respaldo con AES-256-GCM
  const rawBuffer = fs.readFileSync(tempDumpPath);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encryptedContent = Buffer.concat([
    cipher.update(rawBuffer),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  // Estructura del paquete cifrado: [SALT (16B)] + [IV (12B)] + [AUTH_TAG (16B)] + [CIPHERTEXT]
  const payload = Buffer.concat([salt, iv, authTag, encryptedContent]);
  fs.writeFileSync(encryptedBackupPath, payload);

  // Eliminar archivo temporal sin cifrar
  fs.unlinkSync(tempDumpPath);

  // 5. Calcular y verificar hashes SHA-256 en la carpeta configurada
  const sha256Original = crypto
    .createHash('sha256')
    .update(rawBuffer)
    .digest('hex');
  const sha256Encrypted = crypto
    .createHash('sha256')
    .update(payload)
    .digest('hex');

  fs.writeFileSync(
    hashFilePath,
    [
      `SHA256_ENCRYPTED=${sha256Encrypted}  ${path.basename(encryptedBackupPath)}`,
      `SHA256_PG_DUMP_RAW=${sha256Original}`,
      `DATABASE=${dbConfig.database}`,
      `PG_VERSION=${versionPg}`,
      `TOTAL_REGISTROS=${totalReservaciones}`,
      `CIPHER=AES-256-GCM (scrypt, salt=16B, iv=12B, authTag=16B)`,
      `TIMESTAMP=${timestamp}`,
    ].join('\n') + '\n',
    'utf8'
  );

  // Verificación de lectura desde la carpeta configurada
  const verificacionExterna = fs.readFileSync(encryptedBackupPath);
  const hashVerificadoExterno = crypto
    .createHash('sha256')
    .update(verificacionExterna)
    .digest('hex');
  const verificacionOk = hashVerificadoExterno === sha256Encrypted;
  const statsCifrado = fs.statSync(encryptedBackupPath);
  const duracionTotalMs = (performance.now() - inicio).toFixed(2);

  if (!verificacionOk) {
    throw new Error('Fallo la verificación post-escritura SHA-256 del archivo cifrado');
  }

  log(`Método de cifrado: AES-256-GCM autenticado (scrypt KDF, salt=16B, iv=12B, tag=16B)`);
  log(`Archivo cifrado guardado en la carpeta configurada: ${path.basename(encryptedBackupPath)}`);
  log(`Verificación post-escritura SHA-256: ${verificacionOk ? 'OK' : 'FALLO'}`);
  log(`Tiempo técnico de respaldo, cifrado y verificación: ${duracionTotalMs} ms (${(Number(duracionTotalMs) / 1000).toFixed(4)} s)`);
  log('=== RESPALDO DE POSTGRESQL COMPLETADO (CÓDIGO 0) ===');

  fs.writeFileSync(logPath, logs.join('\n') + '\n', 'utf8');

  fs.writeFileSync(
    path.join(__dirname, 'ultimo_respaldo_pg.json'),
    JSON.stringify(
      {
        timestamp,
        modoEjecucion,
        pgVersion: versionPg,
        sourceDatabase: dbConfig.database,
        encryptedFileName: path.basename(encryptedBackupPath),
        hashFileName: path.basename(hashFilePath),
        sha256Encrypted,
        sha256Original,
        rawSizeBytes: rawBuffer.length,
        encryptedSizeBytes: statsCifrado.size,
        objetosCatalogo,
        totalReservaciones,
        tiempoDumpMs: Number(tiempoDumpMs),
        duracionTotalMs: Number(duracionTotalMs),
      },
      null,
      2
    ),
    'utf8'
  );
}

ejecutarRespaldoPostgreSQL().catch((err) => {
  console.error('[ERROR] Falló el respaldo de PostgreSQL:', err.message);
  process.exit(1);
});
