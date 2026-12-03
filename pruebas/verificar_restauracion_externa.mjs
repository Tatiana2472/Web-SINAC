import { pool } from '../server/db.js';

try {
    const resultado = await pool.query(
        'SELECT COUNT(*)::int AS total, COUNT(DISTINCT codigo_reserva)::int AS unicas FROM reservaciones'
    );

    console.log('Base restaurada:', process.env.DB_DATABASE);
    console.log('Reservaciones recuperadas:', resultado.rows[0].total);
    console.log('Codigos unicos:', resultado.rows[0].unicas);
} finally {
    await pool.end();
}
