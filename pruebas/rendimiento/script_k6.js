import http from 'k6/http';
import { check, sleep } from 'k6';

const LAB_AUTHORIZED = __ENV.SINAC_LOAD_TEST_AUTHORIZED === '1';
const LAB_ID = __ENV.SINAC_TEST_LAB_ID || '';
const ALLOW_WRITES = __ENV.SINAC_ALLOW_WRITE_TESTS === '1';
const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
const ADMIN_TOKEN = __ENV.ADMIN_TOKEN || '';
const authHeaders = { Authorization: `Bearer ${ADMIN_TOKEN}` };

function boundedInt(name, fallback, max) {
  const raw = __ENV[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new Error(`${name} debe estar entre 1 y ${max}`);
  }
  return value;
}

if (!LAB_AUTHORIZED) throw new Error('Prueba k6 bloqueada: configure SINAC_LOAD_TEST_AUTHORIZED=1');
if (!/^sinac_lab_[a-z0-9_]+$/i.test(LAB_ID)) {
  throw new Error('Prueba k6 bloqueada: configure SINAC_TEST_LAB_ID con el patrón sinac_lab_<nombre>');
}
if (/produccion|production|staging|prd/i.test(LAB_ID)) {
  throw new Error('Prueba k6 bloqueada: el identificador indica producción o staging');
}

const concurrency = boundedInt('LOAD_CONCURRENT_VUS', 5, 20);
const rampSeconds = boundedInt('LOAD_RAMP_SECONDS', 10, 120);
const holdSeconds = boundedInt('LOAD_HOLD_SECONDS', 20, 300);

try {
  const url = new URL(BASE_URL);
  const allowed = ['127.0.0.1', 'localhost'].includes(url.hostname.toLowerCase()) || url.hostname.toLowerCase().startsWith('sinac-lab-');
  if (!allowed || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('BASE_URL no corresponde a un laboratorio permitido');
  }
} catch (error) {
  throw new Error(`Configuración k6 bloqueada: ${error.message}`);
}

if (!ADMIN_TOKEN) throw new Error('Prueba k6 bloqueada: ADMIN_TOKEN no está definido');

export const options = {
  scenarios: {
    carga_sinac: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: `${rampSeconds}s`, target: concurrency },
        { duration: `${holdSeconds}s`, target: concurrency },
        { duration: '5s', target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ['rate==0.00'],       // 0 % de errores permitido
    http_req_duration: ['p(95)<500'],      // P95 menor a 500 ms
  },
};

export default function () {
  // 1. Prueba sobre página principal (GET /)
  const resHome = http.get(`${BASE_URL}/`);
  check(resHome, {
    'GET / responde 200': (r) => r.status === 200,
    'GET / tiempo < 500ms': (r) => r.timings.duration < 500,
  });

  // 2. Prueba de consulta de reservaciones (GET /api/reservations) — requiere token
  if (!ADMIN_TOKEN) {
    console.warn('[k6] ADMIN_TOKEN no definido: GET /api/reservations se omite para evitar falsos negativos.');
  } else {
    const resGetApi = http.get(`${BASE_URL}/api/reservations`, { headers: authHeaders });
    check(resGetApi, {
      'GET /api/reservations responde 200': (r) => r.status === 200,
      'GET /api/reservations devuelve status success': (r) => r.json('status') === 'success',
    });
  }

  // 3. Prueba de creación de reservación (POST /api/reservations)
  if (ALLOW_WRITES) {
    const fecha = new Date();
    fecha.setUTCDate(fecha.getUTCDate() + 30);
    const payload = JSON.stringify({
      parque_id: 'pn-volcan-tenorio',
      nombre_visitante: 'Visitante Prueba Carga',
      email_visitante: `carga-${LAB_ID}-vu${__VU}-${__ITER}@example.test`,
      telefono_visitante: '0000-0000',
      cantidad_visitantes: 1,
      fecha_visita: fecha.toISOString().slice(0, 10),
    });

    const resPostApi = http.post(`${BASE_URL}/api/reservations`, payload, {
      headers: { 'Content-Type': 'application/json' },
    });
    check(resPostApi, {
      'POST /api/reservations responde 201': (r) => r.status === 201,
    });
  } else {
    console.warn('[k6] Escritura POST omitida: SINAC_ALLOW_WRITE_TESTS no está habilitado.');
  }

  sleep(0.2);
}

