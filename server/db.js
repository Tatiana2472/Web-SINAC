import pg from 'pg';

const { Pool } = pg;

// Obtener la configuracion de PostgreSQL
function obtenerConfiguracion() {
  const databaseUrl = process.env.DATABASE_URL;

  // Conexion PostgreSQL de Laravel Cloud o cualquier entorno remoto
  if (databaseUrl) {
    const url = new URL(databaseUrl);

    if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
      throw new Error('Protocolo PostgreSQL no valido');
    }

    const hostname = url.hostname;
    const database = decodeURIComponent(url.pathname.slice(1));

    if (!hostname || !url.username || !url.password || !database) {
      throw new Error('DATABASE_URL incompleta: se requieren usuario y contraseña');
    }

    return {
      host: hostname,
      port: Number(url.port || 5432),
      database,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),

      // TLS obligatorio con verificacion del certificado y SNI del hostname real
      ssl: {
        rejectUnauthorized: true,
        servername: hostname,
      },
    };
  }

  // Conexion PostgreSQL local
  const localSsl = String(process.env.PGSSLMODE || '').toLowerCase() === 'require';

  const required = ['DB_HOST', 'DB_DATABASE', 'DB_USERNAME', 'DB_PASSWORD'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Faltan variables PostgreSQL: ${missing.join(', ')}`);

  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_DATABASE,
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    ...(localSsl ? {
      ssl: {
        rejectUnauthorized: true,
        servername: process.env.DB_HOST || '127.0.0.1',
      },
    } : {}),
  };
}

// Crear el pool de conexiones
export const pool = new Pool({
  ...obtenerConfiguracion(),
  max: 5,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
});

// Una desconexión de un cliente inactivo no debe cerrar el proceso HTTP.
// /health podrá informar 503 y volver a 200 cuando PostgreSQL se recupere.
pool.on('error', (error) => {
  console.error('[DB] Conexión inactiva interrumpida:', error.code || 'CONNECTION_ERROR');
});

// Verificar conexion con la base de datos
export async function verificarConexion() {
  try {
    const resultado = await pool.query(
      'SELECT current_database() AS database_name'
    );

    console.log(
      '[DB] Conexion PostgreSQL verificada:',
      resultado.rows[0].database_name
    );
  } catch (error) {
    // Diagnostico sin mostrar contrasenas ni DATABASE_URL
    console.error('[DB] Diagnostico de conexion:', {
      codigo: error.code || 'No disponible',
      nombreHost: error.host || 'No disponible',
    });

    throw error;
  }
}
