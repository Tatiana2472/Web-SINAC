# Correcciones y validación del esquema PostgreSQL

Fecha: 03 de diciembre de 2026. Alcance: laboratorio nuevo `sinac_lab_test_schema_codex_20261203` en `127.0.0.1:15432`. No se modificó producción.

## Correcciones aplicadas

Se alinearon `database/migrations/001_reservaciones_postgresql.sql`, el DDL embebido de `pruebas/migracion/sqlite_a_postgresql.js` y el DDL de arranque de `server/index.js`:

- `cantidad_visitantes INTEGER NOT NULL DEFAULT 1 CHECK (cantidad_visitantes BETWEEN 1 AND 100)`.
- `monto_total NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK (monto_total >= 0)`.
- `codigo_reserva` único, obligatorio y no vacío.
- `nombre_visitante`, `email_visitante` y `fecha_visita` obligatorios y no vacíos.
- `estado` obligatorio, con valor por defecto y no vacío.
- `created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`.
- `parque_id` permanece como `TEXT` nullable y no se agregó FK a `parques_nacionales`, porque esa tabla no tiene alcance aprobado.

No se modificó una tabla existente. El DDL se aplicó únicamente en una base nueva de laboratorio.

## Validaciones ejecutadas

- Aplicación del DDL corregido: completada.
- Inserción sintética con `cantidad_visitantes=101`: rechazada por `reservaciones_cantidad_check`, código de salida 1.
- DRY_RUN de dos registros sintéticos: código 0, integridad SQLite `ok`, 2 filas.
- Migración sintética: código 0, destino 0 → 2, 2 filas procesadas.
- Conflicto sintético: código 1; destino conservó 2 registros y 2 códigos únicos.
- Backend HTTP contra la misma base nueva: 401 sin token, 400 por validaciones, 3 reservas 201 y persistencia 3/3 después de reinicio local.

## Compatibilidad

Los registros sintéticos válidos incluyeron cantidad máxima 100 y monto 0; fueron aceptados. No se agregó FK de parque, por lo que las reservas existentes con `parque_id` textual no requieren que el catálogo esté migrado para esta etapa.

## Pendiente de producción

Estas correcciones no prueban la existencia, contenido o compatibilidad de una tabla productiva. Antes de producción se requiere respaldo SQLite productivo, DRY_RUN con su hash y aprobación del alcance de tablas.
