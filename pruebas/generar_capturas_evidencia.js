import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!process.argv.includes('--from-evidence') || process.env.SINAC_GENERATE_EVIDENCE_AUTHORIZED !== '1') {
  console.error('[BLOQUEADO] Este generador no crea capturas aprobadas automáticamente.');
  console.error('Use --from-evidence y autorización explícita.');
  process.exit(1);
}

const outDir = path.join(__dirname, '../evidencias_royner');
fs.mkdirSync(outDir, { recursive: true });

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

async function renderTerminalPng(filename, title, subtitle, lines) {
  const width = 1280;
  const lineHeight = 24;
  const headerHeight = 85;
  const height = Math.max(420, headerHeight + lines.length * lineHeight + 35);
  const renderedLines = lines.map((line, index) => {
    const y = headerHeight + 25 + index * lineHeight;
    const color = line.startsWith('===') || line.includes('OK') || line.includes('APROBADA') ? '#4ade80'
      : line.startsWith('$') || line.startsWith('PS ') ? '#38bdf8'
        : line.includes('ERROR') || line.includes('BLOQUEADO') ? '#fbbf24' : '#e2e8f0';
    return `<text x="28" y="${y}" fill="${color}" font-family="Consolas, 'Courier New', monospace" font-size="14.5">${escapeXml(line)}</text>`;
  }).join('\n');
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" rx="12" fill="#0f172a"/><rect width="100%" height="58" rx="12" fill="#1e293b"/>
    <circle cx="26" cy="29" r="7" fill="#ef4444"/><circle cx="48" cy="29" r="7" fill="#f59e0b"/><circle cx="70" cy="29" r="7" fill="#22c55e"/>
    <text x="98" y="26" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="bold">${escapeXml(title)}</text>
    <text x="98" y="45" fill="#94a3b8" font-family="Segoe UI, Arial, sans-serif" font-size="12.5">${escapeXml(subtitle)}</text>
    ${renderedLines}
  </svg>`;
  const target = path.join(outDir, filename);
  await sharp(Buffer.from(svg)).png().toFile(target);
  console.log('Imagen generada:', target);
}

function readNonEmptyLines(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/);
}

async function renderBackupEvidence() {
  const backupLog = readNonEmptyLines(path.join(__dirname, 'respaldo_restauracion/respaldo_postgresql.log'));
  if (backupLog) {
    await renderTerminalPng('08_respaldo_automatico_postgresql.png', 'Respaldo automático PostgreSQL — evidencia real',
      'Fuente: respaldo_postgresql.log; no se generan datos sintéticos',
      ['PS> node pruebas/respaldo_restauracion/respaldo_postgresql.js --auto', '', ...backupLog]);
  }

  const metaPath = path.join(__dirname, 'respaldo_restauracion/ultimo_respaldo_pg.json');
  if (fs.existsSync(metaPath)) {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    await renderTerminalPng('09_verificacion_externa_sha256_pg.png', 'Verificación SHA-256 del respaldo PostgreSQL',
      'Metadatos reales; secretos y filas omitidos', [
        `archivo=${meta.encryptedFileName || 'no disponible'}`,
        `sha256Encrypted=${meta.sha256Encrypted || 'no disponible'}`,
        `sha256Original=${meta.sha256Original || 'no disponible'}`,
        `base=${meta.sourceDatabase || 'no disponible'}`,
        `registros=${meta.totalReservaciones ?? 'no disponible'}`,
        '=== MANIFIESTO LEÍDO; REQUIERE VERIFICACIÓN EXTERNA INDEPENDIENTE ===',
      ]);
  }

  const restoreLog = readNonEmptyLines(path.join(__dirname, 'respaldo_restauracion/restauracion_postgresql.log'));
  if (restoreLog) {
    await renderTerminalPng('10_restauracion_limpia_rpo_rto_pg.png', 'Restauración PostgreSQL y RPO/RTO — evidencia real',
      'Fuente: restauracion_postgresql.log; destino de laboratorio protegido',
      ['PS> node pruebas/respaldo_restauracion/restauracion_postgresql.js', '', ...restoreLog]);
  }
}

async function main() {
  const manifestPath = path.join(__dirname, 'evidencia_real_migracion.json');
  if (!fs.existsSync(manifestPath)) throw new Error('[PENDIENTE] No existe evidencia_real_migracion.json; no se generan capturas.');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.ejecucionRealVerificada !== true) throw new Error('[PENDIENTE] El manifiesto no confirma una ejecución real verificada.');
  console.log('[PENDIENTE/REAL] Evidencia real detectada. Revise los artefactos antes de aprobar producción.');
  await renderBackupEvidence();
}

main().catch((error) => { console.error(error.message); process.exit(1); });
