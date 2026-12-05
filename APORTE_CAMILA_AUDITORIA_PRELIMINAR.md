# Aporte de Camila: auditoría preliminar para la migración SQLite a PostgreSQL

## 1. Introducción y objetivo

Este documento organiza el estado técnico y documental de la responsabilidad de Camila en el V Entregable: preparar y coordinar la migración productiva de SQLite a PostgreSQL. Su propósito es distinguir los antecedentes del sistema, las evidencias de laboratorio, los elementos documentados sobre producción y las confirmaciones que aún se requieren antes de planificar una ejecución.

Este aporte es una auditoría preliminar, no un acta de migración ni una autorización de cambio. No afirma que se haya ejecutado la migración productiva, que el respaldo cifrado haya sido restaurado o que la base PostgreSQL documentada para producción haya sido validada mediante una conexión independiente.

## 2. Antecedentes de SQLite y PostgreSQL

En la versión examinada del proyecto, el backend Node.js utiliza SQLite mediante `node:sqlite` (`DatabaseSync`). La configuración efectiva descrita en [server/index.js](./server/index.js) establece WAL, sincronización completa y un tiempo de espera ante bloqueos. La ruta predeterminada se construye como `database/sinac.sqlite`, aunque puede cambiarse mediante `DB_PATH`.

La documentación del equipo incluye respaldos y restauraciones de PostgreSQL 18.6 en laboratorio, así como pruebas aisladas del migrador. Estas evidencias demuestran trabajo técnico sobre PostgreSQL, pero por sí solas no prueban que el backend publicado estuviera conectado a PostgreSQL ni que la migración de datos productivos se haya realizado.

El migrador de SQLite a PostgreSQL y los archivos específicos de migración revisados están en la referencia remota `origin/integracion/prueba-main-v-entregable`. En esa referencia, el migrador utiliza `pg` y admite configuración mediante `DATABASE_URL` o variables `DB_*`. Esta observación corresponde a esa rama y no debe confundirse con el estado de cualquier otra versión o despliegue.

## 3. Estado del respaldo SQLite de producción

Según las evidencias del ZIP proporcionado por Tatiana y resumidas para este aporte:

- **EV-PG-13** documenta la descarga de un respaldo SQLite cifrado de **16.416 bytes** y un hash coincidente.
- **EV-PG-14** documenta una copia del respaldo en Google Drive.
- **EV-PG-15** documenta una verificación SHA-256.
- **EV-PG-17** documenta un conteo de **0 reservaciones** en SQLite de producción.

Estos puntos se registran como resultados descritos por las evidencias aportadas. No se inspeccionó ni descifró el ZIP o el archivo de respaldo para este documento. En particular, la coincidencia del hash del archivo cifrado acredita una comprobación de ese archivo frente al valor esperado, pero no demuestra por sí sola que el contenido haya sido restaurado correctamente ni que sea una base SQLite legible e íntegra.

El conjunto EV-PG-13, EV-PG-14 y EV-PG-15 queda clasificado como **PARCIALMENTE DOCUMENTADO**, no como validación completa. Falta documentar formalmente la procedencia exacta y el entorno, confirmar la fecha y hora exactas, el responsable, el nombre del archivo y la relación entre el original y la copia de Google Drive mediante el hash completo. También falta recuperar el SHA-256 completo y el manifiesto original, además de comprobar que el respaldo original siga disponible y sin modificaciones. EV-PG-17 también requiere confirmar fecha, hora y entorno exactos y repetir el conteo de reservaciones.

El conteo cero corresponde a `reservaciones`. No permite concluir que las otras tablas estén vacías, que no exista información productiva en ellas o que el respaldo represente el estado correcto de todas las entidades del sistema.

## 4. Procedencia, cifrado y verificación SHA-256

La cadena de custodia que se debe documentar comprende, como mínimo, el origen autorizado, el momento de corte, el operador responsable, el tamaño, el algoritmo y formato de cifrado, el hash del archivo cifrado y la ubicación de custodia. EV-PG-13, EV-PG-14 y EV-PG-15, según el resumen proporcionado, documentan descarga, copia en Google Drive y verificación SHA-256.

En las evidencias técnicas de la rama remota también hay una diferencia importante entre un manifiesto sintético y el respaldo productivo:

- **EV10**, [EV10_procedencia_sqlite_sintetica.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/EV10_procedencia_sqlite_sintetica.json), se refiere expresamente a una SQLite sintética, con dos reservaciones, y declara `productionExecution: false`. No constituye procedencia de la base productiva.
- **EV14**, [EV14_verificacion_respaldo_sqlite_produccion.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/EV14_verificacion_respaldo_sqlite_produccion.json), registra un archivo `.sqlite.gz.enc` cuyo hash cifrado coincide. También deja pendientes la restauración aislada, la integridad gzip, `PRAGMA integrity_check`, el inventario de tablas y los conteos. Describe AES-256-CBC + PBKDF2 + gzip e indica que un restaurador anterior AES-256-GCM/scrypt no es compatible con ese formato.

Por tanto, las evidencias disponibles no deben combinarse como si el manifiesto sintético EV10 validara el respaldo cifrado de producción EV-PG-13/14/15. La verificación de hash del respaldo cifrado y la integridad del SQLite obtenido tras descifrado/descompresión son comprobaciones diferentes.

## 5. Archivo cifrado y archivo SQLite utilizable

El archivo cifrado es un contenedor protegido; el migrador no implementa descifrado ni descompresión. El formato que describe EV14 requiere procesar el cifrado AES-256-CBC con PBKDF2 y luego el contenido gzip, siguiendo el procedimiento autorizado correspondiente. No debe aplicarse un restaurador de otro formato criptográfico.

Para que `pruebas/migracion/sqlite_a_postgresql.js` pueda leer el origen, necesita una ruta explícita a un archivo SQLite ya utilizable. El archivo debe poder abrirse con `node:sqlite`, superar `PRAGMA integrity_check` y contener la tabla `reservaciones` con las columnas que el script exige. El migrador abre la base en modo `readOnly`.

Este requisito no significa que el respaldo cifrado ya haya sido restaurado. Esa restauración e inspección siguen pendientes según EV14.

## 6. Estado y alcance del migrador SQLite a PostgreSQL

El archivo [sqlite_a_postgresql.js](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/migracion/sqlite_a_postgresql.js) exige `--source=RUTA`. En modo de simulación no lleva `--execute`; para ejecución real exige, además, `SINAC_MIGRATION_AUTHORIZED=1`, `--confirm-source` coincidente con la ruta resuelta y `--confirm-target` igual al nombre de base devuelto por PostgreSQL. La conexión se configura mediante `DATABASE_URL` o las variables `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` y `DB_PASSWORD`; la configuración contempla TLS verificado según el modo de conexión.

El migrador valida la integridad SQLite, la presencia de columnas, los códigos de reserva, campos requeridos, cantidad de visitantes, monto y fecha `created_at`. Detecta conflictos por `codigo_reserva`: si el código ya existe con contenido equivalente, no vuelve a insertarlo; si difiere, aborta la transacción. La escritura usa `BEGIN`, `COMMIT` y `ROLLBACK` ante errores dentro de la transacción.

El alcance efectivo es únicamente la tabla `reservaciones` y estas columnas: `id`, `codigo_reserva`, `parque_id`, `nombre_visitante`, `email_visitante`, `telefono_visitante`, `cantidad_visitantes`, `fecha_visita`, `monto_total`, `estado` y `created_at`. El DDL [001_reservaciones_postgresql.sql](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/database/migrations/001_reservaciones_postgresql.sql) crea solamente esa tabla. El migrador define también el DDL dentro de su código; no carga automáticamente el archivo SQL anterior.

## 7. Alcance: reservaciones frente a las nueve tablas

El esquema original de [database/schema.sql](./database/schema.sql) contiene nueve tablas:

1. `areas_conservacion`
2. `parques_nacionales`
3. `servicios`
4. `atractivos`
5. `parque_servicios`
6. `parque_atractivos`
7. `reservaciones`
8. `usuarios`
9. `noticias`

El migrador no descubre, valida ni migra las ocho tablas distintas de `reservaciones`. El hecho de que el código de aplicación actualmente use principalmente reservas no prueba que las demás tablas estén vacías en producción. EV-PG-17 informa cero reservaciones, pero no da conteos para las demás entidades.

Antes de calificar el trabajo como migración integral, se debe aprobar el alcance: migrar solo reservaciones con justificación documentada, o ampliar el diseño para las demás tablas con información que deba preservarse.

## 8. Resultados de las pruebas sintéticas

Las evidencias de la rama remota describen ensayos en bases PostgreSQL locales aisladas, no en Laravel Cloud:

- **EV04**: prueba sintética de migración de dos reservaciones. Se clasifica como validación de laboratorio y no como migración productiva.
- **EV05**, [EV05_resultado_rollback.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/EV05_resultado_rollback.json): usa una fuente sintética de dos filas y provoca un conflicto por código existente con datos distintos. La evidencia reporta código de salida 1, rollback aplicado y conteo/códigos del destino iguales antes y después; declara que no demuestra rollback de producción.
- **EV15**, [EV15_dry_run_final_laboratorio.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/EV15_dry_run_final_laboratorio.json): informa un dry run en PostgreSQL local aislado con origen de cero reservas y cero escrituras; también registra un ensayo con cero filas procesadas. La evidencia marca el resultado como aprobado en laboratorio y no aprobado para producción.
- [ultimo_resultado_migracion.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/migracion/evidencias/ultimo_resultado_migracion.json) también muestra `sourceCount: 0` y destino sin cambio de seis a seis. Un dry run con cero filas no prueba transferencia de datos reales.

Las pruebas sintéticas son útiles para revisar validaciones, conflicto y transacción. No verifican una transferencia desde el respaldo productivo cifrado ni acreditan conteos de producción.

## 9. Estado de PostgreSQL en Laravel Cloud

Las evidencias proporcionadas para esta documentación reportan:

- **EV-PG-18 y EV-PG-20**: clúster PostgreSQL disponible y verificado.
- **EV-PG-21**: evidencia de creación de una base PostgreSQL para producción.

Estos códigos se conservan tal como fueron suministrados. No se inspeccionaron los archivos originales del ZIP ni se abrió una conexión a Laravel Cloud para corroborarlos. La base de **staging/laboratorio** que aparece en los ensayos del migrador no debe confundirse con la base de producción descrita por EV-PG-21.

Según la aclaración recibida, EV-PG-18 y EV-PG-20 reportan un clúster `web_sinac` disponible y EV-PG-21 reporta la creación del recurso PostgreSQL `sinac_produccion`. Este recurso es diferente de la base utilizada en las pruebas locales sobre `127.0.0.1:15432`. Sigue pendiente confirmar exactamente a qué entorno de Laravel Cloud está vinculado `sinac_produccion` y no existe evidencia suficiente de que el backend productivo esté conectado a esa base.

Existe una discrepancia documental: el [checklist_migracion_cloud.json](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/migracion/evidencias/checklist_migracion_cloud.json) anterior mantiene `productionDatabaseProvisioned: PENDIENTE`, mientras EV-PG-21 reporta creación de una base PostgreSQL para producción. Se requiere conciliar ambas evidencias y actualizar el estado del checklist con el alcance, entorno y fecha que respalde EV-PG-21. Hasta entonces, la existencia documentada de una base no equivale a confirmar que el backend esté conectado a ella, que su esquema esté listo o que haya recibido datos.

## 10. Riesgos y limitaciones identificados

- No se ha acreditado en estas evidencias que el respaldo productivo cifrado haya sido restaurado y abierto como SQLite.
- La compatibilidad del método de restauración debe alinearse con el formato declarado en EV14; el restaurador GCM/scrypt no corresponde al formato CBC/PBKDF2 allí indicado.
- Un hash coincidente del contenedor cifrado no sustituye `integrity_check` y validación del contenido restaurado.
- El conteo cero de `reservaciones` no permite inferir que el resto de las tablas estén vacías.
- El migrador cubre solo `reservaciones`, no las nueve tablas del esquema original.
- El dry run con cero filas no acredita transferencia de datos.
- La comprobación de conflicto se centra en códigos coincidentes y campos seleccionados; no es una comparación integral de todo el origen contra todo el destino.
- El rollback demostrado es de una prueba sintética local, no un procedimiento probado de reversión en producción.
- El checklist antiguo y EV-PG-21 presentan estados distintos sobre la provisión de la base productiva.
- La creación de la base no demuestra configuración del backend, despliegue, esquema, permisos, conectividad ni migración de datos.

## Aclaraciones recibidas de Tatiana

Esta sección registra información comunicada y la separa de la evidencia primaria que todavía falta validar. La información comunicada no cambia por sí sola los estados pendientes ni constituye autorización de ejecución.

### Respaldo SQLite

- **Información comunicada:** EV-PG-13, EV-PG-14 y EV-PG-15 documentan la descarga de un respaldo identificado como productivo, su almacenamiento en Google Drive y una verificación SHA-256.
- **Evidencia primaria pendiente:** procedencia exacta, entorno, fecha y hora exactas, responsable, nombre del archivo, relación entre el original y la copia de Drive mediante el hash completo, SHA-256 completo y manifiesto original.
- **Validación pendiente:** comprobar que el respaldo original siga disponible y sin modificaciones. EV-PG-17 reporta cero reservaciones, pero falta confirmar fecha, hora y entorno exactos y repetir el conteo.
- **Clasificación:** PARCIALMENTE DOCUMENTADO; no equivale a validación completa.

### Descifrado y restauración

- **Información comunicada:** las pruebas de laboratorio PostgreSQL utilizaron AES-256-GCM y scrypt. El manifiesto EV14 del repositorio describe AES-256-CBC, PBKDF2 y gzip para el respaldo SQLite.
- **Evidencia primaria pendiente:** no está confirmado que el archivo real de EV-PG-13 corresponda al formato descrito por EV14.
- **Validación pendiente:** no hay evidencia concluyente de que el respaldo SQLite productivo haya sido descifrado y restaurado correctamente; tampoco hay resultado productivo confirmado de `PRAGMA integrity_check`, inventario o conteos de las nueve tablas.
- **Dependencia comunicada:** la restauración debe coordinarse con Royner.

### PostgreSQL en Laravel Cloud

- **Información comunicada:** EV-PG-18 y EV-PG-20 reportan un clúster `web_sinac` disponible. EV-PG-21 reporta la creación del recurso PostgreSQL `sinac_produccion`.
- **Diferencia de entornos:** `sinac_produccion` es diferente de la base utilizada en las pruebas locales sobre `127.0.0.1:15432`.
- **Validación pendiente:** confirmar exactamente a qué entorno de Laravel Cloud está vinculado el recurso y demostrar que el backend productivo está conectado a esa base.
- **Estado documental:** el checklist debe conservar su estado pendiente hasta conciliar EV-PG-21 y completar las verificaciones necesarias.

### Alcance de la migración

- **Hecho técnico:** el migrador revisado contempla únicamente `reservaciones`.
- **Referencia de alcance:** el esquema original contiene nueve tablas.
- **Validación pendiente:** no existe una decisión formal que limite definitivamente el alcance a una tabla; tampoco se ha confirmado mediante inventario productivo si las otras ocho tablas contienen datos que deban conservarse.
- **Resultado de revisión:** no se identificó otro migrador completo para las otras ocho tablas.
- **Dependencia:** la aprobación del alcance queda pendiente del equipo.

### Pruebas y persistencia

- **EV04:** migración sintética de dos reservaciones.
- **EV05:** conflicto y rollback sintético en laboratorio.
- **Validación pendiente:** no se confirmó una prueba del migrador con una copia restaurada y autorizada de la base productiva ni un DRY_RUN con datos productivos.
- **Antecedente de staging:** el IV Entregable contiene un antecedente de persistencia de una reservación después de un redeploy en staging. Esta evidencia no debe presentarse como prueba de producción.
- **Validación pendiente:** no se confirmó una prueba de migración y persistencia posterior a redeploy en producción.

### Responsabilidades comunicadas

- **Camila:** auditoría, documentación, matrices, conciliación y preparación de controles.
- **Tatiana:** apoyo en Laravel Cloud, configuración PostgreSQL y conciliación de evidencias.
- **Royner:** revisión del respaldo original, cifrado, restauración e integridad.
- **Equipo:** acuerdo formal del alcance de migración.

## Variables necesarias para la configuración de producción

Esta sección resume la configuración definida en el análisis estático de `server/db.js`, `server/index.js`, `.env.example`, `package.json` y `pruebas/migracion/sqlite_a_postgresql.js`, tomando como referencia técnica `origin/integracion/prueba-main-v-entregable`. No demuestra qué variables están activas actualmente en Laravel Cloud y no incluye valores secretos, contraseñas, tokens ni cadenas de conexión reales.

### Variables del backend

El backend utiliza PostgreSQL en la referencia técnica revisada. `DATABASE_URL` tiene prioridad sobre las variables `DB_*`. Si no existe `DATABASE_URL`, el backend utiliza la configuración alternativa mediante `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` y `DB_PASSWORD`.

| Variable | Propósito | Archivo donde se utiliza | Obligatoria u opcional | Valor predeterminado cuando exista | Confirmación pendiente para Laravel Cloud |
|---|---|---|---|---|---|
| `DATABASE_URL` | Cadena de conexión PostgreSQL con host, puerto, base y usuario. Tiene prioridad sobre `DB_*`. | `server/db.js`, `.env.example` | Opcional si se configura `DB_*`; preferida para PostgreSQL remoto. | Puerto `5432` si no se incluye en la URL. | Confirmar que apunte al recurso y entorno PostgreSQL aprobados. |
| `DB_HOST` | Host de PostgreSQL cuando no se utiliza `DATABASE_URL`. | `server/db.js`, `.env.example` | Obligatoria en la alternativa `DB_*`. | El código contiene `127.0.0.1` como respaldo, pero la validación exige la variable cuando no existe `DATABASE_URL`. | Confirmar host productivo y que no corresponda a laboratorio o staging. |
| `DB_PORT` | Puerto de PostgreSQL. | `server/db.js`, `.env.example` | Opcional para el backend cuando se usa `DB_*`; requerido por el migrador en su alternativa `DB_*`. | Backend: `5432`. | Confirmar el puerto del destino PostgreSQL aprobado. |
| `DB_DATABASE` | Nombre de la base PostgreSQL. | `server/db.js`, `.env.example` | Obligatoria en la alternativa `DB_*`. | Ninguno. | Confirmar que corresponda a la base productiva aprobada. |
| `DB_USERNAME` | Usuario de conexión PostgreSQL. | `server/db.js`, `.env.example` | Obligatoria en la alternativa `DB_*`. | Ninguno. | Confirmar usuario y permisos, sin documentar el valor secreto. |
| `DB_PASSWORD` | Contraseña de conexión PostgreSQL. | `server/db.js`, `.env.example` | Obligatoria en la alternativa `DB_*`. | Ninguno. | Confirmar administración mediante el gestor de secretos aprobado; no registrar el valor. |
| `PORT` | Puerto HTTP en el que escucha el backend Express. | `server/index.js`, `package.json` | Opcional. | `3001`. | Confirmar el puerto esperado por Laravel Cloud y el mecanismo de despliegue. |

### Variables del migrador

El migrador utiliza SQLite como origen de lectura mediante `--source=RUTA_EXPLICITA` y PostgreSQL como destino de consulta o migración. Estas variables y confirmaciones no deben confundirse con la configuración operativa normal del backend.

| Variable | Propósito | Archivo donde se utiliza | Obligatoria u opcional | Valor predeterminado cuando exista | Confirmación pendiente para Laravel Cloud |
|---|---|---|---|---|---|
| `SINAC_MIGRATION_AUTHORIZED` | Habilita la autorización explícita del modo real del migrador cuando vale `1`. | `pruebas/migracion/sqlite_a_postgresql.js`, `.env.example` | Solo necesaria para el modo real; no debe activarse para DRY_RUN. | `.env.example`: `0`. | Confirmar que permanezca desactivada hasta contar con autorización formal de migración. |

El migrador también utiliza los parámetros de línea de comandos `--source`, `--execute`, `--confirm-source` y `--confirm-target`. No son variables de entorno y no deben incluirse en la configuración normal del backend.

### Seguridad y TLS

| Variable | Propósito | Archivo donde se utiliza | Obligatoria u opcional | Valor predeterminado cuando exista | Confirmación pendiente para Laravel Cloud |
|---|---|---|---|---|---|
| `PGSSLMODE` | Controla el uso de TLS cuando se configuran variables `DB_*`. | `server/db.js`, `pruebas/migracion/sqlite_a_postgresql.js`, `.env.example` | Opcional. | `.env.example`: `disable` para laboratorio local. | Confirmar TLS verificado en producción; no trasladar el valor de laboratorio sin revisión. |
| `ADMIN_TOKEN` | Protege los endpoints administrativos y es requerido durante el inicio del backend. | `server/index.js`, `.env.example` | Obligatoria para iniciar el backend. | Ninguno. | Confirmar almacenamiento, rotación y configuración mediante el gestor de secretos aprobado, sin exponer el valor. |

Con `DATABASE_URL`, el backend y el migrador configuran TLS con verificación del certificado y SNI del hostname. Con `DB_*`, el comportamiento depende de `PGSSLMODE` y de si el host es local o remoto. La política efectiva de producción debe confirmarse antes de configurar Laravel Cloud.

### Configuración que debe confirmar Tatiana

Antes de configurar Laravel Cloud se debe confirmar con Tatiana, sin compartir secretos:

- Si se utilizará `DATABASE_URL` o la alternativa `DB_*`.
- Que el destino sea exactamente el recurso PostgreSQL aprobado y no la instancia local de laboratorio.
- Host, puerto, nombre de base y usuario del entorno correcto.
- Política TLS, certificado, hostname y SNI requeridos.
- Que no existan variables residuales apuntando a otro entorno.
- Administración y rotación de `ADMIN_TOKEN`.
- Puerto HTTP esperado para `PORT`.
- Que `SINAC_MIGRATION_AUTHORIZED` permanezca desactivada hasta una autorización formal.
- Commit o release desplegado y método autorizado de redeploy y rollback.

La configuración definida en el código no demuestra que Laravel Cloud tenga estas variables activas. En este momento no se conoce la configuración efectiva de producción.

## 11. Procedimiento propuesto para preparar la migración

1. Conciliar EV-PG-21 con `productionDatabaseProvisioned: PENDIENTE` del checklist, identificando de forma inequívoca producción y staging.
2. Confirmar con el responsable autorizado el origen del respaldo, la fecha/hora de corte y la cadena de custodia.
3. Verificar el hash cifrado contra el manifiesto y conservar intacta la copia original.
4. Solicitar o aplicar, mediante procedimiento autorizado y compatible, el descifrado y la descompresión a una copia aislada; no sobrescribir el respaldo cifrado.
5. Sobre la copia resultante, documentar hash y tamaño; ejecutar la validación aprobada de SQLite, registrar `integrity_check`, inventario de tablas y conteos por tabla, incluyendo códigos únicos y máximo `id` de reservas.
6. Confirmar el alcance: `reservaciones` solamente o las tablas adicionales que deban preservarse.
7. Verificar que el destino PostgreSQL identificado corresponde al entorno aprobado; mantener separada cualquier instancia de staging/laboratorio.
8. Ejecutar primero el dry run contra la copia aprobada y revisar el reporte; resolver cualquier divergencia antes de solicitar autorización de corte.
9. Solo tras autorizaciones, ventana, bloqueo de escrituras y respaldos aprobados, coordinar la ejecución y las comprobaciones posteriores descritas en el [plan de migración para Laravel Cloud](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/evidencias_v_entregable_codex/PLAN_MIGRACION_PRODUCCION_LARAVEL_CLOUD.md).
10. Registrar por separado resultados productivos y de laboratorio. No reutilizar como evidencia productiva los resultados EV04, EV05, EV10 o EV15.

Este procedimiento es una propuesta de preparación; no implica que ninguna de estas operaciones se haya ejecutado como parte de este documento.

## 12. Actividades pendientes de autorización o confirmación

- Confirmar la conciliación documental entre el checklist antiguo y EV-PG-21.
- Identificar y confirmar el entorno de la base creada en EV-PG-21, sin confundirlo con staging.
- Obtener confirmación autorizada del origen y corte del respaldo asociado a EV-PG-13/14/15.
- Recuperar el SHA-256 completo y el manifiesto original; confirmar el nombre del archivo, responsable, fecha/hora y relación entre el original y la copia de Drive.
- Confirmar que el respaldo original siga disponible y sin modificaciones.
- Repetir el conteo de EV-PG-17 y confirmar su fecha, hora y entorno.
- Coordinar con Royner el descifrado, la restauración aislada compatible y la verificación del SQLite resultante; EV14 mantiene estas comprobaciones pendientes.
- Obtener el resultado productivo de `PRAGMA integrity_check`, el inventario y los conteos de las nueve tablas.
- Aprobar formalmente el alcance de datos a migrar.
- Confirmar el destino PostgreSQL y la configuración operativa del backend sin divulgar credenciales ni secretos.
- Conciliar con Tatiana EV-PG-18, EV-PG-20 y EV-PG-21, incluyendo la vinculación de `sinac_produccion` con el entorno correcto de Laravel Cloud.
- Confirmar que no se presenta el antecedente de persistencia en staging como evidencia productiva.
- Aprobar ventana de mantenimiento, pausa de escrituras, responsables y procedimiento de preservación de reservas posteriores al corte.
- Definir evidencia de validación posterior y criterios de aceptación/reversión.
- Completar el checklist productivo con evidencia actualizada. El estado del checklist remoto actualmente es `NO_APROBADO`.

## 13. Inventario de evidencias disponibles

| Código o archivo | Contenido reportado | Clasificación y alcance |
|---|---|---|
| **EV-PG-13** | Descarga de respaldo SQLite cifrado, 16.416 bytes, hash coincidente. | Evidencia reportada por el ZIP de Tatiana; no prueba por sí sola restauración ni integridad del SQLite interno. |
| **EV-PG-14** | Copia del respaldo en Google Drive. | Evidencia reportada por el ZIP; ubicación de copia, no validación del contenido. |
| **EV-PG-15** | Verificación SHA-256. | Evidencia reportada por el ZIP; asociar el hash al archivo exacto y al manifiesto correspondiente. |
| **EV-PG-17** | Conteo de cero reservaciones en SQLite de producción. | Evidencia reportada por el ZIP; alcance limitado a reservas. No informa el estado de las otras tablas. |
| **EV-PG-18 y EV-PG-20** | Clúster PostgreSQL disponible y verificado. | Evidencias reportadas por el ZIP; no confundir disponibilidad del clúster con migración de datos. |
| **EV-PG-21** | Creación de una base PostgreSQL para producción. | Evidencia reportada por el ZIP; pendiente conciliar con el checklist anterior. No equivale a migración realizada. |
| **EV04** | Migración sintética de dos reservaciones. | Prueba de laboratorio; no productiva. |
| **EV05** | Conflicto sintético y rollback. | Prueba de laboratorio; no demuestra reversión productiva. |
| **EV10** | Procedencia de una SQLite sintética de dos reservas. | Manifiesto de laboratorio con `productionExecution: false`. |
| **EV14** | Hash cifrado coincidente para `.sqlite.gz.enc`; restauración/integridad/conteos pendientes. | Evidencia técnica de respaldo aún no restaurado según su propio estado. Distinta de EV-PG-14 por código y contexto. |
| **EV15** | Dry run y ensayo en PostgreSQL local aislado, origen con cero reservas. | Laboratorio; expresamente no aprobado para producción. |
| `ultimo_resultado_migracion.json` | Dry run con cero filas en origen y destino con seis registros antes y después. | Resultado de laboratorio; cero inserciones. |
| `checklist_migracion_cloud.json` | Estado previo de preparación de Cloud, con provisión de DB productiva pendiente y aprobación no otorgada. | Documento pendiente de conciliación con EV-PG-21. |
| `PLAN_MIGRACION_PRODUCCION_LARAVEL_CLOUD.md` | Secuencia propuesta de preparación, corte, validación y reversión. | Plan; no es prueba de ejecución. |
| `database/schema.sql` | Nueve definiciones de tablas del esquema SQLite. | Referencia de alcance; el migrador actual no las migra todas. |
| `pruebas/migracion/sqlite_a_postgresql.js` | Importador de datos para `reservaciones`. | Herramienta revisada en la rama remota; su ensayo reportado fue de laboratorio. |
| `database/migrations/001_reservaciones_postgresql.sql` | DDL PostgreSQL de la tabla `reservaciones`. | Esquema de una tabla; no ejecutado como parte de este aporte. |

## Conclusión

La documentación disponible presenta respaldo cifrado con hash reportado, un conteo de cero reservaciones productivas, pruebas sintéticas del migrador y evidencia reportada de disponibilidad/creación de recursos PostgreSQL. Sin embargo, no se debe afirmar que el respaldo cifrado ya fue restaurado, que todas las tablas estén vacías, que el backend esté operando contra la base productiva ni que la migración productiva se haya realizado.

El siguiente hito documental es conciliar EV-PG-21 con el checklist antiguo y obtener una copia SQLite utilizable cuya procedencia, integridad, inventario y conteos estén verificados. El alcance actual del migrador sigue limitado a `reservaciones`.

## Documentos relacionados

- [Matriz preliminar de equivalencias SQLite → PostgreSQL](./MATRIZ_EQUIVALENCIAS_SQLITE_POSTGRESQL_PRELIMINAR.md)

## Trazabilidad de la revisión

- **Rama examinada:** `origin/integracion/prueba-main-v-entregable`.
- **Identificador completo del commit revisado:** `9942cf2550fde58392e570ab3e6b5c9b1aab5894`.
- El análisis documental se basa en esa versión del repositorio.
