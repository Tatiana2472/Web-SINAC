# Control de preparación, aceptación y reversión

**Estado del documento:** PRELIMINAR. Herramienta de planificación y control; no constituye evidencia de una migración ejecutada ni autorización de cambio.

## 1. Objetivo y alcance

Este documento sirve para preparar y controlar una posible migración productiva de SQLite a PostgreSQL para Web-SINAC.

Su objetivo es ordenar las condiciones previas, registrar el corte, verificar los criterios de aceptación, definir cuándo detenerse o revertir y mantener trazabilidad de las evidencias.

El control cubre la preparación, ejecución autorizada, validación posterior y reversión. No reemplaza las autorizaciones operativas, de infraestructura, de seguridad ni de responsables del sistema. Las pruebas de laboratorio no se consideran evidencia productiva.

Documentos de referencia:

- [Plan de migración para Laravel Cloud](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/PLAN_MIGRACION_PRODUCCION_LARAVEL_CLOUD.md).
- [Checklist de migración Cloud](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/migracion/evidencias/checklist_migracion_cloud.json).
- [Aporte de Camila](./APORTE_CAMILA_AUDITORIA_PRELIMINAR.md).
- [Matriz preliminar de equivalencias](./MATRIZ_EQUIVALENCIAS_SQLITE_POSTGRESQL_PRELIMINAR.md).

## 2. Condiciones previas (GO / NO-GO)

Todos los controles comienzan como `PENDIENTE`. Un control solo puede cambiar a `CUMPLIDO` cuando exista evidencia explícita, suficiente, identificable y aplicable a producción, además de la autorización que corresponda.

| Condición | Estado | Evidencia o referencia | Observación de control |
|---|---|---|---|
| Alcance de tablas aprobado | PENDIENTE | — | El migrador actual cubre `reservaciones`; el esquema fuente contempla nueve tablas. No existe una decisión formal que limite el alcance a una tabla y el inventario productivo de las otras ocho sigue pendiente. |
| Respaldo productivo identificado | PENDIENTE | EV-PG-13, EV-PG-14 y EV-PG-15 comunicadas | El conjunto está PARCIALMENTE DOCUMENTADO. Faltan procedencia, entorno, fecha/hora, responsable, nombre del archivo y relación formal entre original y copia de Drive. |
| Hash y procedencia verificados | PENDIENTE | EV-PG-15 comunicada | Falta recuperar el SHA-256 completo y el manifiesto original; el hash reportado no demuestra por sí solo la integridad del SQLite restaurado. |
| Respaldo restaurado en una copia aislada | PENDIENTE | — | No hay evidencia concluyente de restauración. Coordinar la revisión del respaldo original, cifrado y restauración con Royner. |
| `PRAGMA integrity_check` satisfactorio | PENDIENTE | — | No existe resultado productivo confirmado. |
| Inventario y conteos de las tablas | PENDIENTE | EV-PG-17 comunicada | EV-PG-17 reporta cero reservaciones, pero faltan fecha, hora y entorno exactos, repetición del conteo e inventario/conteos de las nueve tablas. |
| Base PostgreSQL de destino identificada | PENDIENTE | EV-PG-18, EV-PG-20 y EV-PG-21 comunicadas | Se reportan el clúster `web_sinac` y el recurso `sinac_produccion`, diferente de las pruebas locales en `127.0.0.1:15432`. Falta confirmar el entorno Laravel Cloud y la conexión del backend productivo. |
| Esquema PostgreSQL validado | PENDIENTE | — | El DDL disponible cubre principalmente `reservaciones`; el alcance completo sigue pendiente. |
| DRY_RUN satisfactorio | PENDIENTE | EV15 | EV15 es una prueba de laboratorio con cero registros de origen, no una prueba productiva. EV04 se conserva como migración sintética y EV05 como prueba sintética de conflicto y rollback. No se confirmó un DRY_RUN con una copia productiva restaurada y autorizada. |
| Ventana de mantenimiento autorizada | PENDIENTE | — | El checklist la mantiene pendiente. |
| Bloqueo de escrituras coordinado | PENDIENTE | — | Debe existir un mecanismo y responsable confirmados. |
| Responsables y autorizaciones confirmados | PENDIENTE | — | No se deben inferir responsables a partir de evidencias técnicas. |
| Procedimiento de reversión aprobado | PENDIENTE | — | El plan describe una reversión, pero no acredita su aprobación ni ejecución productiva. |

**Regla GO / NO-GO:** mientras exista una condición crítica en `PENDIENTE`, la decisión es `NO-GO` para ejecutar la migración productiva.

## 3. Registro de corte

Este registro debe completarse únicamente durante una ventana autorizada. Los campos se dejan vacíos deliberadamente.

| Campo | Registro |
|---|---|
| Fecha y hora de inicio |  |
| Fecha y hora de finalización |  |
| Responsable que ejecuta |  |
| Entorno y base de destino, sin credenciales |  |
| Identificación del respaldo de origen |  |
| SHA-256 del respaldo |  |
| Cantidad de registros por tabla en origen |  |
| Resultado del DRY_RUN |  |
| Incidencias y decisiones tomadas |  |

## 4. Criterios de aceptación posteriores

Estos criterios no están aprobados. Deben verificarse y respaldarse con evidencia correspondiente a la ejecución autorizada.

| Criterio | Estado | Evidencia o resultado |
|---|---|---|
| Conteos de registros por tabla coinciden con el origen aprobado | PENDIENTE |  |
| Códigos de reservación coinciden y no faltan registros | PENDIENTE |  |
| Identificadores y secuencias quedan consistentes | PENDIENTE |  |
| Integridad referencial validada | PENDIENTE |  |
| No existen registros inesperadamente duplicados | PENDIENTE |  |
| La API está conectada a PostgreSQL | PENDIENTE |  |
| `GET /api/conservation-areas` responde HTTP 200 | PENDIENTE |  |
| Endpoint inexistente o de diagnóstico no expone secretos ni configuración | PENDIENTE |  |
| `GET /api/reservations` sin token responde HTTP 401 | PENDIENTE |  |
| `GET /api/reservations` con el token aprobado responde HTTP 200 | PENDIENTE |  |
| TLS y configuración segura están verificados | PENDIENTE |  |
| Los datos persisten después de un redeploy autorizado | PENDIENTE |  |
| Logs, errores 5xx, latencia y conexiones se revisan | PENDIENTE |  |

Una reservación sintética solo debe crearse si existe autorización expresa. Si se crea, debe registrarse sin exponer datos personales y verificarse su persistencia.

El IV Entregable contiene un antecedente de persistencia de una reservación después de un redeploy en staging. Debe conservarse clasificado como evidencia de staging y no como prueba de producción. No se ha confirmado una prueba de migración y persistencia posterior a redeploy en producción.

## 5. Criterios para detener o revertir

La ejecución debe detenerse y mantenerse el modo de mantenimiento si ocurre cualquiera de estas situaciones:

- Conteos diferentes sin explicación documentada.
- Registros o códigos faltantes.
- Conflictos de identificadores o contenido incompatible.
- Errores de integridad referencial, restricciones o secuencias.
- Fallos de conexión TLS, autenticación o permisos.
- Persistencia perdida después de un reinicio o redeploy.
- Errores 5xx sostenidos o un fallo de cualquier criterio crítico de aceptación.
- Destino, variables o entorno distintos de los aprobados.
- Imposibilidad de demostrar la procedencia o integridad del respaldo.

Antes de revertir se debe:

1. Mantener PostgreSQL y sus respaldos intactos; no ejecutar `DROP` ni `TRUNCATE` como mecanismo de reversión.
2. Bloquear nuevas escrituras y conservar el timestamp exacto del corte.
3. Exportar y preservar, mediante un procedimiento autorizado, los registros creados en PostgreSQL después del corte, identificándolos por código y `created_at` y manteniendo su trazabilidad; no deben descartarse.
4. Registrar el fallo, los datos afectados, las decisiones y la evidencia disponible.
5. Obtener la autorización del responsable correspondiente para redeployar la versión SQLite anterior y restaurar las variables aprobadas.
6. Definir con el responsable si los registros posteriores se reconcilian en SQLite o se conservan para una segunda migración.
7. Verificar el respaldo SQLite, el conteo original y la salud de la API después de la reversión.

La reversión no se considera completa hasta que se preserve la evidencia de PostgreSQL y se cierre formalmente la decisión.

## 6. Registro de evidencias

| Código de evidencia | Descripción | Fecha | Responsable | Entorno | Clasificación |
|---|---|---|---|---|---|
|  |  |  |  |  | Laboratorio / Producción |
|  |  |  |  |  | Laboratorio / Producción |
|  |  |  |  |  | Laboratorio / Producción |
|  |  |  |  |  | Laboratorio / Producción |
|  |  |  |  |  | Laboratorio / Producción |

Las evidencias de laboratorio deben mantenerse identificadas como tales. No deben reutilizarse como prueba de una migración productiva.

## 7. Pendientes y dependencias

### Actividades que Camila puede adelantar

- Mantener esta matriz de control y actualizar únicamente con evidencia recibida y verificable.
- Conciliar el estado del checklist con las evidencias reportadas sobre PostgreSQL.
- Refinar la matriz de equivalencias y dejar explícitas las decisiones aún no aprobadas.
- Preparar el formato de inventario, conteos, hashes, corte y criterios de aceptación.
- Separar las evidencias de laboratorio de las evidencias productivas.
- Preparar el procedimiento de DRY_RUN y la lista de revisión, sin ejecutarlos.
- Documentar riesgos, criterios de detención y preservación de registros posteriores al corte.

Camila tiene a su cargo la auditoría, documentación, matrices, conciliación y preparación de controles.

### Actividades que requieren coordinación con Tatiana

Según el aporte revisado, requieren coordinación con Tatiana o con quien custodie sus evidencias:

- Confirmar el respaldo SQLite productivo, su procedencia, fecha de corte, hash y cadena de custodia.
- Aclarar el alcance y entorno de las evidencias EV-PG-13, EV-PG-14, EV-PG-15, EV-PG-17 y EV-PG-21.
- Confirmar si el recurso `sinac_produccion` corresponde al entorno productivo correcto de Laravel Cloud y no a las pruebas locales sobre `127.0.0.1:15432`.
- Conciliar las evidencias de Laravel Cloud y la configuración PostgreSQL.
- Facilitar, si está autorizado, la información necesaria para el procedimiento compatible de restauración del respaldo cifrado.
- Proporcionar el inventario y los conteos productivos cuando existan.

Tatiana tiene a su cargo el apoyo en Laravel Cloud, la configuración PostgreSQL y la conciliación de evidencias.

### Actividades que requieren autorización o intervención de otros responsables

- Aprobar el alcance de tablas y las equivalencias de tipos, claves, fechas, montos y secuencias.
- Autorizar acceso al respaldo y a los datos.
- Confirmar el destino PostgreSQL, permisos, TLS y variables de conexión.
- Autorizar la ventana de mantenimiento y el bloqueo de escrituras.
- Configurar secretos y rotar `ADMIN_TOKEN` mediante el mecanismo aprobado.
- Autorizar y ejecutar el redeploy.
- Autorizar una reservación sintética de validación.
- Aprobar los criterios de aceptación y reversión.
- Aprobar y ejecutar cualquier migración productiva o reversión.

Además:

- Royner debe revisar el respaldo original, el cifrado, la restauración y la integridad.
- El equipo debe acordar formalmente el alcance de la migración.

## 8. Estado actual

El checklist revisado no tiene elementos marcados como completados. Sus controles operativos figuran como `PENDIENTE` y `productionApprovedByEvidence` figura como `NO_APROBADO`.

El plan de migración declara que la ejecución no ha sido realizada y que la migración no está lista para ejecución. Las pruebas sintéticas y de laboratorio no demuestran una migración productiva.

Por tanto, el estado actual es:

- **Preparación:** incompleta.
- **Autorización productiva:** no otorgada.
- **Ejecución:** no autorizada y no realizada.
- **Validación posterior:** pendiente.
- **Reversión:** procedimiento preliminar pendiente de aprobación.

## Trazabilidad de la revisión

Rama examinada: `origin/integracion/prueba-main-v-entregable`

Commit técnico revisado:
`9942cf2550fde58392e570ab3e6b5c9b1aab5894`

Este identificador corresponde a la versión técnica del repositorio utilizada como referencia, no a un commit de los documentos locales.
