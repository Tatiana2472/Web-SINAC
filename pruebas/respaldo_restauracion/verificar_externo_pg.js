import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const externalBackupDir = process.env.BACKUP_DIR
  ? path.resolve(process.env.BACKUP_DIR)
  : null;
const metaPath = path.join(__dirname, 'ultimo_respaldo_pg.json');

console.log('=== VERIFICACIÓN DE COPIA CIFRADA EN ALMACENAMIENTO EXTERNO ===');

if (!externalBackupDir) {
  console.error('[ERROR] Debe configurarse explícitamente BACKUP_DIR.');
  process.exit(1);
}

console.log('Directorio de respaldo:', externalBackupDir);

if (!fs.existsSync(externalBackupDir)) {
  console.error('[ERROR] No existe el directorio de respaldos.');
  process.exit(1);
}

if (!fs.existsSync(metaPath)) {
  console.error('[ERROR] No existe ultimo_respaldo_pg.json. No es posible verificar el respaldo sin sus metadatos.');
  process.exit(1);
}

let meta;
try {
  meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
} catch {
  console.error('[ERROR] El manifiesto JSON es inválido.');
  process.exit(1);
}

if (!meta.encryptedFileName || !meta.hashFileName || !meta.sha256Encrypted) {
  console.error('[ERROR] Manifiesto incompleto: faltan nombres de archivo o SHA-256 cifrado.');
  process.exit(1);
}

for (const fileName of [meta.encryptedFileName, meta.hashFileName]) {
  if (path.basename(fileName) !== fileName || fileName.includes('..')) {
    console.error('[ERROR] Manifiesto inválido: se detectó una ruta insegura.');
    process.exit(1);
  }
}

if (!/^\.[0-9a-f]{64}$/i.test('.' + meta.sha256Encrypted)) {
  console.error('[ERROR] Manifiesto inválido: el SHA-256 cifrado tiene formato incorrecto.');
  process.exit(1);
}

const encPath = path.join(externalBackupDir, meta.encryptedFileName);
const shaPath = path.join(externalBackupDir, meta.hashFileName);

if (!fs.existsSync(encPath)) {
  console.error('[ERROR] Falta el archivo cifrado indicado por el manifiesto.');
  process.exit(1);
}
if (!fs.existsSync(shaPath)) {
  console.error('[ERROR] Falta el archivo independiente de hashes indicado por el manifiesto.');
  process.exit(1);
}

const statEnc = fs.statSync(encPath);
if (!statEnc.isFile() || statEnc.size < 44) {
  console.error('[ERROR] El archivo cifrado no es válido o está incompleto.');
  process.exit(1);
}

const shaText = fs.readFileSync(shaPath, 'utf8');
const sidecarMatch = shaText.match(/^SHA256_ENCRYPTED=([0-9a-f]{64})\s+(.+)$/m);
if (!sidecarMatch) {
  console.error('[ERROR] El archivo de hashes no contiene el formato SHA256_ENCRYPTED esperado.');
  process.exit(1);
}

if (sidecarMatch[1] !== meta.sha256Encrypted || sidecarMatch[2] !== meta.encryptedFileName) {
  console.error('[ERROR] El manifiesto y el archivo independiente de hashes no corresponden al mismo respaldo.');
  process.exit(1);
}

const buffer = fs.readFileSync(encPath);
const hashReal = crypto.createHash('sha256').update(buffer).digest('hex');

console.log('\n--- Comprobación criptográfica del archivo cifrado ---');
console.log('SHA-256 registrado:', meta.sha256Encrypted);
console.log('SHA-256 calculado: ', hashReal);

if (hashReal !== meta.sha256Encrypted) {
  console.error('[ERROR] SHA-256 no coincide. El respaldo no superó la verificación.');
  process.exitCode = 1;
} else {
  console.log('[OK] SHA-256 coincide. Integridad del archivo cifrado verificada.');
  console.log('[ACLARACIÓN] Integridad comprobada; no implica que la restauración PostgreSQL o el servicio Web-SINAC hayan sido validados.');
}

console.log('Nota: la ubicación actual es una carpeta local; no se ha comprobado almacenamiento externo independiente.');
