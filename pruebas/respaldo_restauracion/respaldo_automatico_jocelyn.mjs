import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const session = args[args.indexOf('--session') + 1];
if (!args.includes('--execute') || !args.includes('--session') || !/^\d{17}$/.test(session || '')) {
  console.error('Uso: node pruebas/respaldo_restauracion/respaldo_automatico_jocelyn.mjs --execute --session ID [--auto]');
  process.exit(1);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const privateDir = path.join(root, '.sinac-lab', session);
const dataDir = path.join(privateDir, 'pgdata');
const stamp = new Date().toISOString().replace(/\D/g, '');
const reportDir = path.join(root, 'pruebas/evidencias_jocelyn/automatizacion', stamp);
const backupDir = path.join(privateDir, 'respaldos_automaticos');
const pgBin = process.env.PG_BIN_DIR || 'C:\\Program Files\\PostgreSQL\\18\\bin';
fs.mkdirSync(reportDir, { recursive: true });
const result = { inicio: new Date().toISOString(), alcance: 'RESPALDO_LABORATORIO_LOCAL_SINTETICO',
  solicitudAuto: args.includes('--auto'), almacenamientoExternoAutomatico: false,
  pruebaDisparadorProgramador: 'Verificar por separado LastRunTime/LastTaskResult y horario del Programador' };
let started = false;
let env;
function pg(name, pgArgs, silent = false) {
  return execFileSync(path.join(pgBin, `${name}.exe`), pgArgs, { env, encoding: 'utf8',
    windowsHide: true, timeout: 90000, stdio: silent ? 'ignore' : ['ignore', 'pipe', 'pipe'] });
}
try {
  const metadata = JSON.parse(fs.readFileSync(path.join(root, 'pruebas/evidencias_jocelyn', session, 'sesion_drive.json'), 'utf8'));
  // El ensayo dejó el origen aislado con este nombre, sin alterar sus registros.
  const database = `${metadata.sourceDatabase}_aislada`;
  if (!/^sinac_lab_test_[a-z0-9_]+$/.test(database)) throw new Error('Nombre de base de laboratorio inválido');
  const secrets = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))'],
    { input: fs.readFileSync(path.join(privateDir, 'drive_recovery.dpapi'), 'utf8'), encoding: 'utf8', windowsHide: true }));
  env = { ...process.env, DATABASE_URL: '', DB_HOST: '127.0.0.1', DB_PORT: '15432',
    DB_DATABASE: database, DB_USERNAME: 'postgres', DB_PASSWORD: secrets.password, PGPASSWORD: secrets.password,
    BACKUP_PASSPHRASE: secrets.passphrase, BACKUP_DIR: backupDir, BACKUP_EVIDENCE_DIR: reportDir,
    PG_BIN_DIR: pgBin, PGSSLMODE: 'disable' };
  let running = false;
  try { pg('pg_ctl', ['-D', dataDir, 'status'], true); running = true; }
  catch (error) { if (error.status !== 3) throw error; }
  if (!running) {
    const probe = net.createServer();
    await new Promise((resolve, reject) => probe.once('error', reject).listen(15432, '127.0.0.1', resolve));
    await new Promise(resolve => probe.close(resolve));
    pg('pg_ctl', ['-D', dataDir, '-l', path.join(privateDir, 'postgres.log'), '-o', '-h 127.0.0.1 -p 15432', '-w', 'start'], true);
    started = true;
  }
  const actualDataDir = pg('psql', ['-X', '--no-password', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', '15432',
    '-U', 'postgres', '-d', 'postgres', '-t', '-A', '-c', 'SHOW data_directory;']).trim();
  if (path.resolve(actualDataDir).toLowerCase() !== path.resolve(dataDir).toLowerCase()) {
    throw new Error('El servidor no corresponde al clúster de laboratorio esperado');
  }
  const output = execFileSync(process.execPath, ['pruebas/respaldo_restauracion/respaldo_postgresql.js',
    ...(args.includes('--auto') ? ['--auto'] : [])], { cwd: root, env, encoding: 'utf8', windowsHide: true,
    timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] });
  fs.writeFileSync(path.join(reportDir, 'ejecucion.log'), output);
  const meta = JSON.parse(fs.readFileSync(path.join(reportDir, 'ultimo_respaldo_pg.json'), 'utf8'));
  const file = path.join(backupDir, meta.encryptedFileName);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (hash !== meta.sha256Encrypted) throw new Error('Hash del respaldo generado no coincide');
  if (Date.parse(meta.timestamp) < Date.parse(result.inicio)) throw new Error('El respaldo no es nuevo');
  result.estado = 'APROBADA_GENERACION_RESPALDO';
  result.baseLaboratorio = database;
  result.archivoCifrado = meta.encryptedFileName;
  result.sha256 = hash;
  result.archivoNuevo = true;
  result.hashVerificado = true;
  result.reservacionesEnRespaldo = meta.totalReservaciones;
  result.destinoPrivadoLocal = backupDir;
  result.fechaRespaldo = meta.timestamp;
  const syncConfigPath = path.join(privateDir, 'drive_sync_config.json');
  if (fs.existsSync(syncConfigPath)) {
    const syncConfig = JSON.parse(fs.readFileSync(syncConfigPath, 'utf8'));
    if (syncConfig.enabled === true) {
      if (typeof syncConfig.destination !== 'string' || !path.isAbsolute(syncConfig.destination)) {
        throw new Error('La carpeta sincronizada de Drive debe ser una ruta absoluta');
      }
      // Exigir que Drive ya esté disponible; no crear una unidad/carpeta sustituta.
      if (!fs.statSync(syncConfig.destination).isDirectory()) throw new Error('La carpeta de Drive no está disponible');
      const manifestName = meta.encryptedFileName.replace(/\.dump\.enc$/, '.manifest.json');
      const syncRunDir = path.join(syncConfig.destination, meta.encryptedFileName.replace(/\.dump\.enc$/, ''));
      fs.mkdirSync(syncRunDir);
      const copied = [];
      for (const fileName of [meta.encryptedFileName, meta.hashFileName, manifestName]) {
        if (path.basename(fileName) !== fileName) throw new Error('Nombre de respaldo inseguro');
        const sourcePath = path.join(backupDir, fileName);
        const destinationPath = path.join(syncRunDir, fileName);
        fs.copyFileSync(sourcePath, destinationPath, fs.constants.COPYFILE_EXCL);
        const sha = location => crypto.createHash('sha256').update(fs.readFileSync(location)).digest('hex');
        if (sha(sourcePath) !== sha(destinationPath)) throw new Error('La copia a la carpeta de Drive no coincide');
        copied.push(fileName);
      }
      result.copiaCarpetaDrive = { estado: 'COPIADA_Y_VERIFICADA_LOCALMENTE', destino: syncRunDir,
        archivos: copied, sincronizacionRemota: 'PENDIENTE de confirmación en Google Drive; la copia local no demuestra subida' };
    }
  }
} catch (error) {
  result.estado = 'FALLIDA';
  result.error = error.code || error.message;
  if (error.stderr) fs.writeFileSync(path.join(reportDir, 'error.log'), error.stderr);
  process.exitCode = 1;
} finally {
  if (started) {
    try { pg('pg_ctl', ['-D', dataDir, '-m', 'fast', '-w', 'stop'], true); }
    catch { result.errorCierre = 'No se pudo detener el clúster iniciado por esta ejecución'; process.exitCode = 1; }
  }
  result.codigoSalida = process.exitCode || 0;
  result.fin = new Date().toISOString();
  fs.writeFileSync(path.join(reportDir, 'resultado.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
