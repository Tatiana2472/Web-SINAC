# Procedimiento preliminar de DRY_RUN para migración SQLite → PostgreSQL

**Estado:** PRELIMINAR. Este documento describe cómo preparar y revisar una futura simulación. No registra una ejecución realizada, no aprueba una migración y no autoriza cambios en producción.

**Referencia técnica:** `origin/integracion/prueba-main-v-entregable`, archivo `pruebas/migracion/sqlite_a_postgresql.js`.

## 1. Objetivo y alcance del procedimiento

El objetivo es preparar una futura ejecución controlada del modo `DRY_RUN` del migrador de SQLite a PostgreSQL y revisar su resultado antes de solicitar cualquier autorización de migración productiva.

El procedimiento cubre la validación de una copia SQLite autorizada, la lectura de un destino PostgreSQL aprobado, la comparación de la tabla `reservaciones` y la conservación del reporte generado.

El DRY_RUN requiere una conexión de lectura a PostgreSQL. No inserta, actualiza ni crea tablas en PostgreSQL. Sí genera un archivo JSON local de resultados.

El migrador solo contempla la tabla `reservaciones`. No valida ni migra de forma completa las nueve tablas del esquema original. Un resultado satisfactorio tampoco demuestra que la migración productiva haya sido realizada ni sustituye la autorización de producción.

## 2. Requisitos previos del archivo SQLite

Antes de preparar la simulación, debe existir una copia autorizada y aislada del respaldo SQLite. El archivo debe:

- Tener una ruta explícita; el migrador no selecciona automáticamente una SQLite del repositorio.
- Existir y poder abrirse mediante `node:sqlite`.
- Poder abrirse en modo de solo lectura.
- Contener la tabla `reservaciones`.
- Contener las columnas requeridas: `id`, `codigo_reserva`, `parque_id`, `nombre_visitante`, `email_visitante`, `telefono_visitante`, `cantidad_visitantes`, `fecha_visita`, `monto_total`, `estado` y `created_at`.
- Ser una copia restaurada y utilizable si el respaldo original está cifrado o comprimido.
- No contener cambios realizados para la simulación.

El migrador no descifra ni descomprime respaldos. El respaldo cifrado original y la copia SQLite utilizable deben identificarse por separado.

No deben incluirse en este documento nombres, correos, teléfonos, contraseñas, tokens ni otros datos personales. Los reportes deben conservar únicamente la información técnica necesaria.

## 3. Identificación y verificación del respaldo

Antes de la simulación se debe documentar, sin registrar secretos:

| Campo | Estado o valor |
|---|---|
| Identificación del respaldo SQLite |  |
| Ruta de la copia aislada utilizada |  |
| Procedencia |  |
| Fecha y hora de corte |  |
| Tamaño del archivo |  |
| SHA-256 del archivo SQLite |  |
| Responsable de la obtención |  |
| Entorno de clasificación | PENDIENTE — Laboratorio / Staging / Producción |
| Estado de verificación | PENDIENTE |

El SHA-256 del archivo SQLite no debe confundirse con el checksum lógico que calcula el migrador sobre las filas. El checksum lógico de filas no equivale al SHA-256 del archivo SQLite.

Si el respaldo procede de producción, debe existir autorización para acceder a él y debe conservarse intacta la copia original. La copia de trabajo debe ser de solo lectura para el migrador.

## 4. Comprobaciones que realiza el migrador sobre SQLite

En modo DRY_RUN, el migrador realiza estas comprobaciones:

1. Verifica que se haya indicado `--source=RUTA_EXPLICITA`.
2. Comprueba que exista el archivo SQLite.
3. Abre la base con `readOnly: true`.
4. Ejecuta `PRAGMA integrity_check;` y exige el resultado `ok`.
5. Consulta `PRAGMA table_info(reservaciones);`.
6. Comprueba la existencia de las once columnas requeridas.
7. Lee las filas de `reservaciones` ordenadas por `id`.
8. Detecta códigos de reserva vacíos o duplicados.
9. Detecta nombre, correo o fecha de visita vacíos.
10. Comprueba que `cantidad_visitantes` sea un entero entre 1 y 100.
11. Comprueba que `monto_total` sea numérico, finito y no negativo.
12. Comprueba que `created_at` sea una fecha válida.
13. Calcula la cantidad total de filas y la cantidad de códigos únicos.
14. Calcula un checksum SHA-256 lógico de las filas leídas.

Estas comprobaciones se limitan a `reservaciones`. No constituyen una inspección completa del catálogo, restricciones o datos de las otras ocho tablas.

## 5. Requisitos de conexión y verificaciones de PostgreSQL

El DRY_RUN necesita conectarse a PostgreSQL para consultar el destino. La configuración puede provenir de `DATABASE_URL` o de las variables `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME` y `DB_PASSWORD`. Los valores sensibles deben administrarse fuera de este documento y del repositorio.

Antes de conectar, se debe verificar que el destino PostgreSQL sea el entorno correcto, aprobado y separado de cualquier base de laboratorio o staging. La existencia de una conexión válida no demuestra que el destino sea producción.

El migrador consulta:

- El nombre de la base actual mediante `current_database()`.
- La dirección del servidor mediante `inet_server_addr()`.
- La existencia de `public.reservaciones`.
- El conteo de filas del destino cuando la tabla existe.
- Las filas del destino cuyos códigos coinciden con los códigos del origen.
- La existencia de códigos duplicados en PostgreSQL.

La configuración contempla TLS verificado según el modo de conexión. La revisión debe conservar la identificación técnica del destino, pero nunca contraseñas, tokens ni URLs con secretos.

## 6. Comparaciones y validaciones de reservaciones

Cuando `public.reservaciones` existe, el DRY_RUN consulta las filas cuyos `codigo_reserva` aparecen en el origen y compara estos valores:

- `parque_id`.
- `nombre_visitante`.
- `email_visitante`.
- `telefono_visitante`.
- `cantidad_visitantes`.
- `fecha_visita`.
- `monto_total`.
- `estado`.
- `created_at`, normalizado a formato ISO cuando corresponde.

El campo `id` no forma parte de la función de igualdad de contenido utilizada para detectar conflictos. El procedimiento debe dejar esta limitación registrada cuando se interprete el resultado.

El migrador también obtiene conteos del destino y revisa si PostgreSQL contiene códigos duplicados. Sin embargo, el DRY_RUN no sustituye una conciliación completa de todos los registros, todas las tablas, las claves foráneas, las restricciones ni las secuencias.

## 7. Ejecución futura del DRY_RUN

La futura simulación debe prepararse en una estación autorizada, con una copia SQLite aprobada y un destino PostgreSQL previamente confirmado.

La forma general de invocar el modo simulación es indicar la ruta explícita del archivo y omitir `--execute`:

```text
node pruebas/migracion/sqlite_a_postgresql.js --source=RUTA_DE_COPIA_SQLITE_AUTORIZADA
```

La ruta anterior es un ejemplo de formato. No debe reemplazarse ni ejecutarse hasta contar con autorización, una copia válida, variables de conexión administradas de forma segura y confirmación del destino.

El DRY_RUN:

- Lee la copia SQLite en modo de solo lectura.
- Abre una conexión de lectura a PostgreSQL.
- No inserta datos.
- No actualiza datos.
- No crea tablas.
- No ejecuta la migración real.
- Genera un reporte JSON local en `pruebas/migracion/evidencias/ultimo_resultado_migracion.json`.

La generación del reporte JSON es una escritura local en el filesystem de evidencias. No es una escritura en PostgreSQL.

### Precauciones contra la ejecución accidental del modo real

- No agregar `--execute` durante la simulación.
- Revisar los argumentos completos antes de iniciar el proceso.
- No utilizar una copia SQLite ubicada dentro del directorio `database/` como origen de una ejecución real.
- No configurar `SINAC_MIGRATION_AUTHORIZED=1` para un DRY_RUN.
- No proporcionar `--confirm-source` ni `--confirm-target` como parte de una simulación.
- Confirmar visualmente que el modo esperado sea `DRY_RUN` antes de continuar.
- Verificar que la conexión apunte al entorno PostgreSQL correcto y autorizado.
- No copiar contraseñas, tokens ni URLs con credenciales en comandos, capturas o reportes.

## 8. Interpretación del reporte JSON generado

El reporte JSON contiene, entre otros, estos campos:

| Campo | Interpretación |
|---|---|
| `timestamp` | Momento en que se generó el reporte. |
| `mode` | Debe indicar `DRY_RUN` para una simulación. |
| `sourceDbPath` | Ruta utilizada para la copia SQLite. |
| `sourceCount` | Cantidad de filas leídas de `reservaciones`. |
| `uniqueSourceCodes` | Cantidad de códigos únicos detectados en el origen. |
| `integrityCheck` | Resultado de la integridad SQLite. |
| `sourceRowsChecksumSha256` | Checksum lógico de las filas leídas; no es el SHA-256 del archivo SQLite. |
| `errors` | Errores registrados durante las validaciones. |
| `targetCountBefore` | Conteo observado en PostgreSQL si la tabla existe. |
| `targetCountAfter` | Conteo observado después de las consultas del modo simulación. |
| `migratedOrUpdated` | No representa una migración realizada en DRY_RUN. |
| `conflicts` | Conflictos de contenido detectados para códigos coincidentes. |

Un reporte no debe interpretarse como aprobación automática. Debe revisarse el entorno, la procedencia del origen, los conteos, los conflictos y las limitaciones del procedimiento.

## 9. Evidencias que deben conservarse

Para documentar una futura simulación se recomienda conservar:

- Identificación del commit o versión del migrador revisado.
- Identificación del archivo SQLite y su SHA-256.
- Procedencia, fecha de corte y cadena de custodia del respaldo.
- Resultado de `PRAGMA integrity_check`.
- Inventario de columnas de `reservaciones`.
- Conteo de filas y códigos únicos del origen.
- Checksum lógico generado por el migrador.
- Identificación del destino PostgreSQL, sin credenciales.
- Evidencia de que el destino fue verificado como el entorno correcto.
- Comando utilizado, ocultando cualquier secreto y sin incluir credenciales.
- Salida de consola sin datos personales ni secretos.
- Archivo `ultimo_resultado_migracion.json`.
- Lista de errores, conflictos y decisiones tomadas.
- Clasificación expresa: laboratorio, staging o producción.
- Responsable de la revisión y estado: `PENDIENTE` hasta aprobación formal.

Las pruebas de laboratorio deben conservarse separadas de cualquier evidencia productiva.

## 10. Condiciones para considerar el resultado satisfactorio

Un DRY_RUN podría considerarse técnicamente satisfactorio para solicitar una revisión posterior si, como mínimo:

- El archivo SQLite autorizado existe y puede abrirse en solo lectura.
- `PRAGMA integrity_check` devuelve `ok`.
- La tabla `reservaciones` y sus columnas requeridas están presentes.
- No existen filas inválidas según las reglas del migrador.
- No existen códigos duplicados en el origen.
- La conexión de lectura a PostgreSQL funciona.
- Se confirmó que PostgreSQL es el destino correcto y aprobado para la revisión.
- No existen conflictos de contenido sin resolver.
- Si el migrador detecta un conflicto para un mismo código de reserva con contenido diferente, el resultado debe clasificarse como `NO-GO`.
- El conflicto debe investigarse, resolverse y documentarse antes de repetir el DRY_RUN.
- No existen códigos duplicados en el destino según la comprobación realizada.
- El reporte JSON se generó y fue conservado.
- El resultado fue clasificado correctamente como laboratorio, staging o producción.

Estas condiciones no significan que la migración productiva esté aprobada o realizada. La decisión debe permanecer `PENDIENTE` hasta completar las autorizaciones y validaciones del plan de migración.

## 11. Limitaciones conocidas

- Solo se contempla la tabla `reservaciones`.
- No se valida la migración completa de las nueve tablas del esquema original.
- El DRY_RUN requiere conexión de lectura a PostgreSQL.
- El DRY_RUN no inserta, actualiza ni crea tablas en PostgreSQL.
- El DRY_RUN sí genera un archivo JSON local.
- El checksum lógico de filas no equivale al SHA-256 del archivo SQLite.
- La comparación de contenido no incluye el campo `id`.
- La comparación de registros se concentra en códigos del origen que existen o podrían existir en el destino.
- No valida de forma completa claves foráneas, restricciones ni secuencias de todas las tablas.
- No demuestra que el backend publicado utilice PostgreSQL.
- No demuestra que los datos persistan después de un redeploy.
- No prueba la API, la autenticación administrativa ni el monitoreo productivo.
- No prueba el procedimiento de reversión en producción.
- No demuestra que la migración productiva haya sido realizada.
- No sustituye la autorización de producción, la ventana de mantenimiento ni el bloqueo de escrituras.

## 12. Actividades que requieren autorización

Requieren autorización o confirmación previa:

- Acceder al respaldo SQLite productivo.
- Restaurar o descifrar una copia del respaldo.
- Utilizar datos productivos en una estación o ambiente autorizado.
- Confirmar el entorno y la base PostgreSQL de destino.
- Otorgar acceso de lectura a PostgreSQL.
- Ejecutar el DRY_RUN contra un respaldo clasificado como productivo.
- Usar el resultado como requisito para solicitar una migración real.
- Configurar variables de conexión o secretos.
- Ejecutar el modo real con `--execute`.
- Autorizar una ventana de mantenimiento y detener escrituras.
- Ejecutar la migración, el redeploy o una reversión.

La ejecución real, cuando corresponda, exige además las confirmaciones exactas previstas por el migrador, incluyendo la autorización explícita y la confirmación del origen y destino. Este documento no concede ninguna de esas autorizaciones.

## Cierre

Este procedimiento permanece en estado preliminar. No registra resultados, fechas de ejecución ni aprobación de una simulación. Su finalidad es servir como guía de preparación y revisión antes de documentar una futura ejecución autorizada.

## Trazabilidad de la revisión

Rama examinada: `origin/integracion/prueba-main-v-entregable`

Commit técnico revisado:
`9942cf2550fde58392e570ab3e6b5c9b1aab5894`

Este identificador corresponde a la versión técnica del repositorio utilizada como referencia, no a un commit de los documentos locales.
