# Informe de auditoría integral — V Entregable Web-SINAC

Fecha: 2026-12-03
Rama: `integracion/prueba-main-v-entregable`

## 1. Alcance y límites

Se revisó el código, dependencias, configuración declarada, migrador, scripts de respaldo y compilación. No se modificaron `web_sinac`, `web_sinac_restore_check_20261203`, Laravel Cloud ni producción. No se hizo commit, push, merge ni cambio de rama.

La base desechable autorizada `web_sinac_audit_lab_20261203` fue comprobada como inexistente y creada mediante Node.js con `node --env-file=.env`. No se imprimieron ni almacenaron credenciales.

## 2. Entorno comprobado

| Elemento | Resultado |
|---|---|
| Node.js | `v24.17.0` |
| npm | `11.13.0` |
| PostgreSQL cliente | `18.6` |
| Rama | `integracion/prueba-main-v-entregable` |
| PostgreSQL `127.0.0.1:5432` | Disponible según `pg_isready` |
| Credenciales locales en variables | Usadas únicamente por Node.js mediante `.env`; valores no expuestos |
| Laravel Cloud / producción | No consultados |

## 3. Git y protección de cambios

El árbol no está en merge. Se conservaron los cambios locales existentes:

- `package.json` y `package-lock.json` modificados.
- `pruebas/migracion/sqlite_a_postgresql.antes_correccion.bak` sin seguimiento, preservado y no agregado.

La revisión de formato se completó sin errores de espacios finales. No se ejecutaron operaciones destructivas ni se cambiaron ramas.

## 4. Dependencias

`npm ls --depth=0` terminó con código 0. `pg@8.23.1` está declarado e instalado.

`npm audit` consultado contra el registro reportó 5 vulnerabilidades altas:

- `react-router` — solución disponible en `7.18.7`.
- `sharp` — solución disponible.
- `source-map-js` — dependencia transitiva.
- `tar` — dependencia transitiva.
- `vite` — solución disponible en `6.4.6`.

No se ejecutó `npm audit fix --force` ni se actualizaron dependencias masivamente. Las correcciones de dependencias quedan pendientes de análisis de compatibilidad y aprobación separada.

## 5. Backend y seguridad

Confirmado en código:

- `server/db.js` usa `pg`.
- `DATABASE_URL` acepta únicamente PostgreSQL y exige TLS con `rejectUnauthorized: true` para conexiones remotas.
- El modo local usa `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`.
- `server/index.js` exige `ADMIN_TOKEN` al iniciar.
- Las consultas PostgreSQL son parametrizadas.
- El endpoint administrativo `/api/reservations` exige `Bearer` y compara el token con `timingSafeEqual`.
- El esquema runtime incluye identidad, unicidad, campos obligatorios, límites de cantidad y monto.
- `.env` está excluido por `.gitignore`; `.env.example` no contiene valores secretos.

No se imprimieron credenciales, tokens ni contenidos de `.env`.

## 6. Esquema y migración

El DDL corregido de `database/migrations/001_reservaciones_postgresql.sql` y el DDL runtime de `server/index.js` usan `BIGINT`, `TIMESTAMPTZ`, restricciones de campos no vacíos, cantidad entre 1 y 100, monto no negativo, estado no vacío y código único.

`database/schema.sql` conserva el modelo SQLite original: `id INTEGER AUTOINCREMENT`, `monto_total REAL`, `estado` y `created_at` con restricciones más débiles y una referencia conceptual a `parques_nacionales`. El backend actual solo utiliza `reservaciones`; no se añadió una FK PostgreSQL sin decisión de alcance aprobada.

El migrador:

- exige `--source` explícito;
- lee SQLite en modo solo lectura;
- rechaza ejecución real desde `database/`;
- exige `SINAC_MIGRATION_AUTHORIZED=1` en `--execute`;
- exige `--confirm-source` y `--confirm-target` exactos;
- usa transacción y `ROLLBACK` ante conflictos;
- ajusta la secuencia mediante `setval`.

La procedencia productiva continúa pendiente. Las SQLite ubicadas en `database/` no se consideran fuentes productivas autorizadas.

## 7. Pruebas ejecutadas

| Prueba | Estado | Resultado real |
|---|---|---|
| `npm ls --depth=0` | COMPLETADO | Código 0; dependencias resueltas, incluido `pg`. |
| `npm audit` | COMPLETADO | Reportó 5 vulnerabilidades altas; no se aplicaron cambios automáticos. |
| `npm run build` | COMPLETADO | Vite terminó correctamente; advertencia de bundle JS mayor a 500 kB. |
| `git diff --check` | COMPLETADO | Sin errores. |
| `pg_isready 127.0.0.1:5432` | COMPLETADO | Servidor disponible. |
| Consulta autenticada de existencia de `web_sinac_audit_lab_20261203` | COMPLETADO | La base no existía previamente; se confirmó con variables locales y se creó exclusivamente para el laboratorio. |
| Inicialización de base de laboratorio | COMPLETADO | Base nueva creada y DDL corregido aplicado. |
| Pruebas API con escritura | COMPLETADO | 3 reservaciones sintéticas creadas en la base autorizada. |
| Pruebas de esquema sobre base nueva | COMPLETADO | `BIGINT`, `TIMESTAMPTZ`, restricciones, unicidad y secuencia verificadas. |
| Prueba de migración productiva | PENDIENTE | No autorizada y sin fuente SQLite productiva confirmada. |

## 8. Resultado detallado de la prueba API

La suite `pruebas/ejecutar_todas_las_pruebas.js` se ejecutó contra `web_sinac_audit_lab_20261203` en `127.0.0.1:5432`, con un token sintético solo en memoria del proceso y servidor HTTP local en el puerto `3316`:

- Sin token administrativo: `401`.
- Campos obligatorios faltantes: `400`.
- Cantidad inválida: `400`.
- Correo inválido: `400`.
- Fecha inválida: `400`.
- Teléfono inválido: `400`.
- Tres reservaciones sintéticas válidas: `201` cada una.
- Persistencia antes del reinicio: `3/3`.
- Persistencia después del reinicio local: `3/3`.
- La prueba de carga fue omitida por diseño del runner.

Durante la ejecución se corrigió el guard del runner para permitir únicamente el nombre exacto `web_sinac_audit_lab_20261203`, además del patrón previo `sinac_lab_test_*`; producción y staging siguen bloqueados.

## 9. Bases SQLite y PostgreSQL existentes

Se detectaron en el repositorio `database/sinac.sqlite` y `database/sinac_restaurada.sqlite`. No se usaron como origen de migración productiva ni se modificaron.

No se consultaron `web_sinac` ni `web_sinac_restore_check_20261203` porque no había credenciales disponibles. La disponibilidad del puerto no demuestra el contenido ni el estado de esas bases.

## 9. Evidencias anteriores conservadas

Siguen siendo referencias válidas, con alcance de laboratorio según sus propios documentos:

- `EV05_resultado_rollback.json` — conflicto y rollback.
- `EV10_procedencia_sqlite_sintetica.json` — procedencia sintética.
- `EV11_resultados_esquema_migracion.json` — migración aislada.
- `EV12_backend_esquema_corregido.json` — API y persistencia de laboratorio.
- `EV13_estado_produccion.json` — bloqueos de acceso productivo.
- `EV14_verificacion_respaldo_sqlite_produccion.json` — SHA-256 del respaldo cifrado.
- `EV15_dry_run_final_laboratorio.json` — DRY RUN y ensayo aislado.

Ninguna evidencia sintética o de laboratorio se presenta como migración productiva.

## Actualización de resultados posteriores

La consulta autenticada confirmó que `web_sinac_audit_lab_20261203` estaba libre; se creó y recibió el DDL corregido. La suite API terminó con 401 sin token, 400 para campos obligatorios, cantidad, correo, fecha y teléfono inválidos, tres respuestas 201 y persistencia 3/3 tras reinicio. La verificación final registró 6 filas sintéticas, 6 códigos únicos, 0 duplicados y secuencia en 6.

El DRY RUN de la SQLite restaurada terminó con código 0, `integrity_check=ok`, origen 0 y destino 6 → 6 sin escrituras. Estos resultados son exclusivamente de laboratorio.

## 10. Pendientes para continuar

1. Verificar `web_sinac` y `web_sinac_restore_check_20261203` solo mediante consultas de lectura autorizadas.
2. Analizar y aprobar por separado las actualizaciones de dependencias vulnerables.
3. Mantener `SINAC_MIGRATION_AUTHORIZED=0` y la migración productiva en estado pendiente.

## Conclusión

El código, dependencias declaradas, seguridad básica, estructura PostgreSQL y API quedaron auditados en laboratorio. La base `web_sinac_audit_lab_20261203` terminó con 6 registros sintéticos, 6 códigos únicos, 0 grupos duplicados y secuencia en 6 después de dos ejecuciones de la suite; las validaciones inválidas no insertaron registros. La migración productiva permanece **PENDIENTE** y no debe ejecutarse hasta contar con fuente SQLite autorizada, destino confirmado, respaldo final y autorización formal de corte.
