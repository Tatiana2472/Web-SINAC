import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const metaPath = process.env.BACKUP_METADATA;
const restoredDbPath = process.env.RESTORE_DEST;
const backupDir = process.env.BACKUP_DIR;
const logPath = path.join(__dirname, 'restauracion.log');

if (!metaPath || !restoredDbPath || !backupDir) {
  console.error('[ERROR] BACKUP_METADATA, BACKUP_DIR y RESTORE_DEST deben configurarse explícitamente.');
  process.exit(1);
}

const resolvedMetaPath = path.resolve(metaPath);
const resolvedRestorePath = path.resolve(restoredDbPath);
const resolvedBackupDir = path.resolve(backupDir);
const repoDatabaseDir = path.resolve(__dirname, '../../database') + path.sep;
if (resolvedRestorePath.toLowerCase().startsWith(repoDatabaseDir.toLowerCase())) {
  console.error('[SEGURIDAD] RESTORE_DEST no puede apuntar a una base del repositorio.');
  process.exit(1);
}
if (fs.existsSync(resolvedRestorePath) || fs.existsSync(`${resolvedRestorePath}-wal`) || fs.existsSync(`${resolvedRestorePath}-shm`)) {
  console.error('[SEGURIDAD] RESTORE_DEST ya existe; se requiere una carpeta/destino nuevo para no sobrescribir datos.');
  process.exit(1);
}
// Clave de cifrado obtenida exclusivamente desde la variable de entorno
const passphrase = process.env.BACKUP_PASSPHRASE;

if (!passphrase || passphrase.trim() === '') {
  console.error('[ERROR] La variable de entorno BACKUP_PASSPHRASE no está configurada o está vacía.');
  process.exit(1);
}

function ejecutarRestauracion() {
  const logs = [];
  const log = (msg) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    logs.push(line);
  };

  if (!fs.existsSync(resolvedMetaPath)) {
    throw new Error('No se encontró ultimo_respaldo.json. Ejecute primero respaldo_sqlite.js');
  }

  const meta = JSON.parse(fs.readFileSync(resolvedMetaPath, 'utf8'));

  const inicio = performance.now();

  log('=== INICIO DE RESTAURACIÓN EN BASE DE DATOS LIMPIA Y SEPARADA ===');
  log('Archivo cifrado origen: ' + path.basename(meta.encryptedBackupPath) + ' (en directorio de respaldos privado)');
  log('Base de datos destino (limpia y separada): ' + path.basename(resolvedRestorePath));
  log('Estado inicial del destino: No existe (base limpia verificada)');

  // 1. Verificar que el archivo cifrado exista antes de intentar leerlo
  const encryptedName = path.basename(meta.encryptedBackupPath || '');
  const hashName = path.basename(meta.hashFilePath || '');
  if (!encryptedName || encryptedName !== meta.encryptedBackupPath.split(/[\\/]/).pop() || !hashName) {
    throw new Error('Manifiesto inválido: nombres de respaldo ausentes o inseguros');
  }
  const encryptedBackupPath = path.join(resolvedBackupDir, encryptedName);
  const hashBackupPath = path.join(resolvedBackupDir, hashName);
  if (!fs.existsSync(encryptedBackupPath) || !fs.existsSync(hashBackupPath)) {
    throw new Error('Archivo cifrado no encontrado. Verifica que el directorio de respaldos existe y es accesible en este equipo.');
  }

  // 2. Leer archivo cifrado y verificar Hash SHA-256 antes de restaurar
  const payload = fs.readFileSync(encryptedBackupPath);
  const hashCalculado = crypto.createHash('sha256').update(payload).digest('hex');

  const sidecar = fs.readFileSync(hashBackupPath, 'utf8');
  const sidecarMatch = sidecar.match(/^SHA256_ENCRYPTED=([0-9a-f]{64})\s+(.+)$/m);
  if (!sidecarMatch || sidecarMatch[1] !== meta.sha256Encrypted || sidecarMatch[2] !== encryptedName) {
    throw new Error('El manifiesto SHA-256 independiente no coincide con el respaldo cifrado.');
  }

  log(`Hash SHA-256 esperado (.enc):  ${meta.sha256Encrypted}`);
  log(`Hash SHA-256 calculado (.enc): ${hashCalculado}`);

  if (hashCalculado !== meta.sha256Encrypted) {
    throw new Error('ERROR DE INTEGRIDAD: El hash SHA-256 del archivo cifrado no coincide');
  }
  log('Verificación de hash SHA-256 del respaldo cifrado: OK ( coincidencia exacta )');

  // 2. Descifrar con AES-256-GCM
  const salt = payload.subarray(0, 16);
  const iv = payload.subarray(16, 28);
  const authTag = payload.subarray(28, 44);
  const ciphertext = payload.subarray(44);

  const key = crypto.scryptSync(passphrase, salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const sqliteBuffer = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const sha256SqliteRestaurado = crypto.createHash('sha256').update(sqliteBuffer).digest('hex');

  if (sha256SqliteRestaurado !== meta.sha256Original) {
    throw new Error('ERROR DE INTEGRIDAD: El hash de la SQLite restaurada no coincide con el manifiesto');
  }

  log(`Descifrado AES-256-GCM: OK`);
  log('Hash SHA-256 SQLite descifrado: coincide con el manifiesto');

  // 3. Escribir la base restaurada en ubicación separada
  fs.writeFileSync(resolvedRestorePath, sqliteBuffer, { flag: 'wx' });

  // 4. Comprobar integridad con PRAGMA integrity_check y comparar conteos
  const dbRestaurada = new DatabaseSync(resolvedRestorePath, { readOnly: true });
  const integrityResult = dbRestaurada.prepare('PRAGMA integrity_check;').get().integrity_check;
  const conteoRestaurado = dbRestaurada.prepare('SELECT COUNT(*) AS total FROM reservaciones;').get().total;
  const registrosRestaurados = dbRestaurada.prepare('SELECT codigo_reserva, nombre_visitante, fecha_visita, monto_total FROM reservaciones ORDER BY id ASC;').all();
  dbRestaurada.close();

  const conteoOriginal = meta.totalRegistros;

  if (!Number.isSafeInteger(conteoOriginal) || conteoOriginal < 0) {
    throw new Error(
      'El manifiesto del respaldo no contiene un totalRegistros válido.'
    );
  }

  if (integrityResult !== 'ok') {
    throw new Error(
      `La base restaurada no superó PRAGMA integrity_check: ${integrityResult}`
    );
  }

  if (conteoRestaurado !== conteoOriginal) {
    throw new Error(
      `La restauración no coincide con el respaldo: esperados ${conteoOriginal}, recuperados ${conteoRestaurado}.`
    );
  }

  const duracionMs = (performance.now() - inicio).toFixed(2);
  const duracionSeg = (Number(duracionMs) / 1000).toFixed(4);

  log(`Resultado de PRAGMA integrity_check: ${integrityResult}`);
  log(`Conteo de registros registrado en el respaldo: ${conteoOriginal}`);
  log(`Conteo de registros en base restaurada (después de restaurar): ${conteoRestaurado}`);
  log(`Diferencia de registros (faltantes): ${conteoOriginal - conteoRestaurado}`);
  log('Detalle de registros recuperados: ' + registrosRestaurados.length + ' registro(s) verificado(s) [datos omitidos del log]');
  log(`Duración de restauración medida en laboratorio: ${duracionMs} ms (${duracionSeg} segundos)`);
  log('=== RESTAURACIÓN FINALIZADA EXITOSAMENTE (CÓDIGO 0) ===');

  fs.writeFileSync(logPath, logs.join('\n') + '\n', 'utf8');
}

ejecutarRestauracion();

