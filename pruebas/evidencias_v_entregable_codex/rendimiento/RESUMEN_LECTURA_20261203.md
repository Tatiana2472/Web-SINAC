# Evidencia de rendimiento — carga de lectura

Fecha: 03 de diciembre de 2026, 20:09:58 UTC. Identificador: `lectura_20261203_1355`.

Configuración ejecutada:

- Backend: `node server/index.js` desde el `package.json` raíz.
- URL: `http://127.0.0.1:3001`.
- PostgreSQL: `127.0.0.1:15432`, base `sinac_lab_test_v_entregable`.
- Concurrencia: 3 clientes.
- Solicitudes por cliente y escenario: 5.
- Escrituras: deshabilitadas (`SINAC_ALLOW_WRITE_TESTS=0`).
- Umbrales: 0% de errores y P95 menor de 500 ms.

Resultados medidos:

| Escenario | Total | Exitosas | Fallidas | Errores | Promedio | P50 | P95 | P99 | RPS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| GET `/` | 15 | 15 | 0 | 0% | 14.21 ms | 6.44 ms | 72.32 ms | 72.32 ms | 149.73 |
| GET `/api/reservations` | 15 | 15 | 0 | 0% | 25.22 ms | 6.34 ms | 161.39 ms | 161.39 ms | 67.94 |

La prueba negativa `POST /api/reservations` sin campos obligatorios respondió HTTP 400 en 33.72 ms.

Integridad de datos: conteo antes `6`, conteo después `6`; códigos únicos antes/después `6`. No se crearon reservaciones.

Estado: APROBADA para carga exclusivamente de lectura en laboratorio. La prueba de escritura continúa pendiente porque requiere una base aislada nueva y autorización específica.

Archivos generados por el script:

- `resultados_carga_lectura_20261203_1355.json`
- `resultados_carga_lectura_20261203_1355.log`
