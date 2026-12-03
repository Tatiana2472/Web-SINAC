import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (!process.argv.includes('--from-evidence') || process.env.SINAC_GENERATE_EVIDENCE_AUTHORIZED !== '1') {
  console.error('[BLOQUEADO] Este generador no crea capturas aprobadas automáticamente.');
  console.error('            Use únicamente archivos de ejecución verificables con --from-evidence y autorización explícita.');
  process.exit(1);
}

const outDir = path.join(__dirname, '../evidencias_royner');
fs.mkdirSync(outDir, { recursive: true });

function escapeXml(unsafe) {
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function renderTerminalPng(filename, title, subtitle, lines) {
  const width = 1280;
  const lineHeight = 24;
  const headerHeight = 85;
  const paddingBottom = 35;
  const height = Math.max(420, headerHeight + lines.length * lineHeight + paddingBottom);

  const renderedLines = lines
    .map((line, i) => {
      const y = headerHeight + 25 + i * lineHeight;
      let color = '#e2e8f0';
      if (line.startsWith('===') || line.includes('EXITOSAMENTE') || line.includes('APROBADA')) {
        color = '#4ade80';
      } else if (line.startsWith('$') || line.startsWith('PS ')) {
        color = '#38bdf8';
      } else if (line.includes('HTTP 400') || line.includes('error')) {
        color = '#fbbf24';
      } else if (line.includes('SHA-256') || line.includes('PRAGMA') || line.includes('Resultado [')) {
        color = '#a78bfa';
      } else if (line.startsWith('//') || line.startsWith('#')) {
        color = '#94a3b8';
      }
      return `<text x="28" y="${y}" fill="${color}" font-family="Consolas, 'Courier New', monospace" font-size="14.5">${escapeXml(line)}</text>`;
    })
    .join('\n');

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" rx="12" fill="#0f172a"/>
    <rect width="100%" height="58" rx="12" fill="#1e293b"/>
    <rect y="46" width="100%" height="12" fill="#1e293b"/>
    <circle cx="26" cy="29" r="7" fill="#ef4444"/>
    <circle cx="48" cy="29" r="7" fill="#f59e0b"/>
    <circle cx="70" cy="29" r="7" fill="#22c55e"/>
    <text x="98" y="26" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="bold">${escapeXml(title)}</text>
    <text x="98" y="45" fill="#94a3b8" font-family="Segoe UI, Arial, sans-serif" font-size="12.5">${escapeXml(subtitle)}</text>
    ${renderedLines}
  </svg>`;

  const target = path.join(outDir, filename);
  await sharp(Buffer.from(svg)).png().toFile(target);
  console.log('Imagen generada:', target);
}

async function main() {
  const manifestPath = path.join(__dirname, 'evidencia_real_migracion.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('[PENDIENTE] No existe evidencia_real_migracion.json; no se generan capturas.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (manifest.ejecucionRealVerificada !== true) {
    throw new Error('[PENDIENTE] El manifiesto no confirma una ejecución real verificada; no se generan capturas aprobadas.');
  }

  console.log('[PENDIENTE/REAL] Evidencia real detectada. Revise los artefactos antes de aprobar producción.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

async function mainLegacyNoUsar() {
  throw new Error('[DESACTIVADO] No se permite la generación heredada de capturas.');
}

