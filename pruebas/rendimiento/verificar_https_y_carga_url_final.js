
import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TARGET_URL = (
  process.env.FINAL_URL || 'https://web-sinac-production-khogar.laravel.cloud'
).replace(/\/$/, '');

const parsedUrl = new URL(TARGET_URL);
if (parsedUrl.protocol !== 'https:') {
  console.error('[ERROR] FINAL_URL debe utilizar esquema https://');
  process.exit(1);
}

function calcularPercentil(arrOrdenado, p) {
  if (arrOrdenado.length === 0) return 0;
  const idx = Math.ceil((p / 100) * arrOrdenado.length) - 1;
  return arrOrdenado[Math.max(0, Math.min(idx, arrOrdenado.length - 1))];
}

function resumirMetricas(escenario, concurrencia, tiemposMs, codigosHttp, fallosRed, duracionSeg) {
  const ordenados = [...tiemposMs].sort((a, b) => a - b);
  const exitosas = codigosHttp['200'] || 0;
  const total = tiemposMs.length;
  const fallidas = total - exitosas;
  const suma = ordenados.reduce((acc, v) => acc + v, 0);
  const promedio = total > 0 ? suma / total : 0;
  const errorRate = total > 0 ? (fallidas / total) * 100 : 0;

  return {
    escenario,
    concurrenciaVUs: concurrencia,
    totalSolicitudes: total,
    exitosas,
    fallidas,
    fallosRed,
    codigosHttp,
    porcentajeErrores: Number(errorRate.toFixed(2)),
    rps: Number((duracionSeg > 0 ? total / duracionSeg : 0).toFixed(2)),
    duracionSeg: Number(duracionSeg.toFixed(2)),
    minMs: Number((ordenados[0] ?? 0).toFixed(2)),
    promedioMs: Number(promedio.toFixed(2)),
    p50Ms: Number(calcularPercentil(ordenados, 50).toFixed(2)),
    p95Ms: Number(calcularPercentil(ordenados, 95).toFixed(2)),
    p99Ms: Number(calcularPercentil(ordenados, 99).toFixed(2)),
    maxMs: Number((ordenados[ordenados.length - 1] ?? 0).toFixed(2)),
    cumpleCriterioErroresMenor1Pct: errorRate < 1,
    cumpleCriterioP95Menor1000Ms: calcularPercentil(ordenados, 95) < 1000,
    cumpleMetaEstrictaP95Menor500Ms: calcularPercentil(ordenados, 95) < 500,
  };
}

function inspeccionarCertificadoTls(hostname, port = 443) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        host: hostname,
        port,
        servername: hostname,
        rejectUnauthorized: true,
      },
      () => {
        const cert = socket.getPeerCertificate();
        const protocol = socket.getProtocol();
        const cipher = socket.getCipher();
        const authorized = socket.authorized;
        const validToDate = cert.valid_to ? new Date(cert.valid_to) : null;
        const diasRestantes = validToDate
          ? Math.floor((validToDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
          : null;

        socket.end();
        resolve({
          hostname,
          authorized,
          authorizationError: socket.authorizationError || null,
          protocol,
          cipher: cipher ? `${cipher.name} (${cipher.version})` : null,
          subject: cert.subject || null,
          issuer: cert.issuer || null,
          subjectaltname: cert.subjectaltname || null,
          validFrom: cert.valid_from || null,
          validTo: cert.valid_to || null,
          diasVigenciaRestantes: diasRestantes,
          fingerprint256: cert.fingerprint256 || null,
        });
      }
    );

    socket.setTimeout(10000, () => {
      socket.destroy(new Error('Timeout en conexión TLS'));
    });
    socket.on('error', reject);
  });
}

async function verificarHttpsYCabeceras() {
  const httpUrl = `http://${parsedUrl.host}/`;
  const redirectRes = await fetch(httpUrl, {
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });

  const httpsHomeRes = await fetch(`${TARGET_URL}/`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(10000),
  });
  await httpsHomeRes.text();

  const apiAreasRes = await fetch(`${TARGET_URL}/api/conservation-areas`, {
    signal: AbortSignal.timeout(10000),
  });
  const apiAreasBody = await apiAreasRes.json().catch(() => null);

  const healthRes = await fetch(`${TARGET_URL}/health`, {
    signal: AbortSignal.timeout(10000),
  });
  const healthContentType = healthRes.headers.get('content-type') || '';

  const unauthRes = await fetch(`${TARGET_URL}/api/reservations`, {
    signal: AbortSignal.timeout(10000),
  });
  await unauthRes.text();

  // Prueba negativa de solo validación (cuerpo vacío -> HTTP 400, sin crear registros)
  const t0Neg = performance.now();
  const negPostRes = await fetch(`${TARGET_URL}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
    signal: AbortSignal.timeout(10000),
  });
  const dtNegMs = Number((performance.now() - t0Neg).toFixed(2));
  const negPostBody = await negPostRes.json().catch(() => null);

  return {
    redireccionHttpAHttps: {
      urlSolicitada: httpUrl,
      statusHttp: redirectRes.status,
      locationHeader: redirectRes.headers.get('location'),
      redirigeAHttps:
        [301, 302, 307, 308].includes(redirectRes.status) &&
        String(redirectRes.headers.get('location') || '').startsWith('https://'),
    },
    respuestaHttpsPrincipal: {
      url: `${TARGET_URL}/`,
      statusHttp: httpsHomeRes.status,
      cabecerasSeguridad: {
        strictTransportSecurity: httpsHomeRes.headers.get('strict-transport-security'),
        xContentTypeOptions: httpsHomeRes.headers.get('x-content-type-options'),
        xFrameOptions: httpsHomeRes.headers.get('x-frame-options'),
        referrerPolicy: httpsHomeRes.headers.get('referrer-policy'),
        xPoweredBy: httpsHomeRes.headers.get('x-powered-by'),
        server: httpsHomeRes.headers.get('server'),
      },
    },
    endpointsComprobadosSinEscritura: {
      conservationAreas: {
        statusHttp: apiAreasRes.status,
        statusCampo: apiAreasBody?.status || null,
      },
      healthEndpoint: {
        statusHttp: healthRes.status,
        contentType: healthContentType,
      },
      reservationsSinToken: {
        statusHttp: unauthRes.status,
      },
      postNegativoSinCampos: {
        statusHttp: negPostRes.status,
        latenciaMs: dtNegMs,
        respuesta: negPostBody,
      },
    },
  };
}

async function ejecutarNivelCargaLectura(endpointPath, etiqueta, concurrencia, solicitudesPorVu) {
  const tiempos = [];
  const codigosHttp = {};
  let fallosRed = 0;

  const inicio = performance.now();
  const workers = Array.from({ length: concurrencia }, async () => {
    for (let i = 0; i < solicitudesPorVu; i++) {
      const t0 = performance.now();
      try {
        const res = await fetch(`${TARGET_URL}${endpointPath}`, {
          signal: AbortSignal.timeout(15000),
        });
        await res.arrayBuffer();
        const dt = performance.now() - t0;
        tiempos.push(dt);
        const key = String(res.status);
        codigosHttp[key] = (codigosHttp[key] || 0) + 1;
      } catch {
        const dt = performance.now() - t0;
        tiempos.push(dt);
        fallosRed++;
        codigosHttp['NETWORK_ERR'] = (codigosHttp['NETWORK_ERR'] || 0) + 1;
      }
    }
  });

  await Promise.all(workers);
  const duracionSeg = (performance.now() - inicio) / 1000;
  return resumirMetricas(etiqueta, concurrencia, tiempos, codigosHttp, fallosRed, duracionSeg);
}

async function main() {
  console.log(`=== COMPROBACIÓN DE HTTPS, TLS Y CARGA DE SOLO LECTURA EN URL FINAL ===`);
  console.log(`URL evaluada: ${TARGET_URL}`);
  console.log(`Modo: Solo lectura (0 escrituras en base de datos remota)\n`);

  const tlsInfo = await inspeccionarCertificadoTls(parsedUrl.hostname);
  console.log('[1/3] Certificado TLS verificado:', {
    protocol: tlsInfo.protocol,
    cipher: tlsInfo.cipher,
    authorized: tlsInfo.authorized,
    issuer: tlsInfo.issuer,
    validFrom: tlsInfo.validFrom,
    validTo: tlsInfo.validTo,
    diasVigenciaRestantes: tlsInfo.diasVigenciaRestantes,
  });

  const httpsChecks = await verificarHttpsYCabeceras();
  console.log('[2/3] Redirección HTTP->HTTPS y cabeceras comprobadas:', JSON.stringify(httpsChecks, null, 2));

  // Calentamiento ligero (2 peticiones GET) para estabilizar conexión keep-alive
  await fetch(`${TARGET_URL}/`).then((r) => r.arrayBuffer());
  await fetch(`${TARGET_URL}/api/conservation-areas`).then((r) => r.arrayBuffer());

  console.log('\n[3/3] Ejecutando prueba escalonada de capacidad (solo lectura GET)...');
  const nivelesVUs = [5, 10, 20, 35];
  const solicitudesPorVu = 10;
  const resultadosCarga = [];

  for (const vus of nivelesVUs) {
    const mHome = await ejecutarNivelCargaLectura('/', 'GET / (Página Principal HTTPS)', vus, solicitudesPorVu);
    console.log(
      `  [VUs=${vus}] ${mHome.escenario}: OK=${mHome.exitosas}/${mHome.totalSolicitudes} | Err=${mHome.porcentajeErrores}% | RPS=${mHome.rps} | Prom=${mHome.promedioMs}ms | P50=${mHome.p50Ms}ms | P95=${mHome.p95Ms}ms | P99=${mHome.p99Ms}ms | Max=${mHome.maxMs}ms`
    );

    const mApi = await ejecutarNivelCargaLectura(
      '/api/conservation-areas',
      'GET /api/conservation-areas (API Pública HTTPS)',
      vus,
      solicitudesPorVu
    );
    console.log(
      `  [VUs=${vus}] ${mApi.escenario}: OK=${mApi.exitosas}/${mApi.totalSolicitudes} | Err=${mApi.porcentajeErrores}% | RPS=${mApi.rps} | Prom=${mApi.promedioMs}ms | P50=${mApi.p50Ms}ms | P95=${mApi.p95Ms}ms | P99=${mApi.p99Ms}ms | Max=${mApi.maxMs}ms`
    );

    resultadosCarga.push(mHome, mApi);
  }

  const outDir = path.join(
    __dirname,
    '../evidencias_v_entregable_codex/seguridad_y_rendimiento_royner'
  );
  fs.mkdirSync(outDir, { recursive: true });

  const reporte = {
    fechaEjecucion: new Date().toISOString(),
    responsable: 'Royner Gutiérrez Ugalde',
    urlEvaluada: TARGET_URL,
    modoSeguridad: 'Solo lectura GET + 1 validación negativa POST {} (HTTP 400); cero registros insertados',
    tls: tlsInfo,
    httpsYCabeceras: httpsChecks,
    escalamientoCapacidadHttps: resultadosCarga,
  };

  const outPath = path.join(outDir, 'EV_ROYNER_HTTPS_Y_CARGA_URL_FINAL.json');
  fs.writeFileSync(outPath, JSON.stringify(reporte, null, 2), 'utf8');
  console.log(`\n=== REPORTE GUARDADO EN ${outPath} ===`);
}

main().catch((err) => {
  console.error('[ERROR]', err.message || err);
  process.exit(1);
});
