import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseSync, backup } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourceDbPath = process.env.DB_PATH;
const externalBackupDir = process.env.BACKUP_DIR;

if (!sourceDbPath || !externalBackupDir) {
  console.error('[ERROR] DB_PATH y BACKUP_DIR deben configurarse explícitamente; no se usa una ruta predeterminada.');
  process.exit(1);
}

const resolvedSourceDbPath = path.resolve(sourceDbPath);
const resolvedBackupDir = path.resolve(externalBackupDir);
const repoDatabaseDir = path.resolve(__dirname, '../../database') + path.sep;
if (resolvedSourceDbPath.toLowerCase().startsWith(repoDatabaseDir.toLowerCase())) {
  console.error('[SEGURIDAD] DB_PATH no puede apuntar a una SQLite del repositorio.');
  process.exit(1);
}
if (!fs.existsSync(resolvedSourceDbPath) || !fs.statSync(resolvedSourceDbPath).isFile()) {
  console.error('[ERROR] DB_PATH no existe o no es un archivo SQLite.');
  process.exit(1);
}

// Clave de cifrado obtenida exclusivamente desde la variable de entorno
const passphrase = process.env.BACKUP_PASSPHRASE;

if (!passphrase || passphrase.trim() === '') {
  console.error('[ERROR] La variable de entorno BACKUP_PASSPHRASE no está configurada o está vacía.');
  process.exit(1);
}

async function ejecutarRespaldo() {
  const inicio = performance.now();
  const timestamp = new Date().toISOString();
  const fileStamp = timestamp.replace(/[:.]/g, '-');

  try {
    fs.mkdirSync(resolvedBackupDir, { recursive: true });
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EACCES') {
      console.error('[ERROR] Sin permisos para crear el directorio de respaldo: ' + externalBackupDir);
      console.error('        Verifica que el usuario tiene permisos de escritura en: ' + os.homedir());
      console.error('        O define la variable de entorno BACKUP_DIR con una ruta accesible.');
    } else {
      console.error('[ERROR] No se pudo crear el directorio de respaldo: ' + err.message);
    }
    process.exit(1);
  }

  const tempBackupSqlite = path.join(resolvedBackupDir, `sinac_backup_${fileStamp}.sqlite`);
  const encryptedBackupPath = path.join(resolvedBackupDir, `sinac_backup_${fileStamp}.sqlite.enc`);
  const hashFilePath = path.join(resolvedBackupDir, `sinac_backup_${fileStamp}.sha256`);
  const metadataPath = path.resolve(process.env.BACKUP_METADATA_OUT || path.join(resolvedBackupDir, `sinac_backup_${fileStamp}.json`));
  const logPath = path.resolve(process.env.BACKUP_LOG_OUT || path.join(resolvedBackupDir, `sinac_backup_${fileStamp}.log`));
  for (const candidate of [tempBackupSqlite, encryptedBackupPath, hashFilePath, metadataPath, logPath]) {
    if (fs.existsSync(candidate)) throw new Error(`El archivo ya existe y no se sobrescribirá: ${path.basename(candidate)}`);
  }

  const logs = [];
  const log = (msg) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    logs.push(line);
  };

  log('=== INICIO DE RESPALDO DE BASE DE DATOS SQLITE (MODO WAL) ===');
  log('Base de datos origen: ' + path.basename(sourceDbPath));
  log('Directorio de respaldo: [privado — omitido del log]');

  // 1. Verificar estado de la base de origen y conteo
  const dbOrigen = new DatabaseSync(resolvedSourceDbPath, { readOnly: true });
  const journalMode = dbOrigen.prepare('PRAGMA journal_mode;').get().journal_mode;
  const totalRegistros = dbOrigen.prepare('SELECT COUNT(*) AS total FROM reservaciones;').get().total;
  log(`Modo de journal verificado: ${journalMode}`);
  log(`Registros actuales en tabla 'reservaciones': ${totalRegistros}`);

  // 2. Generar respaldo en caliente consistente usando la API nativa backup() de SQLite
  await backup(dbOrigen, tempBackupSqlite);
  dbOrigen.close();
  log(`Copia consistente SQLite completada: ${path.basename(tempBackupSqlite)}`);

  // 3. Cifrar el archivo de respaldo con AES-256-GCM
  const rawBuffer = fs.readFileSync(tempBackupSqlite);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encryptedContent = Buffer.concat([cipher.update(rawBuffer), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Formato del archivo cifrado: [SALT (16B)] + [IV (12B)] + [AUTH_TAG (16B)] + [CIPHERTEXT]
  const payload = Buffer.concat([salt, iv, authTag, encryptedContent]);
  fs.writeFileSync(encryptedBackupPath, payload, { flag: 'wx' });

  // Eliminar copia temporal sin cifrar para dejar únicamente el archivo cifrado
  fs.unlinkSync(tempBackupSqlite);

  // 4. Calcular hashes SHA-256
  const sha256Original = crypto.createHash('sha256').update(rawBuffer).digest('hex');
  const sha256Encrypted = crypto.createHash('sha256').update(payload).digest('hex');
  const statsCifrado = fs.statSync(encryptedBackupPath);

  fs.writeFileSync(
    hashFilePath,
    `SHA256_ENCRYPTED=${sha256Encrypted}  ${path.basename(encryptedBackupPath)}\nSHA256_SQLITE_RAW=${sha256Original}\nTOTAL_REGISTROS=${totalRegistros}\nTIMESTAMP=${timestamp}\n`,
    { encoding: 'utf8', flag: 'wx' }
  );

  const duracionMs = (performance.now() - inicio).toFixed(2);

  log('Método de cifrado: AES-256-GCM (derivación de clave scrypt, salt=16B, iv=12B, tag=16B)');
  log('Archivo cifrado generado: ' + path.basename(encryptedBackupPath) + ' (en directorio de respaldos privado)');
  log('Tamaño base original: ' + rawBuffer.length + ' bytes (' + (rawBuffer.length / 1024).toFixed(2) + ' KB)');
  log('Tamaño archivo cifrado: ' + statsCifrado.size + ' bytes (' + (statsCifrado.size / 1024).toFixed(2) + ' KB)');
  log('Hash SHA-256 (archivo cifrado .enc): ' + sha256Encrypted);
  log('Hash SHA-256 (base SQLite original): ' + sha256Original);
  log('Archivo de verificación hash: ' + path.basename(hashFilePath) + ' (en directorio de respaldos privado)');
  log('Tiempo total de respaldo y cifrado: ' + duracionMs + ' ms');
  log('=== RESPALDO FINALIZADO EXITOSAMENTE (CÓDIGO 0) ===');

  fs.writeFileSync(logPath, logs.join('\n') + '\n', 'utf8');

  // Guardar metadatos exclusivamente en el directorio privado configurado.
  fs.writeFileSync(
    metadataPath,
    JSON.stringify(
      {
        timestamp,
        sourceDbPath: resolvedSourceDbPath,
        encryptedBackupPath,
        hashFilePath,
        sha256Encrypted,
        sha256Original,
        rawSizeBytes: rawBuffer.length,
        encryptedSizeBytes: statsCifrado.size,
        totalRegistros,
        duracionMs: Number(duracionMs),
      },
      null,
      2
    ),
    { encoding: 'utf8', flag: 'wx' }
  );
}

ejecutarRespaldo().catch((err) => {
  console.error('Error en el respaldo:', err);
  process.exit(1);
});

