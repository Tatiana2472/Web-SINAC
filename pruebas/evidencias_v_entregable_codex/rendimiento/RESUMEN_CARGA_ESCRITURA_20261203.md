# Evidencia de rendimiento — carga de escritura aislada

Fecha: 03 de diciembre de 2026, 20:12:47 UTC. Identificador: `escritura_20261203_1415`.

Configuración ejecutada:

- Backend: `node server/index.js` desde el `package.json` raíz, en `127.0.0.1:3002`.
- PostgreSQL: `127.0.0.1:15432`, base nueva `sinac_lab_load_codex_20261203`.
- Concurrencia: 3 clientes.
- Solicitudes por cliente y escenario: 5.
- Escrituras habilitadas únicamente para esta base nueva y sintética.
- Umbrales: 0% de errores y P95 menor de 500 ms.

Resultados medidos:

| Escenario | Total | Exitosas | Fallidas | Errores | Promedio | P50 | P95 | P99 | RPS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| GET `/` | 15 | 15 | 0 | 0% | 12.28 ms | 6.99 ms | 49.11 ms | 49.11 ms | 184.78 |
| POST `/api/reservations` | 15 | 15 | 0 | 0% | 22.97 ms | 5.34 ms | 96.06 ms | 96.06 ms | 127.66 |
| GET `/api/reservations` | 15 | 15 | 0 | 0% | 4.86 ms | 4.14 ms | 8.89 ms | 8.89 ms | 572.58 |

La prueba negativa `POST /api/reservations` sin campos obligatorios respondió HTTP 400 en 10.54 ms.

Integridad de datos: la base nueva estaba vacía antes de iniciar la carga; después quedaron 15 registros y 15 códigos únicos. No se utilizaron ni modificaron las bases `sinac_lab_test_v_entregable`, producción, `5432` o `55432`.

Estado: APROBADA exclusivamente como prueba sintética de escritura en laboratorio aislado. No autoriza migración, carga ni escritura en producción.

Archivos generados por el script:

- `resultados_carga_escritura_20261203_1415.json`
- `resultados_carga_escritura_20261203_1415.log`
