import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN;
const LAB_AUTHORIZED = process.env.SINAC_LOAD_TEST_AUTHORIZED === '1';
const LAB_ID = process.env.SINAC_TEST_LAB_ID || '';
const ALLOW_WRITES = process.env.SINAC_ALLOW_WRITE_TESTS === '1';
const RUN_ID = process.env.LOAD_RUN_ID || new Date().toISOString().replace(/[:.]/g, '-');
const EVIDENCE_DIR = path.resolve(process.env.LOAD_EVIDENCE_DIR || path.join(__dirname, 'resultados_carga'));

function parsePositiveEnv(name, fallback, max) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`${name} debe ser un entero positivo`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
    throw new Error(`${name} debe estar entre 1 y ${max}`);
  }
  return parsed;
}

try {
  if (!LAB_AUTHORIZED) throw new Error('Prueba bloqueada: configure SINAC_LOAD_TEST_AUTHORIZED=1');
  if (!/^sinac_lab_[a-z0-9_]+$/i.test(LAB_ID)) {
    throw new Error('Prueba bloqueada: configure SINAC_TEST_LAB_ID con el patrón sinac_lab_<nombre>');
  }
  if (/produccion|production|staging|prd/i.test(LAB_ID)) {
    throw new Error('Prueba bloqueada: el identificador indica producción o staging');
  }

  const url = new URL(BASE_URL);
  const safeHost = ['127.0.0.1', 'localhost'].includes(url.hostname.toLowerCase()) ||
    url.hostname.toLowerCase().startsWith('sinac-lab-');
  if (!safeHost || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Prueba bloqueada: BASE_URL no corresponde a un laboratorio permitido');
  }
  if (url.protocol === 'https:' && !LAB_AUTHORIZED) {
    throw new Error('Prueba HTTPS bloqueada sin autorización explícita');
  }
} catch (error) {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
}

if (!ADMIN_TOKEN) {
  console.error('[ERROR] La variable de entorno ADMIN_TOKEN no está definida.');
  process.exit(1);
}

const authHeaders = { Authorization: `Bearer ${ADMIN_TOKEN}` };
const CONCURRENCIA = parsePositiveEnv('LOAD_CONCURRENCY', 5, 20);
const SOLICITUDES_POR_CLIENTE = parsePositiveEnv('LOAD_REQUESTS_PER_CLIENT', 10, 20);
const TOTAL_SOLICITUDES_MAX = CONCURRENCIA * SOLICITUDES_POR_CLIENTE;
const TIMEOUT_PETICION_MS = parsePositiveEnv('LOAD_REQUEST_TIMEOUT_MS', 5000, 30000);
const TIMEOUT_TOTAL_MS = parsePositiveEnv('LOAD_TOTAL_TIMEOUT_MS', 120000, 600000);
const logPath = path.join(EVIDENCE_DIR, `resultados_carga_${RUN_ID}.log`);

function calcularPercentil(arrOrdenado, p) {
  if (arrOrdenado.length === 0) return 0;
  const idx = Math.ceil((p / 100) * arrOrdenado.length) - 1;
  return arrOrdenado[Math.max(0, Math.min(idx, arrOrdenado.length - 1))];
}

function resumirMetricas(nombre, tiemposMs, exitos, fallos, duracionTotalSeg) {
  const ordenados = [...tiemposMs].sort((a, b) => a - b);
  const total = exitos + fallos;
  const suma = ordenados.reduce((acc, v) => acc + v, 0);
  const promedio = total > 0 ? suma / ordenados.length : 0;
  const min = ordenados[0] ?? 0;
  const max = ordenados[ordenados.length - 1] ?? 0;
  const p50 = calcularPercentil(ordenados, 50);
  const p95 = calcularPercentil(ordenados, 95);
  const p99 = calcularPercentil(ordenados, 99);
  const rps = duracionTotalSeg > 0 ? total / duracionTotalSeg : 0;
  const errorRate = total > 0 ? (fallos / total) * 100 : 0;

  return {
    endpoint: nombre,
    totalSolicitudes: total,
    exitosas: exitos,
    fallidas: fallos,
    porcentajeErrores: Number(errorRate.toFixed(2)),
    rps: Number(rps.toFixed(2)),
    promedioMs: Number(promedio.toFixed(2)),
    minMs: Number(min.toFixed(2)),
    p50Ms: Number(p50.toFixed(2)),
    p95Ms: Number(p95.toFixed(2)),
    p99Ms: Number(p99.toFixed(2)),
    maxMs: Number(max.toFixed(2)),
    cumpleUmbralErrores: errorRate === 0,
    cumpleUmbralP95: p95 < 500,
  };
}

async function ejecutarEscenario(nombre, fnRequest) {
  const tiempos = [];
  let exitos = 0;
  let fallos = 0;
  let completadas = 0;
  const totalEsperadas = CONCURRENCIA * SOLICITUDES_POR_CLIENTE;

  console.log(`  [Escenario] "${nombre}" — ${totalEsperadas} solicitudes (${CONCURRENCIA} VUs x ${SOLICITUDES_POR_CLIENTE})`);
  const inicio = performance.now();

  const workers = Array.from({ length: CONCURRENCIA }, async (_, clienteId) => {
    for (let i = 0; i < SOLICITUDES_POR_CLIENTE; i++) {
      const t0 = performance.now();
      try {
        const ok = await fnRequest(clienteId, i);
        const dt = performance.now() - t0;
        tiempos.push(dt);
        if (ok) exitos++;
        else fallos++;
      } catch {
        const dt = performance.now() - t0;
        tiempos.push(dt);
        fallos++;
      }
      completadas++;
      // Progreso cada 25% del total
      const hito = Math.ceil(totalEsperadas / 4);
      if (completadas % hito === 0 || completadas === totalEsperadas) {
        const pct = Math.round((completadas / totalEsperadas) * 100);
        console.log(`  [Progreso] ${pct}% (${completadas}/${totalEsperadas}) — OK=${exitos} ERR=${fallos}`);
      }
    }
  });

  await Promise.all(workers);
  const duracionSeg = (performance.now() - inicio) / 1000;
  const metricas = resumirMetricas(nombre, tiempos, exitos, fallos, duracionSeg);
  console.log(`  [Fin] Completado en ${duracionSeg.toFixed(2)}s`);
  return metricas;
}

async function runTests() {
  const logs = [];
  const log = (msg) => {
    const line = `[${new Date().toISOString()}] ${msg}`;
    console.log(line);
    logs.push(line);
  };

  log('=== INICIO DE PRUEBA DE CARGA Y MONITOREO DE RENDIMIENTO ===');
  log(`Servidor objetivo: ${BASE_URL}`);
  log(`Clientes concurrentes (VUs): ${CONCURRENCIA}`);
  log(`Solicitudes por cliente y escenario: ${SOLICITUDES_POR_CLIENTE}`);
  log(`Timeout por peticion: ${TIMEOUT_PETICION_MS} ms | Timeout total: ${TIMEOUT_TOTAL_MS / 1000} s`);
  log(`Umbrales definidos: Tasa de error = 0% | Latencia P95 < 500 ms`);

  // 1. Prueba sobre GET / (Página principal)
  log('Escenario 1/3: GET /');
  const metricaHome = await ejecutarEscenario('GET / (Pagina Principal)', async () => {
    const res = await fetch(`${BASE_URL}/`, {
      signal: AbortSignal.timeout(TIMEOUT_PETICION_MS),
    });
    await res.text();
    return res.status === 200;
  });

  // 2. Prueba sobre POST /api/reservations (Escritura PostgreSQL)
  let metricaPost = null;
  if (!ALLOW_WRITES) {
    log('Escenario 2/3 OMITIDO: se requiere SINAC_ALLOW_WRITE_TESTS=1 para crear reservaciones de prueba en PostgreSQL.');
  } else {
    log('Escenario 2/3: POST /api/reservations (laboratorio autorizado)');
    metricaPost = await ejecutarEscenario('POST /api/reservations (Escritura PostgreSQL laboratorio)', async (c, i) => {
      const fecha = new Date();
      fecha.setUTCDate(fecha.getUTCDate() + 30);
      const res = await fetch(`${BASE_URL}/api/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parque_id: 'pn-volcan-tenorio',
          nombre_visitante: 'Visitante Prueba Carga',
          email_visitante: `carga-${LAB_ID}-${c}-${i}@example.test`,
          telefono_visitante: '0000-0000',
          cantidad_visitantes: 1,
          fecha_visita: fecha.toISOString().slice(0, 10),
        }),
        signal: AbortSignal.timeout(TIMEOUT_PETICION_MS),
      });
      await res.json();
      return res.status === 201;
    });
  }

  // 3. Prueba sobre GET /api/reservations (Consulta PostgreSQL)
  log('Escenario 3/3: GET /api/reservations');
  const metricaGet = await ejecutarEscenario('GET /api/reservations (Consulta PostgreSQL)', async () => {
    const res = await fetch(`${BASE_URL}/api/reservations`, {
      headers: authHeaders,
      signal: AbortSignal.timeout(TIMEOUT_PETICION_MS),
    });
    const body = await res.json();
    return res.status === 200 && body.status === 'success';
  });

  // 4. Prueba negativa: POST sin campos obligatorios (debe responder 400)
  const t0Neg = performance.now();
  const resNeg = await fetch(`${BASE_URL}/api/reservations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parque_id: 'pn-volcan-tenorio' }),
    signal: AbortSignal.timeout(TIMEOUT_PETICION_MS),
  });
  const bodyNeg = await resNeg.json();
  const dtNeg = (performance.now() - t0Neg).toFixed(2);

  const mem = process.memoryUsage();
  const cpus = os.cpus();

  const resultados = {
    fechaEjecucion: new Date().toISOString(),
    runId: RUN_ID,
    umbrales: {
      porcentajeErroresMaximo: 0,
      p95MaximoMs: 500,
    },
    scope: 'laboratorio PostgreSQL',
    labId: LAB_ID,
    baseUrl: BASE_URL,
    writeTestsAllowed: ALLOW_WRITES,
    escenarios: [metricaHome, metricaGet, ...(metricaPost ? [metricaPost] : [])],
    pruebaNegativa400: {
      status: resNeg.status,
      respuesta: bodyNeg,
      latenciaMs: Number(dtNeg),
      aprobada: resNeg.status === 400,
    },
    recursosSistema: {
      cpuModelo: cpus[0]?.model || 'CPU x64',
      nucleos: cpus.length,
      memoriaRssMB: Number((mem.rss / 1024 / 1024).toFixed(2)),
      memoriaHeapUsedMB: Number((mem.heapUsed / 1024 / 1024).toFixed(2)),
    },
  };

  for (const m of resultados.escenarios) {
    log(
      `Resultado [${m.endpoint}]: Total=${m.totalSolicitudes} | Exitosas=${m.exitosas} | Fallidas=${m.fallidas} (${m.porcentajeErrores}%) | RPS=${m.rps} req/s | Promedio=${m.promedioMs}ms | P50=${m.p50Ms}ms | P95=${m.p95Ms}ms | P99=${m.p99Ms}ms | Max=${m.maxMs}ms | Cumple Umbrales=${m.cumpleUmbralErrores && m.cumpleUmbralP95 ? 'SI' : 'NO'}`
    );
  }

  log(
    `Prueba Negativa (POST sin campos requeridos): HTTP ${resultados.pruebaNegativa400.status} (${resultados.pruebaNegativa400.latenciaMs} ms) -> ${resultados.pruebaNegativa400.aprobada ? 'COMPROBADA' : 'NO COMPROBADA'}`
  );
  log('=== PRUEBA DE CARGA COMPLETADA; RESULTADOS SEGÚN MEDICIONES REALES ===');

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(logPath, logs.join('\n') + '\n', { encoding: 'utf8', flag: 'wx' });
  fs.writeFileSync(
    path.join(EVIDENCE_DIR, `resultados_carga_${RUN_ID}.json`),
    JSON.stringify(resultados, null, 2),
    { encoding: 'utf8', flag: 'wx' }
  );
}

async function main() {
  // Timeout de seguridad: si la prueba no termina en TIMEOUT_TOTAL_MS, falla con error claro
  let timerId;
  const reloj = new Promise((_, reject) => {
    timerId = setTimeout(
      () =>
        reject(
          new Error(
            `[TIMEOUT] La prueba de carga supero el limite de ${TIMEOUT_TOTAL_MS / 1000} segundos. ` +
            `Probable fetch sin respuesta por conexion TCP colgada. ` +
            `Revisa que el servidor siga activo en ${BASE_URL}.`
          )
        ),
      TIMEOUT_TOTAL_MS
    );
    timerId.unref();
  });

  try {
    await Promise.race([runTests(), reloj]);
  } finally {
    clearTimeout(timerId);
  }
}

main().catch((err) => {
  console.error('[FALLO] Prueba de carga terminada con error:');
  console.error(err.message || err);
  process.exit(1);
});
