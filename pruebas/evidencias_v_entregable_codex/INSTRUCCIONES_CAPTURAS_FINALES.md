# Instrucciones de capturas finales

No mostrar tokens, contraseñas, archivos `.env`, rutas de DPAPI ni datos reales.

## CAP-09 — API local y PostgreSQL

Abrir el log `pruebas/evidencias_v_entregable_codex/rendimiento/resultados_carga_lectura_20261203_1355.log` y capturar las líneas que muestran URL `127.0.0.1:3001`, PostgreSQL de laboratorio, 3 clientes, 5 solicitudes y umbrales.

## CAP-10 — Métricas de lectura

Abrir `resultados_carga_lectura_20261203_1355.json` y mostrar los dos escenarios con total 15, exitosas 15, errores 0%, P95 de 72.32 ms y 161.39 ms.

## CAP-11 — Integridad sin escrituras

Mostrar la salida de consulta del laboratorio o el resumen `RESUMEN_LECTURA_20261203.md` donde aparecen conteos 6 antes y 6 después. Ocultar cualquier credencial de la terminal.

## CAP-12 — Validación negativa

Mostrar en el JSON el bloque `pruebaNegativa400` con HTTP 400 y `aprobada: true`.

## CAP-13 — Migración y rollback EV05

Abrir `pruebas/evidencias_v_entregable_codex/EV05_resultado_rollback.json` y mostrar código de salida 1, registros 2 antes/después, códigos únicos 2 antes/después y `cambiosParcialesAplicados: false`.

## CAP-14 — Respaldo y restauración

Abrir los JSON de respaldo y restauración indicados en el informe principal. Mostrar únicamente código 0, hashes, conteos y duplicados; no mostrar secretos.

## CAP-15 — Carga de escritura aislada

Abrir `rendimiento/resultados_carga_escritura_20261203_1415.json` y mostrar `baseUrl` en `127.0.0.1:3002`, `writeTestsAllowed: true`, 15/15 POST, errores 0% y P95 96.06 ms. Complementar con `RESUMEN_CARGA_ESCRITURA_20261203.md`, que muestra el conteo 0 antes y 15 después en la base aislada.
