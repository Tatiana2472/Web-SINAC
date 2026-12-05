# Evidencias V Entregable — Web-SINAC

Fecha de ejecución: 03 de diciembre de 2026. Alcance: laboratorio local PostgreSQL 18.6 en `127.0.0.1:15432`. No se modificó PostgreSQL `5432`, Laravel Cloud ni la instancia `55432`.

## Resumen

| Punto | Resultado | Evidencia principal |
|---|---|---|
| 5. Funcionalidad | APROBADO en laboratorio | `pruebas/evidencia_api_persistencia.json` |
| 6. Seguridad | APROBADO para controles ejercitados | 401, validaciones 400, consultas parametrizadas y secretos no impresos |
| 7. Continuidad y recuperación | APROBADO técnicamente en laboratorio | `ultimo_respaldo_pg.json`, `resultado_restauracion_pg.json`, tarea con código 0 |
| 9. Migración PostgreSQL | APROBADO en simulación aislada | `pruebas/migracion/evidencias/ultimo_resultado_migracion.json` |

Estos resultados no autorizan ni prueban una migración o un redeploy de producción.

## 5. Funcionalidad

Procedimiento ejecutado: `node pruebas/ejecutar_todas_las_pruebas.js`, con `SINAC_TEST_LAB_AUTHORIZED=1`, servidor HTTP temporal en `3311` y conexión explícita a `sinac_lab_test_v_entregable`.

Resultado real:

- `GET /api/reservations` sin token: HTTP 401.
- POST con campos faltantes: HTTP 400.
- POST con cantidad cero: HTTP 400.
- Tres reservas sintéticas: HTTP 201.
- Persistencia antes del reinicio: 3/3.
- Persistencia después del reinicio local: 3/3.

El reinicio fue del proceso local y no representa un redeploy de Laravel Cloud.

## 6. Seguridad

Se comprobó autenticación administrativa sin token, validación de entradas, uso de PostgreSQL local autorizado y ausencia de `DATABASE_URL` en las pruebas. Los scripts de respaldo y restauración rechazaron configuraciones fuera del laboratorio. Las credenciales se obtuvieron mediante DPAPI únicamente en memoria; no se incluyeron valores de secretos en logs ni evidencias.

Corrección aplicada: el fixture de integración usaba dígitos en el nombre (`Visitante Prueba 01`), pero la regla vigente de la API acepta nombres con letras, espacios y puntuación. Se sustituyó por `Uno`, `Dos` y `Tres`; no se relajó la validación de producción.

## 7. Continuidad y recuperación

La instancia existente fue iniciada con `-D C:\Users\tatia\sinac_postgresql_laboratorio -h 127.0.0.1 -p 15432`, sin `initdb` y sin editar configuración.

Respaldo manual `--auto`: código 0, PostgreSQL 18.6, 6 registros, catálogo de 6 objetos, AES-256-GCM y SHA-256 verificados. Archivo generado: `pg_sinac_2026-12-03T19-28-20-519Z.dump.enc`.

Restauración aislada: base nueva `sinac_lab_restore_codex_20261203`, `pg_restore` código 0, 6 registros restaurados, 6 códigos únicos, 0 duplicados y 0 faltantes. RTO técnico medido: 1.5642 s. Esto no mide RPO/RTO operativo ni el servicio completo.

La tarea `SINAC_Respaldo_Automatico_PostgreSQL_Laboratorio` se ejecutó de forma controlada y terminó con código 0, `NumberOfMissedRuns=0` y manifiesto automático válido. El código histórico `3221225786` no se reprodujo.

## Almacenamiento externo independiente — EV07

La evidencia detallada está en `pruebas/evidencias_v_entregable_codex/EV07_almacenamiento_externo.json`. Se comprobó que el respaldo cifrado y su manifiesto existen, que el SHA-256 declarado y calculado coincide (`5558d44dd6df95f42fbfb4d236b483f1b98c6f5b5341c98dd0a2fc16da1f9ed9`) y que el archivo mide 3,698 bytes.

La carpeta local `C:\Users\tatia\Downloads\Respaldos_Externos_WebSINAC\PostgreSQL` no contenía una copia anterior; solo tenía `prueba_sincronizacion.txt`. Se preparó una copia nueva, sin sobrescritura, en `Preparado_2026-12-03_Respaldo_PG` con el `.dump.enc` y su `.sha256`. El hash de la copia coincide con el origen y con el manifiesto.

Estado final: **PENDIENTE**. No hay acceso remoto autorizado para confirmar la subida a Google Drive ni para descargar nuevamente los archivos desde el servicio y comparar sus hashes. La copia está preparada para sincronización; no se descifraron datos ni se imprimieron secretos.

## Preparación de migración productiva — EV09

La propuesta y el checklist están en `PLAN_MIGRACION_PRODUCCION_LARAVEL_CLOUD.md` y `CHECKLIST_PREPARACION_MIGRACION_PRODUCCION.md`; el resumen de estado está en `EV09_preparacion_migracion_produccion.json`.

Estado: **PREPARADA PARA SOLICITAR REVISIÓN Y AUTORIZACIÓN; NO LISTA PARA EJECUCIÓN**. No se modificó Laravel Cloud, no se hizo redeploy, no se cambiaron credenciales y no se ejecutó migración productiva.

Bloqueos principales: confirmar la base PostgreSQL y el dominio de producción, obtener y verificar el respaldo SQLite productivo, decidir si se migran todas las entidades de `database/schema.sql` o únicamente `reservaciones`, definir la pausa de escrituras y la preservación de registros posteriores al corte, y aprobar formalmente la ventana y el plan de reversión.

## Correcciones locales de esquema y procedencia

La auditoría de diferencias quedó documentada en `CORRECCIONES_ESQUEMA_POSTGRESQL.md` y `VALIDACION_PROCEDENCIA_SQLITE.md`. Se alinearon los límites de `cantidad_visitantes` (1–100), monto no negativo, campos obligatorios/no vacíos, unicidad de `codigo_reserva` y tipos efectivos del backend. No se agregó FK a `parques_nacionales`.

En la base nueva `sinac_lab_test_schema_codex_20261203` se rechazó una cantidad sintética de 101, el DRY_RUN terminó con código 0, la migración 2/2 terminó con código 0 y el conflicto terminó con código 1 sin cambios parciales. Las evidencias son `EV10_procedencia_sqlite_sintetica.json`, `EV11_resultados_esquema_migracion.json` y `EV12_backend_esquema_corregido.json`.

El verificador de procedencia exige ruta aprobada, SHA-256, fecha, responsable, integridad SQLite y manifiesto no sobrescribible. Solo se probó con SQLite sintética; la procedencia productiva sigue pendiente.

## Auditoría de producción y Laravel Cloud (EV13)

La comprobación de solo lectura del 03 de diciembre de 2026 no pudo acceder a una sesión autorizada de Laravel Cloud, al runtime productivo, a la SQLite realmente usada por producción ni al PostgreSQL destino. Por ello la aplicación, el entorno `production`, el release publicado, el uso actual de SQLite, el esquema `sinac_produccion`, sus conteos y sus posibles conflictos permanecen `BLOQUEADOS` o `NO_VERIFICADOS`. El único servicio comprobado fue el laboratorio local `127.0.0.1:15432`, que no constituye evidencia productiva. Véanse `AUDITORIA_LARAVEL_CLOUD_PRODUCCION.md` y `EV13_estado_produccion.json`.

## Verificación del respaldo SQLite cifrado (EV14)

El 03 de diciembre de 2026 se verificó sin descifrar el archivo `sinac-respaldo-2026-12-03.sqlite.gz.enc`. El SHA-256 calculado coincide exactamente con `BC5BC85E11E4CEC2019421B5E63A2E52A26100D9768E9170CB6040AC0A11F4D6`. La restauración no se ejecutó porque requiere la contraseña y el formato declarado es AES-256-CBC/PBKDF2/gzip. Se preparó `pruebas/respaldo_restauracion/restaurar_verificar_openssl_interactivo.ps1`, que solicita la contraseña directamente a OpenSSL, usa un directorio temporal único y verifica gzip, `sqlite_master`, `PRAGMA integrity_check` y conteos sin mostrar filas. El restaurador anterior usa GCM/scrypt y no se aplicó a este archivo. La evidencia está en `EV14_verificacion_respaldo_sqlite_produccion.json`.

Además, el DDL de arranque de `server/index.js` se alineó con el esquema corregido: identidad `BIGINT` y restricciones de campos no vacíos, cantidad, monto y estado. La comprobación de esta alineación fue sintáctica; la prueba funcional con este cambio queda pendiente si no están disponibles credenciales de laboratorio.

## 9. Migración a PostgreSQL

Se creó una SQLite temporal sintética fuera del repositorio y una base nueva `sinac_lab_migration_codex_20261203`.

- DRY_RUN: código 0, integridad SQLite `ok`, 2 registros, 2 códigos únicos y ninguna escritura.
- Ejecución explícitamente autorizada: destino 0 → 2, 2 filas procesadas, transacción confirmada.
- Conflicto sintético: rechazado con código 1; el conteo final permaneció 2 y los códigos únicos permanecieron 2.

La ejecución hacia Laravel Cloud no se realizó. El manifiesto anterior que apuntaba a una SQLite del repositorio no se usó como evidencia de esta corrida; la evidencia válida es la del origen temporal indicada arriba.

## Evidencia independiente EV05

La prueba controlada de conflicto y rollback está registrada en `pruebas/evidencias_v_entregable_codex/EV05_resultado_rollback.json`. Se ejecutó en `sinac_lab_migration_codex_20261203` sobre `127.0.0.1:15432`: código de salida 1, error de conflicto esperado, 2 registros antes y después, 2 códigos únicos antes y después, y ningún cambio parcial aplicado.

La revisión del script confirma `BEGIN` en la línea 205, detección del conflicto en la 219, `COMMIT` en la 256 y `ROLLBACK` en la 262 de `pruebas/migracion/sqlite_a_postgresql.js`.

## DRY RUN final y ensayo reproducible — EV15

La SQLite restaurada `backup.sqlite` fue procesada en PostgreSQL temporal nuevo `127.0.0.1:15433`, base `sinac_lab_test_dryrun_final_20261203`, fuera de Laravel Cloud y sin relación con `sinac_produccion`. El DRY RUN terminó con código 0, integridad `ok`, 0 registros de origen y 0 escrituras. El ensayo con `--execute`, `--confirm-source`, `--confirm-target` y autorización de laboratorio terminó con código 0, creó/verificó el esquema y procesó 0 filas, con destino 0 → 0.

La verificación posterior confirmó `reservaciones` con `BIGINT`, `TIMESTAMPTZ`, restricciones de cantidad/monto/campos obligatorios, unicidad y 0 duplicados. Las pruebas HTTP contra la misma base obtuvieron 401 sin token, 400 en validaciones, 3 reservaciones sintéticas y persistencia 3/3 tras reinicio local. Un segundo ensayo de conflicto sintético terminó con código 1 y conservó 2 registros, 2 códigos únicos y ningún cambio parcial. La evidencia completa está en `EV15_dry_run_final_laboratorio.json`. El resultado es válido únicamente para laboratorio; no autoriza producción.

## Rendimiento — carga de lectura

La prueba se ejecutó el 03 de diciembre de 2026 contra `http://127.0.0.1:3001`, conectado a `sinac_lab_test_v_entregable` en `127.0.0.1:15432`, con 3 clientes y 5 solicitudes por escenario. La evidencia completa está en `pruebas/evidencias_v_entregable_codex/rendimiento/`.

- `GET /`: 15/15 exitosas, 0% de errores, promedio 14.21 ms, P95 72.32 ms, P99 72.32 ms, 149.73 req/s.
- `GET /api/reservations`: 15/15 exitosas, 0% de errores, promedio 25.22 ms, P95 161.39 ms, P99 161.39 ms, 67.94 req/s.
- Prueba negativa: POST sin campos obligatorios respondió HTTP 400.
- Escrituras deshabilitadas: conteo antes 6 y después 6; códigos únicos antes/después 6. No se crearon reservaciones.

Estado: APROBADA para lectura en laboratorio.

También se ejecutó una carga de escritura controlada en la base nueva `sinac_lab_load_codex_20261203`, mediante la API local en `127.0.0.1:3002`. El escenario POST obtuvo 15/15 respuestas 201, 0% de errores, promedio 22.97 ms, P95 96.06 ms y P99 96.06 ms. La base pasó de 0 registros a 15 registros y 15 códigos únicos. Esta aprobación se limita al laboratorio sintético aislado; no representa una autorización de escritura en producción.

## Fallos y pendientes

- Fallo inicial del fixture: nombres sintéticos inválidos; corregido en `pruebas/ejecutar_todas_las_pruebas.js`.
- La primera invocación de la simulación de migración omitió accidentalmente `--source`; el script la bloqueó y no se consideró resultado. La corrida posterior con argumentos explícitos sí pasó.
- La prueba de carga controlada de Node.js quedó ejecutada en lectura y escritura aislada; no se ejecutó el escenario k6 de mayor duración.
- Laravel Cloud, migración de producción, rotación de `ADMIN_TOKEN`, redeploy y persistencia después de redeploy: pendientes y no autorizados.
- El respaldo comprobado está en una carpeta local; no se comprobó almacenamiento externo independiente.

## Capturas recomendadas para el profesor

1. Estado de `pg_isready` aceptando conexiones en `127.0.0.1:15432`, ocultando cualquier secreto.
2. `evidencia_api_persistencia.json` mostrando 401, 400, 201 y persistencia 3/3.
3. `ultimo_respaldo_pg.json` y el log del respaldo mostrando código 0, cifrado y hash.
4. `resultado_restauracion_pg.json` mostrando 6/6, 0 duplicados y 0 faltantes.
5. Resultado de la tarea programada con código 0 y `NumberOfMissedRuns=0`.
6. Resultado DRY_RUN y ejecución aislada de migración mostrando 2→2.
7. No capturar tokens, contraseñas, rutas de secretos DPAPI ni datos reales.

## Autorización requerida antes de continuar

Se requiere autorización expresa del responsable para acceder a datos reales, detener escrituras, migrar SQLite de producción, cambiar variables de Laravel Cloud, rotar el token administrativo, desplegar/redeployar, usar una URL remota o realizar una reversión de producción.

## Actualización técnica final — Fase 2.1, 04 de diciembre de 2026

Estado general: **PARCIALMENTE APROBADA EN LABORATORIO; PRODUCCIÓN NO APROBADA**.

Pruebas verificadas en esta revisión:

- `npm audit --json`: 0 vulnerabilidades.
- `npm ls`: árbol resuelto sin inconsistencias.
- `npm run build`: código 0; solamente advertencia por bundle mayor a 500 kB.
- `git diff --check`: sin errores.
- EV16: migración sintética 2/2, conflicto rechazado y conteos 2→2.
- EV17: respaldo/restauración SQLite sintética aprobados; hash cifrado coincidente, `PRAGMA integrity_check=ok`, conteos 1→1 y RTO técnico 48.94 ms.

Pruebas rechazadas por falta de configuración autorizada en esta sesión:

- Suite HTTP/API PostgreSQL: falta `SINAC_TEST_LAB_AUTHORIZED` y variables locales.
- Guardas del migrador: faltan variables PostgreSQL locales.
- Health de laboratorio: falta `SINAC_HEALTH_LAB_AUTHORIZED=1`.

No se marcaron como aprobadas esas suites. No se ejecutaron migraciones productivas, no se modificaron bases productivas ni SQLite originales y no se hizo commit, push, merge ni migración.

Hallazgos que requieren corrección:

1. Restringir CORS a orígenes conocidos en producción.
2. Definir el comportamiento real de `/health` ante base caída: el arranque actual bloquea el listener si PostgreSQL falla, por lo que no puede probarse 503 desde una instancia que no inició.
3. Abrir el SQLite fuente de restauración en modo solo lectura.
4. Mantener fuera del repositorio `ultimo_respaldo.json` y otro manifiesto con rutas absolutas; los respaldos se mantienen fuera.

Pendientes externos: credenciales de laboratorio, acceso autorizado a Laravel Cloud/producción, SQLite real de producción, ventana de corte, reversión formal, Google Drive y UptimeRobot. Evidencia sintética completa: `EV17_respaldo_restauracion_sqlite_sintetica.json`.

## Fase 2.2 — Correcciones finales, 04 de diciembre de 2026

### Cambios implementados

- CORS restringido por `CORS_ALLOWED_ORIGINS`, con dominios separados por comas.
- Producción rechaza el arranque si no existe una lista CORS exacta y rechaza el comodín `*`.
- Los entornos de laboratorio admiten orígenes localhost únicamente fuera de producción.
- `/health` consulta PostgreSQL mediante `pool.query('SELECT 1')`, devuelve 200 disponible y 503 degradado sin revelar configuración.
- El servidor HTTP puede iniciar durante una caída PostgreSQL para informar 503 desde `/health`.
- La restauración abre las SQLite restaurada y original con `readOnly: true` para integridad y conteos sin escritura.
- Los metadatos ya se escriben en `BACKUP_METADATA_OUT` o el directorio privado de respaldos; no se crea `pruebas/respaldo_restauracion/ultimo_respaldo.json`.
- `.gitignore` excluye `.env*`, excepto `.env.example`, y manifiestos/metadatos de respaldos.

### Evidencia de validación

- CORS permitido con `https://sinac.example.test`: respuesta 200 y cabecera `Access-Control-Allow-Origin` correcta.
- CORS denegado con `https://evil.example.test`: sin cabecera `Access-Control-Allow-Origin`.
- Producción sin `CORS_ALLOWED_ORIGINS`: salida controlada con código 1.
- PostgreSQL sintético inaccesible: `/health` respondió HTTP 503 con `database=unavailable` y sin secretos.
- EV17 rerun: SHA-256 cifrado `aeb7d87f4cf2db4d1cdea9e864da0ac4be224d20102a2bfa2cc975fd3d5179ac` y SHA-256 SQLite `7b2e30ab474a8f0ddd6d077f90dade36286287c96ccf165ad97380251531f87f`.
- Respaldos/restauración sintéticos: código 0, integridad `ok`, conteos 1→1 y RTO 46.16 ms.

## Fase 2.3 — Validación técnica final, 04 de diciembre de 2026

### Correcciones reales aplicadas

- `.gitignore` protege registros `.log`, `.bak`, `.env*`, respaldos cifrados y metadatos JSON.
- El servidor verifica PostgreSQL y inicializa el esquema antes de habilitar operaciones de negocio; mientras no esté listo, `/api/*` responde 503.
- CORS acepta únicamente orígenes HTTP/HTTPS exactos sin ruta, credenciales, consulta ni fragmento.
- La producción rechaza CORS vacío, `*`, rutas y otros formatos inválidos.
- El migrador conserva identificadores originales, valida identidad/secuencia y realiza comparaciones críticas dentro de la transacción antes de COMMIT.
- Las pruebas negativas del migrador requieren que el proceso termine con error y que el mensaje coincida con el rechazo esperado.
- La suite EV18 se ejecutó contra una base nueva `sinac_lab_migrator_guards_phase23_20261203`, que fue comprobada como inexistente antes de crearla.

### Resultados ejecutados

| Prueba | Resultado |
|---|---|
| PostgreSQL laboratorio `127.0.0.1:5432` | APROBADO; base `web_sinac_audit_lab_20261203` existente y conectada |
| `/health` con PostgreSQL disponible | APROBADO; HTTP 200 |
| `/health` sin PostgreSQL | APROBADO; HTTP 503 |
| Operaciones `/api/*` antes de base lista | APROBADO; HTTP 503 |
| CORS exacto permitido | APROBADO |
| CORS con ruta, credenciales, consulta o fragmento | APROBADO; rechazado |
| CORS `*` en producción | APROBADO; rechazado |
| Guardas sintéticas EV18 | APROBADO; migración 2/2, conflicto, duplicado y SHA-256 incorrecto rechazados |
| `npm audit` | APROBADO; 0 vulnerabilidades |
| `npm ls` | APROBADO |
| `npm run build` | APROBADO; advertencia de bundle grande |
| `git diff --check` | APROBADO |

### Pruebas no ejecutadas

- Suite API completa: bloqueada porque `SINAC_TEST_LAB_AUTHORIZED=1` no está configurado.
- Suite health dedicada: bloqueada porque `SINAC_HEALTH_LAB_AUTHORIZED=1` no está configurado.
- Prueba independiente de `nextval`: no incluida en EV18 ejecutada; pendiente de autorización separada.
- Migración productiva y cambios en bases reales: no ejecutados por restricción.

Evidencias nuevas: `EV18_guardas_migrador_phase23_20261203.json` y `EV19_health_phase23_20261203.json`.

---

## Actualización de cierre — 4 de diciembre de 2026

Esta actualización complementa las fases 2.1, 2.2 y 2.3. Los estados de pruebas rechazadas por falta de configuración corresponden a ejecuciones históricas y no representan necesariamente el resultado final.

### Resultados posteriores verificados

| Comprobación | Resultado |
|---|---|
| Suite HTTP/API local | APROBADA: health 200, autenticación 401, validaciones 400 |
| Creación de reservaciones sintéticas | APROBADA: 3 respuestas HTTP 201 |
| Persistencia después de reinicio local | APROBADA: 3/3 registros |
| EV16 y EV18, guardas del migrador | APROBADAS EN LABORATORIO |
| EV17, restauración SQLite sintética | APROBADA: 1/1 registro |
| Restauración SQLite sintética posterior | APROBADA: 3/3 registros |
| EV19, disponibilidad y CORS | APROBADA EN LABORATORIO |
| Verificador local de health | Sintaxis correcta y detección de indisponibilidad comprobada |
| Rendimiento GET / | 15/15, 0 % errores, p95 60,30 ms |
| Rendimiento GET /api/reservations | 15/15, 0 % errores, p95 54,21 ms |
| npm audit | 0 vulnerabilidades reportadas |
| npm run build | Exitoso; advertencia de bundle grande |

Las pruebas HTTP se ejecutaron en una base PostgreSQL dedicada de laboratorio. Las pruebas de rendimiento fueron pequeñas y únicamente de lectura.

### Estado de integración Git

Los cambios técnicos están publicados en la rama `integracion/prueba-main-v-entregable`. Esta publicación no equivale a una integración con `main`.

### Monitoreo y colaboración

El monitoreo de staging con UptimeRobot y las pruebas de respaldo PostgreSQL fueron reportados por Jocelyn. Sus resultados deben revisarse e incorporarse desde su rama antes de considerarlos evidencia integrada.

El monitoreo productivo no ha sido verificado.

### Pendientes de producción

Permanecen pendientes la confirmación de origen SQLite productivo, la validación del destino PostgreSQL, el respaldo final autorizado, la ventana de corte, la migración productiva, el plan de reversión y las comprobaciones posteriores al despliegue.

**Estado de cierre: PARCIALMENTE APROBADO EN LABORATORIO. PRODUCCIÓN NO VERIFICADA NI AUTORIZADA.**
