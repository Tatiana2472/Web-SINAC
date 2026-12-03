# Plan seguro de migración SQLite → PostgreSQL en Laravel Cloud

Estado del plan: **PREPARADO PARA SOLICITAR REVISIÓN Y AUTORIZACIÓN**. Estado de ejecución: **NO EJECUTADA**. Este documento no autoriza cambios, migraciones ni despliegues.

## 1. Estado técnico conocido

- El backend se inicia desde el `package.json` raíz con `node server/index.js`; no existe `server/package.json`.
- `server/db.js` prioriza `DATABASE_URL` y exige PostgreSQL con TLS verificado (`rejectUnauthorized: true`) para ese modo. La alternativa usa `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` y `DB_PASSWORD`.
- El backend requiere `ADMIN_TOKEN`, usa consultas parametrizadas y crea/verifica `reservaciones` con `CREATE TABLE IF NOT EXISTS`; no elimina tablas ni registros al iniciar.
- `database/schema.sql` contiene más entidades SQLite que la migración actual: `areas_conservacion`, `parques_nacionales`, `servicios`, `atractivos`, tablas intermedias, `reservaciones`, `usuarios` y `noticias`.
- `database/migrations/001_reservaciones_postgresql.sql` y `server/index.js` cubren únicamente la estructura de `reservaciones`.
- `pruebas/migracion/sqlite_a_postgresql.js` valida SQLite en modo lectura, exige `--source`, comprueba integridad, columnas, códigos, cantidades y montos, y usa `BEGIN`/`COMMIT`/`ROLLBACK` sobre un cliente PostgreSQL dedicado.
- En `--execute`, el script bloquea SQLite ubicadas dentro de `database/`, exige `SINAC_MIGRATION_AUTHORIZED=1`, `--confirm-source` y `--confirm-target` exactos. Esta protección no prueba por sí sola que una copia externa sea de producción.

## 2. Información de Laravel Cloud que debe confirmarse nuevamente

Antes de cualquier autorización de ventana debe quedar registrada, sin capturar valores secretos:

1. Dominio HTTPS exacto y proyecto/entorno de producción.
2. Proveedor PostgreSQL, host, puerto, base, usuario y requisito TLS; confirmar que `DATABASE_URL` apunta al destino aprobado.
3. Existencia de respaldo PostgreSQL independiente del destino, si contiene datos.
4. Commit/release actualmente desplegado y mecanismo de rollback del proveedor.
5. Cómo detener o bloquear escrituras durante la ventana.
6. Persistencia real del filesystem: ningún respaldo debe depender del disco efímero de la aplicación.
7. Método aprobado para modificar variables y ejecutar/revertir el redeploy.
8. Responsable que autoriza acceso a datos, mantenimiento, rotación de `ADMIN_TOKEN` y migración.
9. Plan de monitoreo, duración máxima de la ventana y contacto de escalamiento.

No se debe ejecutar `validar_migracion_cloud.js` con una URL real hasta contar con autorización explícita de lectura, dominio aprobado y token administrado fuera del repositorio.

## 3. Bloqueo de alcance de datos

La migración actual es suficiente para las pruebas de `reservaciones`, pero no es una migración completa de todo `database/schema.sql`. Antes de producción hay que elegir y documentar una de estas opciones:

- **Opción A:** confirmar formalmente que producción solo utiliza `reservaciones` y que las demás entidades son estáticas del frontend; o
- **Opción B:** preparar y probar migraciones PostgreSQL para todas las entidades necesarias, incluyendo claves foráneas, tipos, datos iniciales, usuarios y secuencias.

No se debe declarar “migración completa de Web-SINAC” mientras este alcance no esté firmado.

## 4. Procedimiento de respaldo SQLite de producción

Ejecutar únicamente desde una estación autorizada y durante la ventana aprobada:

1. Detener escrituras o activar modo mantenimiento en la aplicación.
2. Obtener una copia SQLite de producción desde la ubicación aprobada; no usar `database/sinac.sqlite` ni otra SQLite del repositorio.
3. Guardar la copia original en almacenamiento protegido y de solo lectura operativa.
4. Ejecutar `PRAGMA integrity_check;` y capturar resultado `ok`.
5. Capturar conteo de `reservaciones`, códigos únicos, máximo de `id`, conteos por tabla y checksum de filas.
6. Cifrar el respaldo con AES-256-GCM mediante una clave administrada fuera del repositorio.
7. Crear archivo SHA-256 independiente del archivo cifrado y verificarlo desde la ubicación de respaldo.
8. Descargar o restaurar una copia temporal autorizada y comprobar nuevamente integridad y conteos.
9. Registrar hora de corte, commit, operador, nombres de archivo, tamaños y hashes, sin registrar secretos ni datos personales.

El script `pruebas/respaldo_restauracion/respaldo_sqlite.js` usa por defecto una SQLite del repositorio y permite sobrescritura de nombres; por ello no debe ejecutarse contra producción sin una adaptación/parametrización revisada y una ruta de origen aprobada.

## 5. Secuencia de migración propuesta

### Fase A — aprobación y preparación

- Aprobar alcance de tablas, destino, ventana, responsables y reversión.
- Confirmar respaldo SQLite de producción y respaldo independiente del PostgreSQL destino.
- Probar en staging/no productivo el mismo commit y las mismas variables de forma segura.
- Ejecutar DRY_RUN con la copia SQLite aprobada, su hash y conteos registrados.
- Detenerse si hay filas inválidas, códigos duplicados, tablas faltantes, diferencias inexplicadas o destino desconocido.

### Fase B — corte y migración

- Activar mantenimiento y bloquear nuevas escrituras.
- Confirmar que no hay solicitudes de escritura en curso.
- Generar respaldo final SQLite y repetir hash/conteos.
- Ejecutar DRY_RUN final contra el mismo archivo aprobado.
- Crear/verificar esquema PostgreSQL requerido; no usar `DROP`, `TRUNCATE` ni restauración destructiva.
- Ejecutar el migrador con autorización explícita, `--confirm-source` y `--confirm-target` exactos.
- Verificar conteos, códigos únicos, conflictos, secuencias e integridad dentro de PostgreSQL.
- Configurar `DATABASE_URL` TLS o las variables `DB_*` aprobadas en Laravel Cloud; nunca mezclar variables residuales.
- Rotar/configurar `ADMIN_TOKEN` solo mediante el gestor de secretos aprobado.
- Ejecutar el redeploy autorizado.

### Fase C — validación y apertura

- Mantener mantenimiento hasta completar todas las verificaciones.
- Ejecutar las verificaciones posteriores de la sección 6.
- Abrir escrituras solo después de aprobar salud, autenticación, conteos, persistencia y monitoreo.
- Registrar release, commit, timestamps, hashes y decisión final.

## 6. Verificaciones posteriores obligatorias

1. `GET /api/conservation-areas`: HTTP 200.
2. Endpoint inexistente o diagnóstico: no debe exponer secretos ni configuración.
3. `GET /api/reservations` sin token: HTTP 401.
4. `GET /api/reservations` con el nuevo token: HTTP 200.
5. Conteo PostgreSQL igual al conteo SQLite aprobado.
6. Códigos únicos iguales, sin duplicados ni faltantes.
7. Integridad de claves, restricciones, secuencias y fechas.
8. Crear una reservación sintética únicamente si el responsable lo autoriza; registrar su código sin exponer datos reales.
9. Confirmar que esa reservación persiste después del redeploy/reinicio real.
10. Revisar logs, errores 5xx, latencia y conexiones TLS.
11. Confirmar que el filesystem efímero no es el único lugar donde existe el respaldo.

## 7. Plan de reversión

Se revierte si falta cualquier registro/código, falla TLS, falla autenticación, aparece un error 5xx sostenido, el destino no coincide o no persiste una reserva tras redeploy.

1. Mantener PostgreSQL y sus respaldos intactos; no hacer `DROP` ni `TRUNCATE`.
2. Bloquear nuevas escrituras y conservar el timestamp exacto del corte.
3. Exportar y preservar los registros creados en PostgreSQL después del corte, identificados por códigos y `created_at`. No descartarlos.
4. Decidir con el responsable si esos registros se reconcilian en SQLite o se mantienen para una segunda migración; el procedimiento actual no automatiza esa reconciliación.
5. Redeployar el commit SQLite anterior aprobado y restaurar únicamente variables conocidas, sin imprimir secretos.
6. Verificar el respaldo SQLite, el conteo original y la salud de la API.
7. Mantener PostgreSQL como evidencia y respaldo hasta cerrar formalmente la reversión.

La reversión no debe sobrescribir SQLite ni perder reservaciones creadas durante la ventana. La preservación de esos registros posteriores es un requisito de aprobación antes de iniciar.

## 8. Riesgos principales

- SQLite o respaldos en disco efímero de Laravel Cloud.
- Escrituras concurrentes durante el corte.
- Esquema incompleto: el script actual solo cubre `reservaciones`.
- Diferencias de tipos, fechas, montos, IDs y secuencias.
- `DATABASE_URL` o variables `DB_*` apuntando al entorno equivocado.
- TLS, usuario o permisos PostgreSQL insuficientes.
- Tokens expuestos en terminales, capturas, logs o historial.
- Redeploy que arranque con SQLite por variables residuales.
- Rollback que pierda registros creados después del corte.
- Conteos iguales pero contenido distinto; se requiere comparar códigos y checksum autorizado.

## 9. Condición de salida

La migración queda **NO LISTA PARA EJECUCIÓN** hasta resolver el alcance completo de tablas, confirmar la base PostgreSQL productiva y el dominio, obtener respaldo SQLite productivo verificable, definir la pausa de escrituras, asegurar el plan de preservación de registros posteriores y contar con autorización formal de ventana, credenciales y redeploy.
