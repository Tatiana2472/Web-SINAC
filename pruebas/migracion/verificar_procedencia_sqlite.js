import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

function getArg(name) {
  const item = process.argv.find((value) => value.startsWith(`--${name}=`));
  return item ? item.slice(name.length + 3) : '';
}

const sourceArg = getArg('source');
const approvedArg = getArg('approved-path');
const responsible = getArg('responsible').trim();
const cutoverDate = getArg('cutover-date').trim();
const manifestPath = path.resolve(getArg('manifest') || path.join(__dirname, 'evidencias', 'procedencia_sqlite.json'));
const sourcePath = path.resolve(sourceArg);
const approvedPath = path.resolve(approvedArg);
const repoDatabaseDir = path.resolve(rootDir, 'database') + path.sep;

if (!sourceArg || !approvedArg || !responsible || !cutoverDate) {
  throw new Error('Uso: --source=RUTA --approved-path=RUTA --responsible=ID --cutover-date=ISO --manifest=RUTA');
}
if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) throw new Error('La fuente SQLite no existe o no es un archivo');
if (sourcePath.toLowerCase().startsWith(repoDatabaseDir.toLowerCase())) throw new Error('La fuente no puede estar dentro de database/ del repositorio');
if (sourcePath.toLowerCase() !== approvedPath.toLowerCase()) throw new Error('La ruta no coincide con --approved-path');
if (Number.isNaN(new Date(cutoverDate).getTime())) throw new Error('--cutover-date debe ser una fecha ISO válida');
if (fs.existsSync(manifestPath)) throw new Error(`El manifiesto ya existe y no se sobrescribirá: ${manifestPath}`);

const sha256 = crypto.createHash('sha256').update(fs.readFileSync(sourcePath)).digest('hex');
const db = new DatabaseSync(sourcePath, { readOnly: true });
try {
  const integrity = db.prepare('PRAGMA integrity_check;').get().integrity_check;
  if (integrity !== 'ok') throw new Error(`SQLite integrity_check falló: ${integrity}`);
  if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='reservaciones'").get()) {
    throw new Error('La fuente no contiene la tabla reservaciones');
  }
  const summary = db.prepare(`
    SELECT COUNT(*) AS total, COUNT(DISTINCT codigo_reserva) AS unique_codes, MAX(id) AS max_id
    FROM reservaciones
  `).get();
  const manifest = {
    schema: 'SINAC_SQLITE_PROVENANCE_V1',
    generatedAt: new Date().toISOString(),
    cutoverDate,
    responsible,
    sourcePath,
    sourceSha256: sha256,
    sourceSizeBytes: fs.statSync(sourcePath).size,
    sqliteIntegrity: integrity,
    reservationCount: Number(summary.total),
    uniqueReservationCodes: Number(summary.unique_codes),
    maxReservationId: summary.max_id === null ? null : Number(summary.max_id),
    productionExecution: false,
    note: 'Manifiesto técnico de procedencia; no contiene filas ni secretos.'
  };
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { encoding: 'utf8', flag: 'wx' });
  console.log(JSON.stringify({ estado: 'PROCEDENCIA_COMPROBADA', archivo: path.basename(sourcePath), sha256, integridad: integrity, registros: Number(summary.total), codigosUnicos: Number(summary.unique_codes), manifiesto: manifestPath }, null, 2));
} finally {
  db.close();
}
