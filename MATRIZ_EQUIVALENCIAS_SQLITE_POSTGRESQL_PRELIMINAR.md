# Matriz preliminar de equivalencias SQLite → PostgreSQL

**Estado:** PRELIMINAR; no constituye especificación aprobada ni autorización de migración.

## Propósito y alcance

Este documento propone equivalencias iniciales para las nueve tablas definidas en `database/schema.sql`, tomando en cuenta los datos declarados en `database/seed.sql`, el DDL de `database/migrations/001_reservaciones_postgresql.sql` y el comportamiento de `pruebas/migracion/sqlite_a_postgresql.js`.

La fuente de estas matrices es el esquema escrito en el repositorio. No se inspeccionó una copia autorizada de SQLite; por tanto, no se afirma que el catálogo, las restricciones efectivas ni los datos existentes en producción coincidan con estos archivos. Todo dato o comportamiento que requiera esa inspección queda marcado **PENDIENTE**. Los `INSERT` de `seed.sql` describen datos iniciales previstos, pero no demuestran que se hayan aplicado en producción.

En las matrices, “NULL según DDL” indica lo que puede inferirse de `schema.sql`. SQLite utiliza afinidad tipada y sus restricciones efectivas deben verificarse sobre la copia real. En particular, una PK declarada sobre una columna que no sea `INTEGER PRIMARY KEY` puede tener diferencias históricas de comportamiento frente a PostgreSQL; validar nulos y duplicados en el origen es **PENDIENTE**.

## 1. `areas_conservacion`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `TEXT` | `TEXT` | No como PK; verificar comportamiento y valores reales | Ninguno | PK | Preservar identificadores textuales | Nulos, duplicados y formato de IDs: **PENDIENTE** |
| `slug` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Preservar unicidad | Nulos, duplicados y normalización: **PENDIENTE** |
| `abreviatura` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Valores vacíos y duplicados: **PENDIENTE** |
| `nombre_es` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/cadenas vacías: **PENDIENTE** |
| `nombre_en` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/cadenas vacías: **PENDIENTE** |
| `descripcion_es` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` frente a cadena vacía | Distinguir ambos casos: **PENDIENTE** |
| `descripcion_en` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` frente a cadena vacía | Distinguir ambos casos: **PENDIENTE** |
| `headquarters` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `direccion` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `telefono` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar formato textual | **PENDIENTE** |
| `email` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | Nulos y formato: **PENDIENTE** |
| `map_url` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `hero_image` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `hectareas` | `TEXT` | `TEXT` inicialmente | Sí | `NULL` implícito | — | Mantener texto hasta decidir normalización numérica/unidad | Formatos y unidades reales: **PENDIENTE** |
| `parques_count` | `INTEGER` | `INTEGER` | Sí | `0` | — | Preservar enteros; evaluar si es dato derivado o almacenado | Rango y coherencia con parques: **PENDIENTE** |
| `visitantes_anuales` | `TEXT` | `TEXT` inicialmente | Sí | `NULL` implícito | — | Mantener texto hasta conocer formatos/unidades | Contenido y semántica reales: **PENDIENTE** |
| `created_at` | `DATETIME` | `TIMESTAMPTZ` propuesto | Sí | `CURRENT_TIMESTAMP` | — | Convertir según zona horaria acordada | Valores, zona y precisión: **PENDIENTE** |

`seed.sql` contiene un `INSERT OR IGNORE` para esta tabla. Es una definición de datos iniciales, no evidencia de que se encuentren en la base productiva.

## 2. `parques_nacionales`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `TEXT` | `TEXT` | No como PK; validar origen | Ninguno | PK | Preservar IDs textuales | Nulos, duplicados y formato: **PENDIENTE** |
| `area_conservacion_id` | `TEXT` | `TEXT` | Sí | `NULL` implícito | FK → `areas_conservacion(id)`, `ON DELETE CASCADE` | Crear FK solo tras validar datos padre/hijo | Nulos permitidos, huérfanos y cascada requerida: **PENDIENTE** |
| `slug` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Preservar unicidad | Duplicados y normalización: **PENDIENTE** |
| `nombre_es` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/cadenas vacías: **PENDIENTE** |
| `nombre_en` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/cadenas vacías: **PENDIENTE** |
| `descripcion_es` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` y cadenas vacías | **PENDIENTE** |
| `descripcion_en` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` y cadenas vacías | **PENDIENTE** |
| `imagen_url` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `tarifa_nacional` | `REAL` | `NUMERIC(12,2)` propuesto | Sí | `1000.0` | — | Definir precisión, escala y redondeo antes de convertir | Valores, fracciones y rango: **PENDIENTE** |
| `tarifa_extranjero` | `REAL` | `NUMERIC(12,2)` propuesto | Sí | `15.0` | — | Definir escala y política de redondeo | Valores y moneda/unidad: **PENDIENTE** |
| `horario` | `TEXT` | `TEXT` inicialmente | Sí | `'8:00 AM - 4:00 PM'` | — | Mantener texto hasta confirmar si representa horario estructurado | Variantes y zona horaria: **PENDIENTE** |
| `created_at` | `DATETIME` | `TIMESTAMPTZ` propuesto | Sí | `CURRENT_TIMESTAMP` | — | Conversión temporal con política de zona horaria | Valores y zona: **PENDIENTE** |

`seed.sql` declara datos iniciales mediante `INSERT OR IGNORE`. Su presencia no permite inferir datos productivos existentes.

## 3. `servicios`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `INTEGER GENERATED BY DEFAULT AS IDENTITY` | No como PK; validar valores | Ninguno | PK autoincremental | Preservar IDs si se requiere; luego sincronizar secuencia | Nulos, duplicados, rango y máximo ID: **PENDIENTE** |
| `nombre_es` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Revisar collation/normalización de unicidad | Nulos, vacíos y duplicados: **PENDIENTE** |
| `nombre_en` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Revisar collation/normalización de unicidad | Nulos, vacíos y duplicados: **PENDIENTE** |
| `icono` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | Valores reconocidos por la aplicación: **PENDIENTE** |

`seed.sql` declara datos iniciales mediante `INSERT OR IGNORE`; verificar si la tabla existe y qué contiene es **PENDIENTE**.

## 4. `atractivos`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `INTEGER GENERATED BY DEFAULT AS IDENTITY` | No como PK; validar valores | Ninguno | PK autoincremental | Si se preservan IDs, sincronizar secuencia | Nulos, duplicados, rango y máximo ID: **PENDIENTE** |
| `nombre_es` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Revisar collation/normalización | Nulos, vacíos y duplicados: **PENDIENTE** |
| `nombre_en` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Revisar collation/normalización | Nulos, vacíos y duplicados: **PENDIENTE** |
| `icono` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | Valores reconocidos por la aplicación: **PENDIENTE** |

`seed.sql` declara datos iniciales mediante `INSERT OR IGNORE`; no se presume que estén cargados en producción.

## 5. `parque_servicios`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `parque_id` | `TEXT` | `TEXT` | PK compuesta; validar nulabilidad efectiva SQLite | Ninguno | PK compuesta; FK → `parques_nacionales(id) ON DELETE CASCADE` | Crear después de las tablas padre | Nulos y referencias huérfanas: **PENDIENTE** |
| `servicio_id` | `INTEGER` | `INTEGER` | PK compuesta; validar nulabilidad efectiva SQLite | Ninguno | PK compuesta; FK → `servicios(id) ON DELETE CASCADE` | El tipo debe coincidir con `servicios.id` | Nulos y referencias huérfanas: **PENDIENTE** |

`seed.sql` no declara inserciones para esta tabla. Esto no demuestra que la tabla productiva esté vacía.

## 6. `parque_atractivos`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `parque_id` | `TEXT` | `TEXT` | PK compuesta; validar nulabilidad efectiva SQLite | Ninguno | PK compuesta; FK → `parques_nacionales(id) ON DELETE CASCADE` | Crear después de parques | Nulos y referencias huérfanas: **PENDIENTE** |
| `atractivo_id` | `INTEGER` | `INTEGER` | PK compuesta; validar nulabilidad efectiva SQLite | Ninguno | PK compuesta; FK → `atractivos(id) ON DELETE CASCADE` | El tipo debe coincidir con `atractivos.id` | Nulos y referencias huérfanas: **PENDIENTE** |

`seed.sql` no declara inserciones para esta tabla. No se infiere el volumen de datos productivo.

## 7. `reservaciones`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `BIGINT GENERATED BY DEFAULT AS IDENTITY` | No como PK; validar origen | Ninguno | PK autoincremental | Preservar IDs sin colisiones y sincronizar identity al máximo final | Nulos, duplicados, máximo ID y colisiones: **PENDIENTE** |
| `codigo_reserva` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Mantener unicidad | Vacíos, duplicados y normalización: **PENDIENTE** |
| `parque_id` | `TEXT` | `TEXT` | Sí | `NULL` implícito | FK → `parques_nacionales(id)` | El DDL PostgreSQL disponible omite esta FK; decidir si crearla | Huérfanos y nulos: **PENDIENTE** |
| `nombre_visitante` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/cadenas vacías: **PENDIENTE** |
| `email_visitante` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos, vacíos y formato: **PENDIENTE** |
| `telefono_visitante` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar formato textual | **PENDIENTE** |
| `cantidad_visitantes` | `INTEGER` | `INTEGER` | No (`NOT NULL`) | `1` | — | El DDL PostgreSQL añade `CHECK 1..100` | Rango real y valores que excedan el límite: **PENDIENTE** |
| `fecha_visita` | `TEXT` | `DATE` si se confirma ISO; alternativa `TEXT` | No (`NOT NULL`) | Ninguno | — | Definir formato y conversión; el DDL PostgreSQL actual la deja como `TEXT` | Formatos, inválidos y semántica: **PENDIENTE** |
| `monto_total` | `REAL` | `NUMERIC(12,2)` | Sí | `0.0` | — | Definir escala, redondeo y comportamiento ante `NULL` | Valores, precisión y negativos: **PENDIENTE** |
| `estado` | `TEXT` | `TEXT` | Sí | `'Pendiente'` | — | El DDL PostgreSQL añade rechazo de texto vacío | Valores permitidos y vacíos: **PENDIENTE** |
| `created_at` | `DATETIME` | `TIMESTAMPTZ` | Sí | `CURRENT_TIMESTAMP` | — | Normalizar zona horaria antes de conversión | Valores y zona: **PENDIENTE** |

`seed.sql` no declara filas iniciales de reservas. El migrador actual contempla solo esta tabla y sus once columnas; esa cobertura no equivale a migrar el esquema completo.

## 8. `usuarios`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `INTEGER GENERATED BY DEFAULT AS IDENTITY` | No como PK; validar origen | Ninguno | PK autoincremental | Si se preservan IDs, sincronizar secuencia | Nulos, duplicados y máximo ID: **PENDIENTE** |
| `nombre` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/vacíos: **PENDIENTE** |
| `email` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | `UNIQUE` | Revisar normalización y collation | Nulos, vacíos y duplicados: **PENDIENTE** |
| `password_hash` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | No transformar sin conocer algoritmo y procedencia | Validez del hash y si corresponde conservarlo: **PENDIENTE** |
| `rol` | `TEXT` | `TEXT` inicialmente | Sí | `'Administrador'` | — | Considerar catálogo/enum solo tras aprobación | Valores usados por la aplicación: **PENDIENTE** |
| `area_conservacion_id` | `TEXT` | `TEXT` | Sí | `NULL` implícito | FK → `areas_conservacion(id)` | Cargar áreas antes; no añadir cascada no definida | Huérfanos: **PENDIENTE** |
| `created_at` | `DATETIME` | `TIMESTAMPTZ` | Sí | `CURRENT_TIMESTAMP` | — | Conversión según zona horaria aprobada | Valores y zona: **PENDIENTE** |

`seed.sql` contiene un `INSERT OR IGNORE` de ejemplo para un usuario. El valor de `password_hash` debe tratarse como dato de ejemplo hasta que se confirme su validez; no asumir que representa una cuenta real.

## 9. `noticias`

| Columna SQLite | Tipo SQLite | Tipo PostgreSQL propuesto | ¿Admite NULL? según DDL | Valor por defecto | Clave | Conversión o adaptación necesaria | Validación pendiente |
|---|---|---|---|---|---|---|---|
| `id` | `INTEGER` | `INTEGER GENERATED BY DEFAULT AS IDENTITY` | No como PK; validar origen | Ninguno | PK autoincremental | Si se preservan IDs, sincronizar secuencia | Nulos, duplicados y máximo ID: **PENDIENTE** |
| `titulo_es` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/vacíos: **PENDIENTE** |
| `titulo_en` | `TEXT` | `TEXT` | No (`NOT NULL`) | Ninguno | — | Sin conversión prevista | Nulos/vacíos: **PENDIENTE** |
| `resumen_es` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` frente a vacío | **PENDIENTE** |
| `resumen_en` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar `NULL` frente a vacío | **PENDIENTE** |
| `contenido_es` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar contenido íntegro y codificación | **PENDIENTE** |
| `contenido_en` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Preservar contenido íntegro y codificación | **PENDIENTE** |
| `imagen_url` | `TEXT` | `TEXT` | Sí | `NULL` implícito | — | Sin conversión prevista | **PENDIENTE** |
| `fecha_publicacion` | `TEXT` | `DATE` propuesto; alternativa `TEXT` | Sí | `CURRENT_DATE` | — | Acordar tipo; convertir strings válidos si se elige `DATE` | Formatos y significado de valores existentes: **PENDIENTE** |
| `categoria` | `TEXT` | `TEXT` inicialmente | Sí | `'General'` | — | Mantener texto hasta definir catálogo cerrado | Valores usados: **PENDIENTE** |

`seed.sql` contiene un `INSERT` de ejemplo para noticias, sin `OR IGNORE`. Su presencia no acredita que ese contenido esté en producción ni que pueda cargarse repetidamente sin duplicados.

## Orden recomendado de migración

El orden se deriva de las FK declaradas en `schema.sql`; debe confirmarse contra el catálogo real de SQLite:

1. Crear y cargar `areas_conservacion`, `servicios`, `atractivos` y `noticias` (estas tablas no dependen de otras en el DDL revisado).
2. Crear y cargar `parques_nacionales` después de `areas_conservacion`.
3. Crear y cargar `usuarios` después de `areas_conservacion`.
4. Crear y cargar `parque_servicios` después de `parques_nacionales` y `servicios`.
5. Crear y cargar `parque_atractivos` después de `parques_nacionales` y `atractivos`.
6. Crear y cargar `reservaciones` después de `parques_nacionales` si se conserva la FK declarada en SQLite.

Las tablas puente requieren que existan previamente ambos lados de su relación. Una estrategia alternativa sería cargar sin FK y agregarlas al final, solo si se aprueba y se valida explícitamente la integridad antes de hacerlo.

## Identificadores y secuencias

- Los IDs textuales de áreas y parques deben conservarse como `TEXT`, salvo decisión documentada de rediseño.
- Las PK `INTEGER PRIMARY KEY AUTOINCREMENT` suelen asignar IDs automáticamente en SQLite. En PostgreSQL se propone identity; no se debe asumir que el número siguiente quedará correcto al insertar IDs explícitos.
- Antes de importar, comparar colisiones de PK. Tras preservar IDs, ajustar la secuencia al máximo ID efectivamente cargado y comprobar la siguiente inserción en un ambiente no productivo.
- Las tablas puente usan PK compuestas y no tienen secuencia.
- La decisión de conservar IDs, regenerarlos o mantenerlos solo como referencia es **PENDIENTE** y afecta claves foráneas, API y trazabilidad.

## Adaptación de fechas y montos

- Para `created_at`, se propone `TIMESTAMPTZ`, sujeto a confirmar si los valores SQLite representan UTC, hora local u otra zona. No aplicar conversión sin inventario de formatos y zona.
- `fecha_visita` y `fecha_publicacion` están declaradas como `TEXT`. `DATE` es una propuesta únicamente si los valores reales tienen formato y semántica compatibles; de lo contrario, mantener `TEXT` hasta una decisión aprobada.
- Tarifas y montos usan `REAL`. Para datos monetarios se propone `NUMERIC(p,s)` y se requiere definir precisión, escala, moneda/unidad y redondeo. No se puede determinar esa política solo con el DDL.
- La validación de valores fuera de rango, fechas inválidas y redondeos es **PENDIENTE** de inspeccionar una copia autorizada.

## Tratamiento de `INSERT OR IGNORE`

`seed.sql` utiliza `INSERT OR IGNORE` en áreas, parques, servicios, atractivos y usuarios; el bloque de noticias utiliza `INSERT` normal. PostgreSQL no acepta directamente esa sintaxis SQLite. Antes de reutilizar el seed se deberá:

1. Identificar qué restricción o clave debe definir un conflicto en cada tabla.
2. Diseñar `INSERT ... ON CONFLICT (...) DO NOTHING` o una política distinta explícita.
3. Definir si un conflicto significa “misma fila” o si podría ocultar datos diferentes.
4. Hacer que la carga sea repetible de manera segura, especialmente para noticias, que hoy no declara `OR IGNORE`.
5. Separar la carga de catálogos semilla de la migración de los datos reales.

No ejecutar el seed productivo como mecanismo para completar una migración sin verificar duplicados y alcance.

## Riesgos de integridad referencial

- Parques pueden apuntar a áreas inexistentes; usuarios pueden referir áreas inexistentes.
- Las tablas puente pueden apuntar a parques, servicios o atractivos inexistentes.
- Reservas pueden contener `parque_id` sin parque correspondiente. El DDL PostgreSQL actual no incluye esa FK, aunque SQLite sí la declara.
- La nulabilidad y activación efectiva de las FK en la SQLite origen deben comprobarse; el texto `REFERENCES` por sí solo no demuestra que todas las conexiones hayan aplicado enforcement.
- `ON DELETE CASCADE` existe en las relaciones de parques y las tablas puente; habilitar cascadas en PostgreSQL reproduce efectos de borrado que deben ser aprobados.
- Las columnas PK o `UNIQUE` pueden presentar duplicados, nulos, diferencias de mayúsculas/minúsculas o espacios que causen rechazos al crear restricciones en PostgreSQL.

## Pendientes antes de una migración real

- **PENDIENTE:** inspeccionar una copia autorizada de SQLite, sin modificar el original.
- **PENDIENTE:** comparar las nueve definiciones reales con `schema.sql` y registrar tablas/columnas adicionales o ausentes.
- **PENDIENTE:** obtener conteos por tabla, nulos, duplicados, máximos de IDs y filas huérfanas.
- **PENDIENTE:** confirmar qué tablas contienen datos que deban migrarse; el archivo `seed.sql` no prueba que estén presentes en producción.
- **PENDIENTE:** aprobar equivalencias de fechas, zonas horarias, montos, precisión y formatos.
- **PENDIENTE:** aprobar conservación de IDs y ajuste de secuencias.
- **PENDIENTE:** decidir política de FK, cascadas, restricciones `CHECK` y tratamiento de datos inválidos.
- **PENDIENTE:** conciliar el DDL de `001_reservaciones_postgresql.sql` con el DDL de reservas embebido en el migrador y con el alcance de las otras ocho tablas.
- **PENDIENTE:** convertir y validar `INSERT OR IGNORE` del seed en una estrategia PostgreSQL idempotente y aprobada.
- **PENDIENTE:** probar la matriz y las conversiones sobre una copia sintética o staging antes de considerar datos productivos.

## Conclusión técnica

La equivalencia de tipos puede proponerse preliminarmente, pero no aprobarse únicamente con el esquema fuente: SQLite permite flexibilidad de almacenamiento y el DDL no revela el contenido real ni necesariamente las restricciones efectivamente aplicadas a una copia productiva.

El DDL PostgreSQL disponible y el migrador actual cubren únicamente `reservaciones`; las otras ocho tablas aún requieren diseño y conversión PostgreSQL. La matriz debe actualizarse después de inspeccionar una copia autorizada de SQLite, conciliar el esquema real y aprobar las reglas de tipos, claves, fechas, montos, IDs y conflictos. No se debe inferir que los registros de `seed.sql` existen en producción.

## Fuentes revisadas

- [`database/schema.sql`](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/database/schema.sql)
- [`database/seed.sql`](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/database/seed.sql)
- [`database/migrations/001_reservaciones_postgresql.sql`](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/database/migrations/001_reservaciones_postgresql.sql)
- [`pruebas/migracion/sqlite_a_postgresql.js`](https://github.com/Tatiana2472/Web-SINAC/blob/integracion/prueba-main-v-entregable/pruebas/migracion/sqlite_a_postgresql.js)

## Documentos relacionados

- [Aporte de Camila: auditoría preliminar](./APORTE_CAMILA_AUDITORIA_PRELIMINAR.md)

## Trazabilidad de la revisión

- **Rama examinada:** `origin/integracion/prueba-main-v-entregable`.
- **Identificador completo del commit revisado:** `9942cf2550fde58392e570ab3e6b5c9b1aab5894`.
- El análisis documental se basa en esa versión del repositorio.
