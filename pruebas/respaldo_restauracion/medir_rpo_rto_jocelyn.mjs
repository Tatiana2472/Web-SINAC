import fs from 'node:fs';
import pgClient from 'pg';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

// Crea exclusivamente un clúster nuevo local. No lee .env ni usa producción.
if (!process.argv.includes('--execute')) {
  console.error('Use --execute para crear y probar un laboratorio nuevo con datos ficticios.');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const stamp = new Date().toISOString().replace(/\D/g, '');
const privateDir = path.join(root, '.sinac-lab', stamp);
const evidenceDir = path.join(root, 'pruebas/evidencias_jocelyn', stamp);
const pgBin = process.env.PG_BIN_DIR || 'C:\\Program Files\\PostgreSQL\\18\\bin';
const source = `sinac_lab_test_jocelyn_${stamp}`;
const restored = `sinac_lab_restore_jocelyn_${stamp}`;
const sourceCopy = `${source}_aislada`;
const password = crypto.randomBytes(32).toString('hex');
const token = crypto.randomBytes(32).toString('hex');
const env = { ...process.env, DATABASE_URL: '', DB_HOST: '127.0.0.1', DB_PORT: '15432',
  DB_DATABASE: source, DB_USERNAME: 'postgres', DB_PASSWORD: password,
  PGPASSWORD: password, PGSSLMODE: 'disable', PG_BIN_DIR: pgBin,
  BACKUP_EVIDENCE_DIR: evidenceDir,
  BACKUP_DIR: path.join(privateDir, 'respaldos'),
  BACKUP_PASSPHRASE: crypto.randomBytes(32).toString('hex'), ADMIN_TOKEN: token };
const dataDir = path.join(privateDir, 'pgdata');
const result = { inicio: new Date().toISOString(), alcance: 'LABORATORIO_LOCAL_SINTETICO',
  copiaExternaVerificada: false, uptimeRobotConfigurado: false, pruebas: [] };
let api;
let recoveryLock;
let recoveryPoint;
let clusterStarted = false;
fs.mkdirSync(privateDir, { recursive: true });
fs.mkdirSync(evidenceDir, { recursive: true });

function pg(name, args) {
  const output = execFileSync(path.join(pgBin, `${name}.exe`), args,
    { env, encoding: 'utf8', windowsHide: true, timeout: 90000,
      stdio: name === 'pg_ctl' ? 'ignore' : ['ignore', 'pipe', 'pipe'] });
  return output?.trim() || '';
}
function sql(query, database = 'postgres') {
  return pg('psql', ['-X', '--no-password', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1',
    '-p', '15432', '-U', 'postgres', '-d', database, '-t', '-A', '-c', query]);
}
function runScript(file, overrides = {}, logName) {
  const output = execFileSync(process.execPath, [path.join(root, file)], {
    cwd: root, env: { ...env, ...overrides }, encoding: 'utf8', windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (logName) fs.writeFileSync(path.join(evidenceDir, logName), output);
}
function expectRestoreFailure(overrides, expected, logName) {
  let failed = false;
  try { runScript('pruebas/respaldo_restauracion/restauracion_postgresql.js', overrides); }
  catch (error) {
    assert.equal(error.status, 1);
    const output = String(error.stdout || '') + String(error.stderr || '');
    assert.match(output, expected);
    fs.writeFileSync(path.join(evidenceDir, logName), output);
    failed = true;
  }
  assert.ok(failed, 'La restauración debió rechazar la entrada inválida');
}
async function freePort(port) {
  const probe = net.createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(port, '127.0.0.1', resolve));
  const chosen = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  return chosen;
}
async function stopApi() {
  if (!api || api.exitCode !== null) return;
  const stopped = once(api, 'exit');
  api.kill();
  await stopped;
}
let apiPort;
async function startApi(database, label) {
  const fd = fs.openSync(path.join(evidenceDir, `${label}.log`), 'wx');
  api = spawn(process.execPath, ['server/index.js'], { cwd: root,
    env: { ...env, DB_DATABASE: database, PORT: String(apiPort) }, windowsHide: true,
    stdio: ['ignore', fd, fd] });
  fs.closeSync(fd);
  for (let i = 0; i < 100; i++) {
    if (api.exitCode !== null) throw new Error(`El servidor ${label} terminó antes de estar disponible.`);
    try {
      const response = await fetch(`http://127.0.0.1:${apiPort}/health`, { signal: AbortSignal.timeout(1000) });
      if (response.ok && (await response.json()).database === 'up') return;
    } catch { /* Esperar la inicialización local. */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`El servidor ${label} no quedó disponible.`);
}
async function request(route, options = {}) {
  return fetch(`http://127.0.0.1:${apiPort}${route}`, { signal: AbortSignal.timeout(10000), ...options });
}
async function reserve(name) {
  const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const response = await request('/api/reservations', { method: 'POST',
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      nombre_visitante: name, email_visitante: 'laboratorio@example.com',
      fecha_visita: future, cantidad_visitantes: 2, telefono_visitante: '+506 8888-8888',
    }) });
  assert.equal(response.status, 201);
  return (await response.json()).data;
}
async function readReservations() {
  const response = await request('/api/reservations', { headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.status, 200);
  return (await response.json()).data;
}
function passed(name) { result.pruebas.push({ prueba: name, estado: 'APROBADA' }); console.log(`OK: ${name}`); }

try {
  await freePort(15432);
  apiPort = await freePort(0);
  const pwFile = path.join(privateDir, 'initdb-password.tmp');
  fs.writeFileSync(pwFile, password, { flag: 'wx' });
  try { pg('initdb', ['-D', dataDir, '-U', 'postgres', '--auth=scram-sha-256', '--pwfile', pwFile, '--encoding=UTF8', '--locale=C']); }
  finally { fs.unlinkSync(pwFile); }
  pg('pg_ctl', ['-D', dataDir, '-l', path.join(privateDir, 'postgres.log'),
    '-o', '-h 127.0.0.1 -p 15432', '-w', 'start']);
  clusterStarted = true;
  sql(`CREATE DATABASE "${source}";`);
  await startApi(source, 'servidor_origen');
  for (const name of ['Jocelyn Prueba Uno', 'Jocelyn Prueba Dos', 'Jocelyn Prueba Tres']) await reserve(name);
  const before = await readReservations();
  assert.equal(before.length, 3);
  passed('Creación y consulta de tres reservaciones ficticias mediante API');
  // Laboratorio nuevo sin otros escritores. SHARE bloquea INSERT/UPDATE/DELETE
  // y permite que pg_dump lea. El punto certificado es posterior al respaldo,
  // con el mismo estado de reservas todavía protegido contra escrituras.
  recoveryLock = new pgClient.Client({ host: '127.0.0.1', port: 15432,
    database: source, user: 'postgres', password });
  await recoveryLock.connect();
  const tables = await recoveryLock.query("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename");
  assert.deepEqual(tables.rows.map(r => r.tablename), ['reservaciones']);
  await recoveryLock.query('BEGIN');
  await recoveryLock.query('LOCK TABLE public.reservaciones IN SHARE MODE');
  const lockStarted = new Date().toISOString();
  runScript('pruebas/respaldo_restauracion/respaldo_postgresql.js', {}, 'respaldo.log');
  const checkpoint = await recoveryLock.query('SELECT clock_timestamp() AS checkpoint');
  recoveryPoint = checkpoint.rows[0].checkpoint.toISOString();
  const protectedRows = await recoveryLock.query('SELECT * FROM reservaciones ORDER BY id');
  assert.equal(protectedRows.rowCount, 3);
  result.puntoRecuperacion = { instanteUTC: recoveryPoint, bloqueoDesdeUTC: lockStarted,
    metodo: 'Estado de la única tabla pública conservado sin escrituras durante el respaldo y hasta el punto certificado; equivalencia comprobada al restaurar.',
    noEsTimestampSnapshotPgDump: true, tablas: ['reservaciones'], reservas: 3 };
  fs.writeFileSync(path.join(evidenceDir, 'punto_recuperacion.json'), JSON.stringify(result.puntoRecuperacion, null, 2));
  await recoveryLock.query('COMMIT');
  await recoveryLock.end();
  recoveryLock = null;
  const manifestName = fs.readdirSync(env.BACKUP_DIR).find(name => name.endsWith('.manifest.json'));
  const manifest = JSON.parse(fs.readFileSync(path.join(env.BACKUP_DIR, manifestName), 'utf8'));
  const downloadDir = path.join(privateDir, 'copia_local_para_restaurar');
  fs.mkdirSync(downloadDir);
  for (const file of [manifest.encryptedFileName, manifest.hashFileName, manifestName]) {
    fs.copyFileSync(path.join(env.BACKUP_DIR, file), path.join(downloadDir, file), fs.constants.COPYFILE_EXCL);
  }
  fs.copyFileSync(path.join(downloadDir, manifestName), path.join(evidenceDir, 'manifiesto_respaldo.json'));
  passed('Respaldo AES-256-GCM con hash y manifiesto transportable');
  if (process.argv.includes('--prepare-drive')) {
    // La clave debe sobrevivir al ensayo para recuperar la copia descargada.
    // DPAPI la protege para esta cuenta Windows y nunca se incluye en la subida.
    const protectedSecrets = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Add-Type -AssemblyName System.Security; $bytes=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))'],
      { input: JSON.stringify({ password, passphrase: env.BACKUP_PASSPHRASE }), encoding: 'utf8', windowsHide: true });
    fs.writeFileSync(path.join(privateDir, 'drive_recovery.dpapi'), protectedSecrets.trim(), { flag: 'wx' });
    const uploadDir = path.join(root, 'output/respaldos_drive', stamp);
    fs.mkdirSync(uploadDir, { recursive: true });
    for (const file of [manifest.encryptedFileName, manifest.hashFileName, manifestName]) {
      fs.copyFileSync(path.join(env.BACKUP_DIR, file), path.join(uploadDir, file), fs.constants.COPYFILE_EXCL);
    }
    const session = { session: stamp, sourceDatabase: source, manifestName,
      backupFiles: [manifest.encryptedFileName, manifest.hashFileName, manifestName],
      expectedRows: before, uploadDir, alcance: 'RESPALDO_POSTGRESQL_SINTETICO_NO_PRODUCTIVO',
      clave: 'DPAPI local; no subir drive_recovery.dpapi ni la carpeta .sinac-lab a Drive',
      recuperacionExterna: 'PENDIENTE de subir, descargar y restaurar la copia de Google Drive' };
    fs.writeFileSync(path.join(evidenceDir, 'sesion_drive.json'), JSON.stringify(session, null, 2), { flag: 'wx' });
    result.preparacionDrive = { session: stamp, uploadDir, manifestName, claveProtegidaDPAPI: true };
    passed('Paquete para Drive preparado con clave de laboratorio protegida localmente mediante DPAPI');
  }
  const restoreEnv = { DB_RESTORE_DATABASE: restored, BACKUP_DIR: downloadDir,
    BACKUP_MANIFEST_PATH: path.join(downloadDir, manifestName), SINAC_RESTORE_LAB_AUTHORIZED: '1' };
  const encryptedPath = path.join(downloadDir, manifest.encryptedFileName);
  const originalBytes = fs.readFileSync(encryptedPath);
  const alteredBytes = Buffer.from(originalBytes);
  alteredBytes[alteredBytes.length - 1] ^= 1;
  fs.writeFileSync(encryptedPath, alteredBytes);
  expectRestoreFailure(restoreEnv, /ERROR DE INTEGRIDAD/, 'rechazo_hash_alterado.log');
  fs.writeFileSync(encryptedPath, originalBytes);
  expectRestoreFailure({ ...restoreEnv, BACKUP_PASSPHRASE: 'clave-incorrecta-sintetica' },
    /authenticate|authenticat|Unsupported state/i, 'rechazo_clave_incorrecta.log');
  assert.equal(sql(`SELECT COUNT(*) FROM pg_database WHERE datname = '${restored}';`), '0');
  passed('Rechazo de respaldo alterado y clave incorrecta antes de crear la base destino');
  await new Promise(resolve => setTimeout(resolve, 5000));
  const afterBackup = await reserve('Jocelyn Posterior Respaldo');
  const sourceRows = await readReservations();
  assert.equal(sourceRows.length, 4);
  fs.writeFileSync(path.join(evidenceDir, 'reservas_antes_incidente.json'), JSON.stringify(sourceRows, null, 2));
  const incidentAt = new Date();
  const rtoStart = performance.now();
  result.declaracionIncidente = { instanteUTC: incidentAt.toISOString(),
    accion: 'Detener backend local y aislar base de origen por cambio de nombre',
    inicioRelojMonotonoMs: rtoStart };
  fs.writeFileSync(path.join(evidenceDir, 'declaracion_incidente.json'), JSON.stringify(result.declaracionIncidente, null, 2));
  await stopApi();
  sql(`ALTER DATABASE "${source}" RENAME TO "${sourceCopy}";`);
  runScript('pruebas/respaldo_restauracion/restauracion_postgresql.js', restoreEnv, 'restauracion.log');
  passed('Restauración en una base nueva sin consultar la base de origen');
  await startApi(restored, 'servidor_restaurado');
  const recovered = await readReservations();
  assert.deepEqual(recovered, before);
  assert.ok(!recovered.some(row => row.codigo_reserva === afterBackup.codigo_reserva));
  assert.equal((await request('/api/reservations')).status, 401);
  const portal = await request('/');
  assert.equal(portal.status, 200);
  const html = await portal.text();
  assert.ok(html.includes('id="root"'));
  const scripts = [...html.matchAll(/src="([^"]+\.js)"/g)].map(match => match[1]);
  assert.ok(scripts.length > 0);
  for (const asset of scripts) assert.equal((await request(asset)).status, 200);
  const newReservation = await reserve('Jocelyn Despues Restauracion');
  assert.ok(!before.some(row => row.id === newReservation.id));
  assert.equal((await readReservations()).length, 4);
  const rtoMs = performance.now() - rtoStart;
  const verifiedAt = new Date().toISOString();
  result.rpoLaboratorioMs = incidentAt.getTime() - Date.parse(recoveryPoint);
  result.rpoNota = 'Intervalo desde el estado recuperable certificado hasta la declaración de incidente; una reserva confirmada posterior queda fuera. No es RPO productivo ni objetivo de servicio.';
  result.verificacionFuncional = { instanteUTC: verifiedAt, health: 200,
    reservasRecuperadasExactas: recovered.length, reservaPosteriorAusente: true,
    portalHTTP: 200, archivosJavaScriptHTTP: 200, accesoSinToken: 401,
    nuevaReservaHTTP: 201, totalDespuesNuevaReserva: 4 };
  fs.writeFileSync(path.join(evidenceDir, 'reservas_restauradas.json'), JSON.stringify(recovered, null, 2));
  fs.writeFileSync(path.join(evidenceDir, 'verificacion_funcional.json'), JSON.stringify(result.verificacionFuncional, null, 2));
  passed('Portal y JavaScript disponibles por HTTP; API conserva datos y permite reservar tras restaurar');
  result.estado = 'APROBADA_LABORATORIO';
  result.baseOrigen = source;
  result.baseRestaurada = restored;
  result.reservacionesRecuperadas = recovered.length;
  result.reservacionesPosterioresAlRespaldoPerdidas = 1;
  result.incidente = incidentAt.toISOString();
  result.servicioVerificado = verifiedAt;
  result.rtoLaboratorioMs = Number(rtoMs.toFixed(2));
  result.antiguedadInicioRespaldoAlIncidenteMs = incidentAt - new Date(manifest.timestamp);
  result.antiguedadUltimaReservaRecuperadaAlIncidenteMs = incidentAt - new Date(Math.max(...before.map(row => Date.parse(row.created_at))));

  result.rtoNota = 'Desde inicio de interrupción del servidor local hasta comprobar portal por HTTP, lectura y nueva reserva; excluye recuperación de infraestructura, descarga externa e interacción visual.';
  expectRestoreFailure(restoreEnv, /ya existe/, 'rechazo_destino_existente.log');
  assert.equal((await readReservations()).length, 4);
  passed('Rechazo de restauración sobre base existente sin modificar reservaciones');
  pg('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']);
  clusterStarted = false;
  const healthDown = await request('/health', { signal: AbortSignal.timeout(25000) });
  assert.equal(healthDown.status, 503);
  assert.equal((await healthDown.json()).database, 'down');
  pg('pg_ctl', ['-D', dataDir, '-l', path.join(privateDir, 'postgres.log'),
    '-o', '-h 127.0.0.1 -p 15432', '-w', 'start']);
  clusterStarted = true;
  const healthUp = await request('/health');
  assert.equal(healthUp.status, 200);
  assert.equal((await readReservations()).length, 4);
  result.healthFallaControlada = { baseDetenida: 503, baseRecuperada: 200, alcance: 'local; no es una alerta UptimeRobot' };
  passed('Health devuelve 503 ante caída local de PostgreSQL y 200 al recuperar la base');
} catch (error) {
  result.estado = 'FALLIDA';
  result.error = error.code || error.message;
  if (error.stderr) fs.writeFileSync(path.join(evidenceDir, 'error.log'), error.stderr);
  process.exitCode = 1;
} finally {
  if (recoveryLock) { await recoveryLock.query('ROLLBACK').catch(() => {}); await recoveryLock.end().catch(() => {}); }
  await stopApi();
  if (clusterStarted) {
    try { pg('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop']); }
    catch { result.errorCierre = 'No se pudo detener el clúster de laboratorio'; process.exitCode = 1; }
  }
  result.fin = new Date().toISOString();
  fs.writeFileSync(path.join(evidenceDir, 'resultado.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
