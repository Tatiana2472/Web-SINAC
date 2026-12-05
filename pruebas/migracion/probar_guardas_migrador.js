import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

const { Pool } = pg;
const rootDir = path.resolve(import.meta.dirname, '../..');
const migrator = path.join(rootDir, 'pruebas/migracion/sqlite_a_postgresql.js');
const evidencePath = path.join(rootDir, 'pruebas/migracion/evidencias/EV18_guardas_migrador_phase23_20261203.json');
const targetDatabase = process.env.SINAC_MIGRATOR_TEST_DATABASE || 'sinac_lab_migrator_guards_phase23_20261203';

const required = ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD'];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) throw new Error(`Faltan variables locales de laboratorio: ${missing.join(', ')}`);
if (!['127.0.0.1', 'localhost'].includes(process.env.DB_HOST.toLowerCase())) throw new Error('El ensayo solo admite PostgreSQL local.');

function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

function createSource(file, rows) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE reservaciones (
      id INTEGER PRIMARY KEY,
      codigo_reserva TEXT,
      parque_id TEXT,
      nombre_visitante TEXT,
      email_visitante TEXT,
      telefono_visitante TEXT,
      cantidad_visitantes INTEGER,
      fecha_visita TEXT,
      monto_total REAL,
      estado TEXT,
      created_at TEXT
    );
  `);
  const insert = db.prepare(`INSERT INTO reservaciones
    (id,codigo_reserva,parque_id,nombre_visitante,email_visitante,telefono_visitante,cantidad_visitantes,fecha_visita,monto_total,estado,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);
  for (const row of rows) insert.run(...row);
  db.close();
}

function hash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function runMigrator(source, extraArgs = []) {
  const env = { ...process.env, DB_DATABASE: targetDatabase, SINAC_MIGRATION_AUTHORIZED: '1' };
  delete env.DATABASE_URL;
  const result = execFileSync(process.execPath, [migrator, ...extraArgs], {
    cwd: rootDir,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return result;
}

function runExpectedFailure(source, extraArgs = [], expectedReasons = []) {
  try {
    runMigrator(source, extraArgs);
    return false;
  } catch (error) {
    if (error.status === null || error.status === undefined || error.status === 0) return false;
    const output = `${error.stdout || ''}\n${error.stderr || ''}`;
    const reasonMatched = expectedReasons.some((reason) => output.toLowerCase().includes(reason.toLowerCase()));
    return reasonMatched;
  }
}

async function main() {
  if (fs.existsSync(evidencePath)) throw new Error(`La evidencia ya existe y no se sobrescribirá: ${evidencePath}`);

  const admin = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: 'postgres',
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
  });
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [targetDatabase]);
  if (exists.rowCount) throw new Error(`La base de laboratorio ya existe; se detiene sin modificarla: ${targetDatabase}`);
  await admin.query(`CREATE DATABASE ${quoteIdentifier(targetDatabase)}`);
  await admin.end();

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinac-migrator-guards-'));
  const validSource = path.join(tempDir, 'valid.sqlite');
  const conflictSource = path.join(tempDir, 'conflict.sqlite');
  const duplicateSource = path.join(tempDir, 'duplicate.sqlite');
  const manifest = path.join(tempDir, 'provenance.json');
  const baseRows = [
    [1, 'LAB-GUARD-001', 'pn-volcan-tenorio', 'Visitante Sintetico Uno', 'uno@example.test', '0000-0001', 2, '2030-01-15', 1600, 'Pendiente', '2030-01-01T00:00:00.000Z'],
    [2, 'LAB-GUARD-002', 'pn-cano-negro', 'Visitante Sintetico Dos', 'dos@example.test', '0000-0002', 3, '2030-01-16', 2400, 'Pendiente', '2030-01-01T00:00:01.000Z'],
  ];
  createSource(validSource, baseRows);
  createSource(conflictSource, [
    [1, 'LAB-GUARD-001', 'pn-volcan-tenorio', 'Visitante Alterado', 'alterado@example.test', '0000-0099', 2, '2030-01-15', 1600, 'Pendiente', '2030-01-01T00:00:00.000Z'],
    [3, 'LAB-GUARD-003', 'pn-volcan-tenorio', 'Visitante Sintetico Tres', 'tres@example.test', '0000-0003', 1, '2030-01-17', 800, 'Pendiente', '2030-01-01T00:00:02.000Z'],
  ]);
  createSource(duplicateSource, [
    ...baseRows,
    [3, 'LAB-GUARD-001', 'pn-volcan-tenorio', 'Duplicado Sintetico', 'duplicado@example.test', '0000-0003', 1, '2030-01-17', 800, 'Pendiente', '2030-01-01T00:00:02.000Z'],
  ]);

  const validHash = hash(validSource);
  runMigrator(validSource, [
    `--source=${validSource}`,
    `--source-sha256=${validHash}`,
    `--confirm-source=${validSource}`,
    `--confirm-target-host=${process.env.DB_HOST}`,
    `--confirm-target-port=${process.env.DB_PORT}`,
    `--confirm-target=${targetDatabase}`,
    `--provenance-manifest=${manifest}`,
    '--responsible=codex-lab',
    '--cutover-date=2030-01-01T00:00:00.000Z',
    '--execute',
  ]);

  const target = new Pool({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: targetDatabase, user: process.env.DB_USERNAME, password: process.env.DB_PASSWORD });
  const before = await target.query('SELECT COUNT(*)::int AS count, COUNT(DISTINCT codigo_reserva)::int AS unique_codes FROM reservaciones');
  const conflictRejected = runExpectedFailure(conflictSource, [
    `--source=${conflictSource}`,
    `--source-sha256=${hash(conflictSource)}`,
    `--confirm-source=${conflictSource}`,
    `--confirm-target-host=${process.env.DB_HOST}`,
    `--confirm-target-port=${process.env.DB_PORT}`,
    `--confirm-target=${targetDatabase}`,
    `--provenance-manifest=${path.join(tempDir, 'conflict-provenance.json')}`,
    '--responsible=codex-lab',
    '--cutover-date=2030-01-01T00:00:00.000Z',
    '--execute',
  ], ['Conflicto de codigo_reserva']);
  const after = await target.query('SELECT COUNT(*)::int AS count, COUNT(DISTINCT codigo_reserva)::int AS unique_codes FROM reservaciones');
  const duplicateRejected = runExpectedFailure(duplicateSource, [`--source=${duplicateSource}`, `--source-sha256=${hash(duplicateSource)}`], ['codigo_reserva duplicado', 'Validación SQLite falló']);
  const wrongHashRejected = runExpectedFailure(validSource, [`--source=${validSource}`, `--source-sha256=${'0'.repeat(64)}`], ['SHA-256 SQLite no coincide']);
  await target.end();

  const result = {
    evidencia: 'EV18',
    fecha: new Date().toISOString(),
    entorno: { host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: targetDatabase },
    sourceFiles: 'temporales sintéticos fuera del repositorio',
    validMigration: { rows: 2, manifestCreated: fs.existsSync(manifest) },
    conflict: { rejected: conflictRejected, countBefore: Number(before.rows[0].count), countAfter: Number(after.rows[0].count), uniqueBefore: Number(before.rows[0].unique_codes), uniqueAfter: Number(after.rows[0].unique_codes) },
    duplicateSourceRejected: duplicateRejected,
    wrongSha256Rejected: wrongHashRejected,
    productionModified: false,
    sourceRepositorySqliteUsed: false,
    status: conflictRejected && duplicateRejected && wrongHashRejected && Number(before.rows[0].count) === Number(after.rows[0].count) ? 'APROBADO_EN_LABORATORIO' : 'FALLIDO',
  };
  fs.writeFileSync(evidencePath, JSON.stringify(result, null, 2), { encoding: 'utf8', flag: 'wx' });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(`[FALLO] ${error.message}`);
  process.exit(1);
});
