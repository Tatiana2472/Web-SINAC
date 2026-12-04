import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.join(__dirname, '..');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function comprobarPuertoLibre(host, port) {
  await new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.once('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        reject(new Error(`El puerto de pruebas ${port} ya está ocupado por otro proceso.`));
      } else {
        reject(error);
      }
    });
    servidor.once('listening', () => {
      servidor.close(() => resolve());
    });
    servidor.listen(port, host);
  });
}

async function esperarServidor(url, { timeoutMs = 15000, intervaloMs = 300 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let ultimoError = 'Sin respuesta';

  while (Date.now() < deadline) {
    try {
      const respuesta = await fetch(url, {
        signal: AbortSignal.timeout(1000),
      });

      if (respuesta.status === 200) {
        const cuerpo = await respuesta.json();

        if (cuerpo?.status === 'ok' && cuerpo?.database === 'ok') {
          return;
        }

        ultimoError = 'El endpoint todavía no confirma PostgreSQL disponible';
      } else {
        ultimoError = `HTTP ${respuesta.status}`;
      }
    } catch (error) {
      ultimoError = error.message;
    }

    await wait(intervaloMs);
  }

  throw new Error(
    `El servidor no estuvo listo en ${timeoutMs} ms. ` +
    `Último resultado: ${ultimoError}`
  );
}

function iniciarServidor() {
  const entorno = { ...process.env };
  delete entorno.DATABASE_URL;

  entorno.PORT = String(process.env.TEST_SERVER_PORT);
  entorno.DB_HOST = process.env.DB_HOST;
  entorno.DB_PORT = process.env.DB_PORT;
  entorno.DB_DATABASE = process.env.DB_DATABASE;
  entorno.DB_USERNAME = process.env.DB_USERNAME;
  entorno.DB_PASSWORD = process.env.DB_PASSWORD;

  const servidor = spawn(process.execPath, ['server/index.js'], {
    cwd: rootDir,
    env: entorno,
    stdio: 'pipe',
  });

  const errores = [];
  servidor.stderr.on('data', (chunk) => {
    const mensaje = chunk.toString().trim();
    if (mensaje) errores.push(mensaje);
  });
  servidor.on('error', (error) => {
    errores.push(`Error al iniciar proceso: ${error.message}`);
  });
  servidor.getErrores = () => errores;
  return servidor;
}

async function detenerServidor(servidor) {
  if (!servidor || servidor.exitCode !== null || servidor.killed) return;

  servidor.kill('SIGTERM');
  await Promise.race([
    new Promise((resolve) => servidor.once('exit', resolve)),
    wait(3000),
  ]);

  if (servidor.exitCode === null) {
    servidor.kill('SIGKILL');
  }
}

function validarRespuesta(nombre, response, statusEsperado) {
  if (response.status !== statusEsperado) {
    throw new Error(
      `${nombre}: se esperaba HTTP ${statusEsperado}, se recibió HTTP ${response.status}`
    );
  }
}

async function leerJson(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function validarConfiguracionLaboratorio() {
  if (process.env.SINAC_TEST_LAB_AUTHORIZED !== '1') {
    throw new Error(
      'Pruebas bloqueadas: configure SINAC_TEST_LAB_AUTHORIZED=1 para autorizar explícitamente el laboratorio.'
    );
  }

  const requeridas = ['DB_HOST', 'DB_PORT', 'DB_DATABASE', 'DB_USERNAME', 'DB_PASSWORD', 'ADMIN_TOKEN', 'TEST_SERVER_PORT'];
  const faltantes = requeridas.filter((nombre) => !process.env[nombre]);
  if (faltantes.length > 0) {
    throw new Error(`Configuración incompleta. Faltan variables: ${faltantes.join(', ')}`);
  }

  if (process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL está bloqueado para estas pruebas: use exclusivamente configuración DB_* local de laboratorio.');
  }

  const host = process.env.DB_HOST.toLowerCase();
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('Host no autorizado: las pruebas solo pueden usar PostgreSQL local en 127.0.0.1 o localhost.');
  }

  const baseAuditoriaAutorizada = process.env.DB_DATABASE === 'web_sinac_audit_lab_20261203';
  if (!/^sinac_lab_test_[a-z0-9_]+$/.test(process.env.DB_DATABASE) && !baseAuditoriaAutorizada) {
    throw new Error('Base no autorizada: use sinac_lab_test_* o la base auditada web_sinac_audit_lab_20261203.');
  }

  if (/produccion|production|staging|sinac_main|sinac_prd/i.test(process.env.DB_DATABASE)) {
    throw new Error('Base bloqueada: el nombre indica un entorno de producción o staging.');
  }

  const puerto = Number(process.env.TEST_SERVER_PORT);
  if (!Number.isInteger(puerto) || puerto < 1024 || puerto > 65535) {
    throw new Error('TEST_SERVER_PORT debe ser un puerto válido entre 1024 y 65535.');
  }

  const puertoDb = Number(process.env.DB_PORT);
  if (!Number.isInteger(puertoDb) || puertoDb < 1 || puertoDb > 65535) {
    throw new Error('DB_PORT debe ser un puerto PostgreSQL válido.');
  }

  return puerto;
}

function generarFechaFutura() {
  const configurada = process.env.TEST_RESERVATION_DATE;
  if (configurada) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(configurada)) {
      throw new Error('TEST_RESERVATION_DATE debe tener formato YYYY-MM-DD.');
    }

    const fecha = new Date(`${configurada}T00:00:00Z`);
    const hoy = new Date();
    hoy.setUTCHours(0, 0, 0, 0);
    if (Number.isNaN(fecha.getTime()) || fecha <= hoy) {
      throw new Error('TEST_RESERVATION_DATE debe ser una fecha futura válida.');
    }
    return configurada;
  }

  const fecha = new Date();
  fecha.setUTCDate(fecha.getUTCDate() + 30);
  return fecha.toISOString().slice(0, 10);
}

async function main() {
  let puertoServidor;
  let servidor;

  try {
    puertoServidor = validarConfiguracionLaboratorio();
    await comprobarPuertoLibre('127.0.0.1', puertoServidor);

    const fechaBase = generarFechaFutura();
    const sufijo = randomUUID().slice(0, 8);
    const urlBase = `http://127.0.0.1:${puertoServidor}`;
    const authHeaders = { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` };
    const logs = [];

    const registrar = (mensaje) => {
      const linea = `[${new Date().toISOString()}] ${mensaje}`;
      console.log(linea);
      logs.push(linea);
    };

    registrar('=== PRUEBA DE INTEGRACIÓN POSTGRESQL — LABORATORIO LOCAL ===');
    registrar(`Base autorizada: ${process.env.DB_DATABASE}`);
    registrar(`Host autorizado: ${process.env.DB_HOST}:${process.env.DB_PORT}`);
    registrar(`Puerto HTTP de prueba libre: ${puertoServidor}`);
    registrar('Nota: el reinicio siguiente es solo un reinicio local del proceso; no representa un redeploy de Laravel Cloud.');

    servidor = iniciarServidor();
    await esperarServidor(`${urlBase}/health`, { timeoutMs: 15000 });
    registrar('Servidor local disponible.');

    const health = await fetch(`${urlBase}/health`);
    validarRespuesta('GET /health', health, 200);
    const cuerpoHealth = await leerJson(health);
    if (cuerpoHealth?.status !== 'ok' || cuerpoHealth?.database !== 'ok') {
      throw new Error('GET /health no confirmó estado ok de la base de laboratorio.');
    }
    registrar('0. Health check: HTTP 200 y conexión PostgreSQL comprobados sin exponer configuración.');

    const sinToken = await fetch(`${urlBase}/api/reservations`);
    validarRespuesta('GET /api/reservations sin token', sinToken, 401);
    const cuerpoSinToken = await leerJson(sinToken);
    registrar('1. Autenticación sin token: HTTP 401 comprobado.');

    const camposFaltantes = await fetch(`${urlBase}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parque_id: 'pn-volcan-tenorio' }),
    });
    validarRespuesta('POST /api/reservations con campos faltantes', camposFaltantes, 400);
    await leerJson(camposFaltantes);
    registrar('2. Validación de campos obligatorios: HTTP 400 comprobado.');

    const cantidadInvalida = await fetch(`${urlBase}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parque_id: 'pn-volcan-tenorio',
        nombre_visitante: 'Visitante Prueba Cantidad',
        email_visitante: 'cantidad@example.test',
        telefono_visitante: '0000-0000',
        cantidad_visitantes: 0,
        fecha_visita: fechaBase,
      }),
    });
    validarRespuesta('POST /api/reservations con cantidad inválida', cantidadInvalida, 400);
    await leerJson(cantidadInvalida);
    registrar('3. Validación de cantidad positiva: HTTP 400 comprobado.');

    const casosInvalidos = [
      {
        nombre: 'correo invalido',
        body: { nombre_visitante: 'Visitante Prueba Correo', email_visitante: 'correo-invalido', fecha_visita: fechaBase },
      },
      {
        nombre: 'fecha invalida',
        body: { nombre_visitante: 'Visitante Prueba Fecha', email_visitante: 'fecha@example.test', fecha_visita: '2026-99-99' },
      },
      {
        nombre: 'telefono invalido',
        body: { nombre_visitante: 'Visitante Prueba Telefono', email_visitante: 'telefono@example.test', telefono_visitante: 'telefono-no-valido', fecha_visita: fechaBase },
      },
    ];

    for (const [indiceCaso, caso] of casosInvalidos.entries()) {
      const respuesta = await fetch(`${urlBase}/api/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(caso.body),
      });
      validarRespuesta(`POST /api/reservations con ${caso.nombre}`, respuesta, 400);
      await leerJson(respuesta);
      registrar(`3.${indiceCaso + 1} Validacion de ${caso.nombre}: HTTP 400 comprobado.`);
    }

    const muestras = [
      { parque_id: 'pn-volcan-tenorio', nombre_visitante: 'Visitante Prueba Uno', email_visitante: `visitante01-${sufijo}@example.test`, telefono_visitante: '0000-0001', cantidad_visitantes: 2 },
      { parque_id: 'pn-cano-negro', nombre_visitante: 'Visitante Prueba Dos', email_visitante: `visitante02-${sufijo}@example.test`, telefono_visitante: '0000-0002', cantidad_visitantes: 3 },
      { parque_id: 'pn-volcan-tenorio', nombre_visitante: 'Visitante Prueba Tres', email_visitante: `visitante03-${sufijo}@example.test`, telefono_visitante: '0000-0003', cantidad_visitantes: 4 },
    ];

    const codigosCreados = [];
    for (let indice = 0; indice < muestras.length; indice += 1) {
      const offset = indice + 1;
      const fecha = new Date(`${fechaBase}T00:00:00Z`);
      fecha.setUTCDate(fecha.getUTCDate() + offset);

      const respuesta = await fetch(`${urlBase}/api/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...muestras[indice], fecha_visita: fecha.toISOString().slice(0, 10) }),
      });

      validarRespuesta(`Creación de reserva ${indice + 1}`, respuesta, 201);
      const cuerpo = await leerJson(respuesta);
      const codigo = cuerpo?.data?.codigo_reserva;

      if (!codigo || typeof codigo !== 'string') {
        throw new Error(`La creación ${indice + 1} no devolvió un código de reserva válido.`);
      }

      codigosCreados.push(codigo);
      registrar(`4.${indice + 1} Reserva ficticia creada: HTTP 201, código único recibido.`);
    }

    const antes = await fetch(`${urlBase}/api/reservations`, { headers: authHeaders });
    validarRespuesta('GET /api/reservations antes del reinicio local', antes, 200);
    const cuerpoAntes = await leerJson(antes);

    const presentesAntes = codigosCreados.filter((codigo) =>
      Array.isArray(cuerpoAntes?.data) && cuerpoAntes.data.some((reserva) => reserva.codigo_reserva === codigo)
    );

    if (presentesAntes.length !== codigosCreados.length) {
      throw new Error('No todas las reservas nuevas aparecen antes del reinicio local.');
    }
    registrar(`5. Persistencia previa al reinicio local: ${presentesAntes.length}/${codigosCreados.length} códigos comprobados.`);

    registrar('6. Ejecutando reinicio local del servidor; esto no es un redeploy de Laravel Cloud.');
    await detenerServidor(servidor);
    servidor = iniciarServidor();

    await esperarServidor(`${urlBase}/health`, { timeoutMs: 15000 });

    const despues = await fetch(`${urlBase}/api/reservations`, { headers: authHeaders });
    validarRespuesta('GET /api/reservations después del reinicio local', despues, 200);
    const cuerpoDespues = await leerJson(despues);

    const presentesDespues = codigosCreados.filter((codigo) =>
      Array.isArray(cuerpoDespues?.data) && cuerpoDespues.data.some((reserva) => reserva.codigo_reserva === codigo)
    );

    if (presentesDespues.length !== codigosCreados.length) {
      throw new Error('No todas las reservas nuevas aparecen después del reinicio local.');
    }

    registrar(`7. Persistencia posterior al reinicio local: ${presentesDespues.length}/${codigosCreados.length} códigos comprobados.`);
    registrar('8. Prueba de carga no ejecutada: queda pendiente de revisión de destino y configuración.');
    registrar('=== PRUEBAS HTTP DE INTEGRACIÓN COMPLETADAS ===');

    fs.writeFileSync(path.join(__dirname, 'evidencia_api_persistencia.log'), logs.join('\n') + '\n', 'utf8');
    fs.writeFileSync(
      path.join(__dirname, 'evidencia_api_persistencia.json'),
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          scope: 'Pruebas HTTP sobre reinicio local de PostgreSQL; no implica redeploy real',
          database: process.env.DB_DATABASE,
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT),
          autenticacionSinToken: { statusEsperado: 401, statusComprobado: sinToken.status },
          health: { statusEsperado: 200, statusComprobado: health.status, database: cuerpoHealth.database },
          validacionCampos: { statusEsperado: 400, statusComprobado: camposFaltantes.status },
          validacionCantidad: { statusEsperado: 400, statusComprobado: cantidadInvalida.status },
          reservasCreadas: codigosCreados.map((codigo) => ({ codigo_reserva: codigo })),
          persistenciaAntes: presentesAntes.length,
          persistenciaDespues: presentesDespues.length,
          cargaEjecutada: false,
        },
        null,
        2
      ),
      'utf8'
    );
  } catch (error) {
    throw error;
  } finally {
    if (servidor) {
      await detenerServidor(servidor);
    }
  }
}

main().catch((error) => {
  console.error('[FALLO] La prueba terminó con error:');
  console.error(error.message || error);
  process.exit(1);
});

