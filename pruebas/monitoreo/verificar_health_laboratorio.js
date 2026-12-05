import process from 'node:process';

if (process.env.SINAC_HEALTH_LAB_AUTHORIZED !== '1') {
  throw new Error('Prueba bloqueada: configure SINAC_HEALTH_LAB_AUTHORIZED=1 para autorizar el laboratorio.');
}

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
const url = new URL(`${baseUrl}/health`);
if (!['127.0.0.1', 'localhost'].includes(url.hostname.toLowerCase())) {
  throw new Error('La prueba solo admite un backend local de laboratorio.');
}

let result;
try {
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  let body = null;
  try { body = await response.json(); } catch { /* respuesta no JSON */ }
  result = {
    timestamp: new Date().toISOString(),
    scope: 'laboratorio local',
    url: `${url.origin}/health`,
    httpStatus: response.status,
    status: body?.status || null,
    database: body?.database || null,
    approved: response.status === 200 && body?.status === 'ok' && body?.database === 'ok',
  };
} catch (error) {
  result = {
    timestamp: new Date().toISOString(),
    scope: 'laboratorio local',
    url: `${url.origin}/health`,
    httpStatus: null,
    status: 'unreachable',
    database: null,
    approved: false,
    failure: error.code || 'CONNECTION_FAILED',
  };
}
console.log(JSON.stringify(result, null, 2));
if (!result.approved) process.exitCode = 1;
