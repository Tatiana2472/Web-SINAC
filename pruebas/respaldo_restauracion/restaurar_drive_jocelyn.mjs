import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
const sessionId = option('--session');
const inputDir = option('--download-dir');
if (!args.includes('--execute') || !args.includes('--session') || !/^\d{17}$/.test(sessionId || '') ||
    !args.includes('--download-dir') || !inputDir || !path.isAbsolute(inputDir)) {
  console.error('Uso: node pruebas/respaldo_restauracion/restaurar_drive_jocelyn.mjs --execute --session ID --download-dir RUTA_ABSOLUTA');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const privateDir = path.join(root, '.sinac-lab', sessionId);
const sessionPath = path.join(root, 'pruebas/evidencias_jocelyn', sessionId, 'sesion_drive.json');
const session = JSON.parse(fs.readFileSync(sessionPath, 'utf8'));
const downloadedDir = fs.realpathSync(inputDir);
assert.notEqual(downloadedDir.toLowerCase(), fs.realpathSync(session.uploadDir).toLowerCase(),
  'Seleccione la carpeta descargada, no los originales preparados para subir');
const stamp = new Date().toISOString().replace(/\D/g, '');
const reportDir = path.join(root, 'pruebas/evidencias_jocelyn', `drive_recuperacion_${stamp}`);
fs.mkdirSync(reportDir, { recursive: true });
const pgBin = process.env.PG_BIN_DIR || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const dataDir = path.join(privateDir, 'pgdata');
const targetDatabase = `sinac_lab_restore_drive_${stamp}`;
const secrets = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  'Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))'],
  { input: fs.readFileSync(path.join(privateDir, 'drive_recovery.dpapi'), 'utf8'), encoding: 'utf8', windowsHide: true }));
const token = crypto.randomBytes(32).toString('hex');
const env = { ...process.env, DATABASE_URL: '', DB_HOST: '127.0.0.1', DB_PORT: '15432',
  DB_DATABASE: session.sourceDatabase, DB_RESTORE_DATABASE: targetDatabase,
  DB_USERNAME: 'postgres', DB_PASSWORD: secrets.password, PGPASSWORD: secrets.password,
  BACKUP_PASSPHRASE: secrets.passphrase, BACKUP_DIR: downloadedDir,
  BACKUP_MANIFEST_PATH: path.join(downloadedDir, session.manifestName),
  BACKUP_EVIDENCE_DIR: reportDir, PG_BIN_DIR: pgBin, PGSSLMODE: 'disable',
  SINAC_RESTORE_LAB_AUTHORIZED: '1', ADMIN_TOKEN: token };
let clusterStarted = false;
let api;
const result = { inicio: new Date().toISOString(), sesionPreparacion: sessionId,
  alcance: 'RESTAURACION_POSTGRESQL_LOCAL_DESDE_ARCHIVOS_DESCARGADOS',
  procedencia: 'Carpeta indicada por el usuario; acompañar con capturas de subida y descarga de Google Drive',
  baseDestino: targetDatabase, carpetaDescargada: downloadedDir, pruebas: [] };
const start = performance.now();
function pg(name, pgArgs) {
  return execFileSync(path.join(pgBin, `${name}.exe`), pgArgs, { env, encoding: 'utf8',
    windowsHide: true, timeout: 90000, stdio: name === 'pg_ctl' ? 'ignore' : ['ignore', 'pipe', 'pipe'] });
}
async function freePort(port) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(port, '127.0.0.1', resolve));
  const chosen = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return chosen;
}
function pass(prueba) { result.pruebas.push({ prueba, estado: 'APROBADA' }); console.log(`OK: ${prueba}`); }
try {
  const referenceManifest = JSON.parse(fs.readFileSync(path.join(session.uploadDir, session.manifestName), 'utf8'));
  const downloadedManifest = JSON.parse(fs.readFileSync(env.BACKUP_MANIFEST_PATH, 'utf8'));
  assert.deepEqual(downloadedManifest, referenceManifest);
  const hashes = {};
  for (const file of session.backupFiles) {
    assert.equal(path.basename(file), file);
    const hash = location => crypto.createHash('sha256').update(fs.readFileSync(path.join(location, file))).digest('hex');
    hashes[file] = { original: hash(session.uploadDir), descargado: hash(downloadedDir) };
    assert.equal(hashes[file].original, hashes[file].descargado);
  }
  result.hashes = hashes;
  pass('Los tres archivos descargados coinciden byte a byte por SHA-256 con los originales');
  await freePort(15432);
  const apiPort = await freePort(0);
  pg('pg_ctl', ['-D', dataDir, '-l', path.join(privateDir, 'postgres.log'), '-o', '-h 127.0.0.1 -p 15432', '-w', 'start']);
  clusterStarted = true;
  const restoreOutput = execFileSync(process.execPath,
    ['pruebas/respaldo_restauracion/restauracion_postgresql.js'],
    { cwd: root, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000 });
  fs.writeFileSync(path.join(reportDir, 'restauracion_descarga.log'), restoreOutput);
  pass('Descifrado AES-256-GCM y restauración transaccional en una base nueva');
  const fd = fs.openSync(path.join(reportDir, 'servidor_recuperado.log'), 'wx');
  api = spawn(process.execPath, ['server/index.js'], { cwd: root, windowsHide: true,
    env: { ...env, DB_DATABASE: targetDatabase, PORT: String(apiPort) }, stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  const request = (route, options = {}) => fetch(`http://127.0.0.1:${apiPort}${route}`,
    { signal: AbortSignal.timeout(10000), ...options });
  let healthy = false;
  for (let i = 0; i < 100; i++) {
    if (api.exitCode !== null) throw new Error('El servidor recuperado terminó antes de estar disponible');
    try { const response = await request('/health'); if (response.ok && (await response.json()).database === 'up') { healthy = true; break; } }
    catch { /* Esperar la inicialización. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(healthy);
  const listResponse = await request('/api/reservations', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(listResponse.status, 200);
  const rows = (await listResponse.json()).data;
  assert.deepEqual(rows, session.expectedRows);
  result.reservacionesRecuperadas = rows.length;
  result.codigosRecuperados = rows.map(row => row.codigo_reserva);
  pass('Todos los campos de las tres reservaciones coinciden con la referencia anterior al respaldo');
  const portal = await request('/');
  assert.equal(portal.status, 200);
  const html = await portal.text();
  assert.ok(html.includes('id="root"'));
  const assets = [...html.matchAll(/src="([^"]+\.js)"/g)].map(match => match[1]);
  assert.ok(assets.length > 0);
  for (const asset of assets) assert.equal((await request(asset)).status, 200);
  pass('Portal, JavaScript y salud de PostgreSQL disponibles por HTTP después de restaurar');
  const reservation = await request('/api/reservations', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nombre_visitante: 'Jocelyn Recuperacion Drive', email_visitante: 'laboratorio@example.com',
      fecha_visita: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10), cantidad_visitantes: 1 }) });
  assert.equal(reservation.status, 201);
  const newRow = (await reservation.json()).data;
  assert.ok(!rows.some(row => row.id === newRow.id || row.codigo_reserva === newRow.codigo_reserva));
  const finalList = await request('/api/reservations', { headers: { authorization: `Bearer ${token}` } });
  assert.equal((await finalList.json()).data.length, rows.length + 1);
  pass('Creación y consulta de una nueva reservación sintética después de recuperar');
  result.estado = 'APROBADA_RECUPERACION_ARCHIVOS_DESCARGADOS';
  result.tiempoVerificacionYRecuperacionLocalMs = Number((performance.now() - start).toFixed(2));
  result.limites = 'Incluye hashes, inicio del clúster, restauración y pruebas HTTP; excluye subida/descarga, infraestructura productiva y revisión visual del portal. No demuestra RPO/RTO productivo.';
} catch (error) {
  result.estado = 'FALLIDA';
  result.error = error.code || error.message;
  if (error.stderr) fs.writeFileSync(path.join(reportDir, 'error.log'), error.stderr);
  process.exitCode = 1;
} finally {
  if (api && api.exitCode === null) { const stopped = once(api, 'exit'); api.kill(); await stopped; }
  if (clusterStarted) {
    try { pg('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']); }
    catch { result.errorCierre = 'No se pudo detener el clúster de laboratorio'; process.exitCode = 1; }
  }
  result.fin = new Date().toISOString();
  fs.writeFileSync(path.join(reportDir, 'resultado.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
