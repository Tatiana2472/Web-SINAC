# Plantilla de inventario y conciliación SQLite → PostgreSQL

**Estado del documento:** PRELIMINAR. Plantilla vacía para completar únicamente cuando exista una copia autorizada de SQLite y un destino PostgreSQL aprobado.

Este documento no constituye evidencia de una migración ejecutada, no contiene datos productivos y no autoriza cambios. Las comprobaciones deben clasificarse como **Laboratorio** o **Producción**; no deben mezclarse sus resultados.

## 1. Identificación de la revisión

| Campo | Valor |
|---|---|
| Clasificación del entorno | PENDIENTE — Laboratorio / Producción |
| Identificación del respaldo SQLite |  |
| Fecha y hora de corte |  |
| Procedencia del respaldo |  |
| Operador o responsable de la obtención |  |
| SHA-256 del respaldo |  |
| Resultado de `PRAGMA integrity_check` |  |
| Identificación del destino PostgreSQL, sin credenciales |  |
| Proyecto y entorno del destino |  |
| Fecha de inicio de la revisión |  |
| Fecha de finalización de la revisión |  |
| Estado general | PENDIENTE |

El respaldo original debe conservarse sin modificaciones. La copia utilizada para revisión debe identificarse por separado y mantenerse bajo el procedimiento autorizado correspondiente.

## 2. Inventario y conciliación por tabla

Las cantidades, diferencias, resultados y observaciones se dejan vacíos deliberadamente.

### 2.1 `areas_conservacion`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.2 `parques_nacionales`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.3 `servicios`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.4 `atractivos`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.5 `parque_servicios`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.6 `parque_atractivos`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

### 2.7 `reservaciones`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

No registrar en esta plantilla nombres, correos, teléfonos, códigos de visitantes, contraseñas ni otros datos personales. La conciliación debe utilizar conteos, identificadores técnicos y evidencias autorizadas.

### 2.8 `usuarios`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

No incluir contraseñas, hashes de contraseñas, tokens ni secretos. Registrar únicamente el resultado técnico autorizado de la validación.

### 2.9 `noticias`

| Campo | Valor |
|---|---|
| Cantidad de registros en SQLite |  |
| Cantidad de registros en PostgreSQL |  |
| Diferencia entre conteos |  |
| Clave primaria y duplicados |  |
| Valores nulos en columnas obligatorias |  |
| Referencias foráneas inválidas |  |
| Máximo identificador, cuando corresponda |  |
| Estado de secuencia/identity (cuando corresponda) |  |
| Validación de restricciones |  |
| Observaciones e incidencias |  |
| Código de evidencia relacionado |  |
| Resultado de conciliación | PENDIENTE |

## 3. Resumen general de diferencias

| Aspecto | Resultado |
|---|---|
| Tablas con conteos diferentes |  |
| Tablas con registros faltantes |  |
| Tablas con registros duplicados inesperados |  |
| Claves primarias con conflictos |  |
| Referencias foráneas inválidas |  |
| Restricciones no satisfechas |  |
| Diferencias de tipos, fechas, montos o secuencias |  |
| Incidencias abiertas |  |
| Decisión general | PENDIENTE |
| Resultado general de conciliación | PENDIENTE |

Las diferencias no deben considerarse resueltas por explicación verbal. Cada excepción debe quedar respaldada por una observación, decisión y código de evidencia autorizado.

## 4. Registro de evidencias

| Código de evidencia | Descripción | Fecha | Responsable | Entorno | Clasificación | Estado |
|---|---|---|---|---|---|---|
|  |  |  |  |  | Laboratorio / Producción | PENDIENTE |
|  |  |  |  |  | Laboratorio / Producción | PENDIENTE |
|  |  |  |  |  | Laboratorio / Producción | PENDIENTE |
|  |  |  |  |  | Laboratorio / Producción | PENDIENTE |
|  |  |  |  |  | Laboratorio / Producción | PENDIENTE |

Las evidencias de laboratorio deben permanecer identificadas como laboratorio. No deben presentarse como comprobación de una migración productiva.

## 5. Registro de revisión y aprobación

| Actividad | Responsable | Fecha | Estado | Observaciones |
|---|---|---|---|---|
| Revisión del inventario SQLite |  |  | PENDIENTE |  |
| Revisión de la conciliación PostgreSQL |  |  | PENDIENTE |  |
| Revisión de diferencias e incidencias |  |  | PENDIENTE |  |
| Aprobación del resultado de conciliación |  |  | PENDIENTE |  |
| Autorización para utilizar el resultado en una decisión de migración |  |  | PENDIENTE |  |

## 6. Cierre de la plantilla

Esta plantilla permanecerá en estado preliminar hasta que exista una copia autorizada de SQLite, un destino PostgreSQL aprobado y evidencias suficientes para completar cada comprobación. No declara que la migración se haya realizado.

## Trazabilidad de la revisión

Rama examinada: `origin/integracion/prueba-main-v-entregable`

Commit técnico revisado:
`9942cf2550fde58392e570ab3e6b5c9b1aab5894`

Este identificador corresponde a la versión técnica del repositorio utilizada como referencia, no a un commit de los documentos locales.
