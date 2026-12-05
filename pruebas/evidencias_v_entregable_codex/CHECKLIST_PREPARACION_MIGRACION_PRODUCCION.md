# Checklist de preparación — migración productiva Web-SINAC

Estados permitidos: `COMPLETADO`, `PENDIENTE`, `BLOQUEO`, `NO APLICA`. Un punto `BLOQUEO` detiene la migración.

## A. Autoridad y alcance

- [ ] `BLOQUEO` Responsable y ventana de mantenimiento autorizados.
- [ ] `BLOQUEO` Dominio HTTPS y proyecto Laravel Cloud confirmados.
- [ ] `BLOQUEO` Commit/release actual y release objetivo registrados.
- [ ] `BLOQUEO` Alcance de tablas firmado: solo `reservaciones` o migración completa del esquema.
- [ ] `BLOQUEO` Plan de comunicación, monitoreo y escalamiento aprobado.

## B. Origen SQLite

- [ ] `BLOQUEO` Archivo SQLite proviene de producción y está fuera del repositorio.
- [x] `COMPROBADO_ARCHIVO_CIFRADO` SHA-256 del respaldo cifrado coincide con el esperado; la SQLite interna aún requiere descifrado interactivo.
- [ ] `BLOQUEO` `PRAGMA integrity_check` devuelve `ok`.
- [ ] `BLOQUEO` Conteos por tabla, códigos únicos y máximo de IDs registrados.
- [ ] `BLOQUEO` No hay códigos duplicados, campos obligatorios inválidos ni montos/cantidades inválidos.
- [ ] `BLOQUEO` Respaldo cifrado restaurado en copia temporal con conteos coincidentes.
- [ ] `BLOQUEO` Copia independiente disponible fuera del filesystem efímero.
- [ ] `BLOQUEO` Restauración aislada del `.enc`, validación gzip y lectura SQLite completadas sin mostrar datos.

## B.1 Alcance confirmado por auditoría local

- [x] `COMPROBADO_EN_CODIGO` El backend actual crea, inserta y consulta únicamente `reservaciones`.
- [x] `COMPROBADO_EN_CODIGO` El frontend persiste reservaciones mediante `/api/reservations`.
- [x] `COMPROBADO_EN_CODIGO` Áreas, parques, servicios, atractivos y noticias se cargan desde módulos/datos estáticos del frontend, no desde tablas backend.
- [x] `COMPROBADO_EN_CODIGO` La autenticación administrativa actual usa `ADMIN_TOKEN`, no `usuarios`.
- [ ] `BLOQUEO` Confirmar con acceso autorizado que producción no usa las demás entidades mediante otro servicio o despliegue.
- [ ] `BLOQUEO` Decidir formalmente si el alcance productivo será solo `reservaciones` o el esquema completo.
- [x] `COMPROBADO_LABORATORIO` `001_reservaciones_postgresql.sql` y el DDL embebido fueron alineados y probados en `sinac_lab_test_schema_codex_20261203`; no constituye aprobación productiva.
- [x] `COMPROBADO_EN_CODIGO` El DDL de arranque de `server/index.js` quedó alineado; requiere repetir prueba funcional si se dispone de credenciales de laboratorio.

## C. Destino PostgreSQL

- [ ] `BLOQUEO` Base, host, puerto, usuario y TLS confirmados por el propietario.
- [ ] `BLOQUEO` Respaldo previo del destino verificado si ya contiene datos.
- [ ] `BLOQUEO` Permisos de esquema, tablas, secuencias e índices probados en staging.
- [ ] `BLOQUEO` Esquema PostgreSQL cubre todas las tablas aprobadas, no solo `reservaciones`.
- [ ] `BLOQUEO` Conteo inicial y códigos existentes documentados.

## D. Migrador y seguridad

- [x] `COMPLETADO_LABORATORIO` DRY_RUN, transacción y rollback comprobados en laboratorio.
- [x] `COMPROBADO_LABORATORIO` DRY RUN final sobre la SQLite restaurada: código 0, integridad `ok`, 0 registros y 0 escrituras.
- [x] `COMPROBADO_LABORATORIO` Ensayo con confirmación explícita de origen/destino: base nueva `sinac_lab_test_dryrun_final_20261203`, código 0, destino 0 → 0.
- [x] `COMPROBADO_LABORATORIO` API, autenticación y persistencia: 401, 400, 3 reservaciones sintéticas y persistencia 3/3 tras reinicio.
- [x] `COMPROBADO_LABORATORIO` Conflicto sintético: código 1, 2 → 2 registros, 2 códigos únicos y sin cambios parciales.
- [x] `COMPLETADO_LABORATORIO` El origen dentro de `database/` es rechazado en `--execute` sin conexión ni escritura.
- [ ] `BLOQUEO` Origen productivo validado por ruta, hash, operador y acta; la ubicación externa por sí sola no basta.
- [x] `COMPROBADO_LABORATORIO` El verificador de procedencia exige ruta aprobada, SHA-256, fecha, responsable, integridad y manifiesto no sobrescribible; solo se probó con SQLite sintética.
- [ ] `BLOQUEO` `SINAC_MIGRATION_AUTHORIZED=1` solo se establecerá durante la ventana autorizada.
- [ ] `BLOQUEO` `--confirm-source` y `--confirm-target` coinciden exactamente con los destinos aprobados.
- [ ] `BLOQUEO` No existe `DATABASE_URL` residual o destino alternativo en el entorno de ejecución.
- [ ] `BLOQUEO` Secretos viven únicamente en el gestor de secretos; no aparecen en comandos, logs ni capturas.
- [x] `COMPROBADO_LABORATORIO` El migrador exige SHA-256 completo, manifiesto no sobrescribible y confirmación exacta de host, puerto y base.
- [x] `COMPROBADO_LABORATORIO` Conflicto de ID/código, duplicados de origen y hash incorrecto fueron rechazados con base sintética.

## E. Corte y ejecución

- [ ] `BLOQUEO` Escrituras detenidas y solicitudes en curso finalizadas.
- [ ] `BLOQUEO` Respaldo final tomado después del cierre de escrituras.
- [ ] `BLOQUEO` DRY_RUN final repetido con el mismo archivo y hash.
- [ ] `BLOQUEO` Migración ejecutada en una sola transacción y con logs protegidos.
- [ ] `BLOQUEO` Conteos, códigos, restricciones, secuencias e integridad verificados.

## F. Aplicación y redeploy

- [ ] `BLOQUEO` Variables PostgreSQL/TLS configuradas en Laravel Cloud sin valores visibles.
- [ ] `BLOQUEO` `ADMIN_TOKEN` nuevo configurado mediante gestor de secretos.
- [ ] `BLOQUEO` Redeploy autorizado y release registrado.
- [ ] `BLOQUEO` La aplicación inicia contra PostgreSQL y no contra SQLite.

## G. Validación y apertura

- [ ] `BLOQUEO` Endpoint público responde 200.
- [ ] `BLOQUEO` Endpoint administrativo sin token responde 401.
- [ ] `BLOQUEO` Endpoint administrativo con token nuevo responde 200.
- [ ] `BLOQUEO` Conteos y códigos coinciden con el origen aprobado.
- [ ] `BLOQUEO` Reservación sintética autorizada persiste después del redeploy.
- [ ] `BLOQUEO` Logs, errores 5xx, latencia y conexiones TLS revisados.
- [ ] `BLOQUEO` Se preservaron los registros creados durante el corte o se documentó su reconciliación.
- [ ] `BLOQUEO` Responsable autoriza reabrir escrituras.

## G.1 Monitoreo

- [x] `COMPROBADO_LABORATORIO` `/health` responde 200 y confirma conexión PostgreSQL sin exponer configuración.
- [x] `COMPROBADO_LABORATORIO` Un puerto local no atendido produce código de verificación 1.
- [ ] `BLOQUEO` UptimeRobot configurado por una persona autorizada con URL productiva aprobada.
- [ ] `BLOQUEO` Alerta y recuperación de UptimeRobot verificadas y documentadas.

## H. Auditoría productiva de solo lectura — EV13

- [ ] `BLOQUEO` Aplicación `web-sinac` y entorno `production` identificados mediante acceso autorizado a Laravel Cloud.
- [ ] `BLOQUEO` Release, rama y commit publicados registrados y comparados con el objetivo local.
- [ ] `BLOQUEO` Variables productivas verificadas sin imprimir secretos; uso actual de SQLite o PostgreSQL confirmado.
- [ ] `BLOQUEO` Ruta de la SQLite realmente usada por producción o respaldo de corte autorizado identificado.
- [ ] `BLOQUEO` `sqlite_master`, conteos, códigos únicos e `integrity_check` ejecutados sobre la fuente productiva real.
- [ ] `BLOQUEO` PostgreSQL destino confirmado por acceso de solo lectura; base, esquema `sinac_produccion`, host, puerto y TLS registrados sin credenciales.
- [ ] `BLOQUEO` Estado inicial del destino y conflictos de `codigo_reserva` documentados sin mostrar datos personales.
- [x] `COMPROBADO_LOCAL` Solo PostgreSQL de laboratorio responde en `127.0.0.1:15432`; no se tomó como evidencia productiva.
- [x] `COMPROBADO_LOCAL` No se modificaron Cloud, producción, variables, credenciales, bases ni despliegues.

## I. Respaldo cifrado y restauración aislada — EV14

- [x] `COMPROBADO_ARCHIVO` El SHA-256 del archivo cifrado coincide: `BC5BC85E...0A11F4D6`.
- [x] `COMPROBADO_LOCAL` Se preparó un restaurador aislado con OpenSSL AES-256-CBC/PBKDF2; la contraseña se solicita interactiva y no se registra.
- [ ] `BLOQUEO` Ejecutar manualmente el descifrado, validar gzip, `PRAGMA integrity_check`, tablas y conteo de `reservaciones`.
- [ ] `BLOQUEO` Confirmar que la fuente restaurada corresponde al corte productivo autorizado y documentar su manifiesto.

## Decisión

- [ ] **APROBADO PARA EJECUTAR:** todos los puntos `BLOQUEO` están completados y existe autorización formal.
- [ ] **DETENER:** cualquier punto pendiente, evidencia contradictoria, destino incierto o pérdida potencial de registros.
