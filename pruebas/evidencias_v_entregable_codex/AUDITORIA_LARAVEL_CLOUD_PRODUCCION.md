# Auditoría de Laravel Cloud y SQLite productivo

Fecha de comprobación: 2026-12-03 (America/Mexico_City)

## Resultado ejecutivo

La auditoría productiva queda **BLOQUEADA por falta de un acceso de solo lectura disponible** a Laravel Cloud, al filesystem del proceso productivo y al destino PostgreSQL productivo. No se modificó Laravel Cloud, no se hizo redeploy, no se cambió ninguna variable y no se ejecutó migración.

El único servicio de base de datos comprobable desde esta estación fue PostgreSQL local en `127.0.0.1:15432`, que corresponde al laboratorio autorizado. Su disponibilidad no demuestra la existencia ni el estado de `sinac_produccion` en Laravel Cloud.

## Estado por dato solicitado

| Dato | Estado | Evidencia / límite |
|---|---|---|
| Aplicación `web-sinac` | BLOQUEADO | No hay conector, sesión de panel ni API de Laravel Cloud disponible en este entorno. |
| Entorno `production` | BLOQUEADO | No verificable sin acceso de lectura al proyecto. |
| Despliegue, rama y versión publicada | NO VERIFICADO | El repositorio local está en `integracion/v-entregable`, commit local `c1b7d8d`; esto no prueba qué versión está publicada. |
| Producción continúa con SQLite | NO VERIFICADO | No hubo acceso al runtime ni a sus variables. El código local admite PostgreSQL mediante `DATABASE_URL` o `DB_*`; no se inspeccionaron valores secretos. |
| Esquema PostgreSQL `sinac_produccion` | BLOQUEADO | No existe una conexión productiva de solo lectura disponible. |
| Host, puerto y TLS productivos | BLOQUEADO | Requieren consultar configuración protegida del proveedor; no se imprimieron ni se intentó obtener credenciales. |
| Configuración requerida por el backend | CONFIRMADO_EN_CODIGO | `server/db.js` acepta `DATABASE_URL` PostgreSQL o `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`; las conexiones remotas usan TLS verificado. |
| Diferencia entre código local y publicado | NO VERIFICADO | Se conoce la versión local, pero no se obtuvo la versión publicada para comparar. |
| SQLite realmente usada por producción | BLOQUEADO | No hay sesión de lectura al proceso/volumen productivo. |
| Tablas SQLite productivas | BLOQUEADO | No se ejecutó `sqlite_master` porque no se identificó una copia productiva autorizada. |
| Conteos SQLite productivos | BLOQUEADO | No se consultaron datos reales ni se mostraron reservaciones. |
| Integridad SQLite productiva | BLOQUEADO | `PRAGMA integrity_check` requiere una fuente productiva autorizada. |
| Registros que deben conservarse | BLOQUEADO | No puede determinarse sin el estado real de la instancia y su respaldo de corte. |
| Destino PostgreSQL productivo vacío/con datos | BLOQUEADO | No se pudo acceder al destino. No se creó tabla ni se insertó registro. |
| Compatibilidad del destino con `reservaciones` | BLOQUEADO | Solo está comprobada en el laboratorio mediante EV11/EV12. |
| Conflictos en el destino | BLOQUEADO | Requiere consulta productiva de códigos, sin exponer valores personales. |

## Comprobaciones locales realizadas

- `pg_isready` confirmó disponibilidad de `127.0.0.1:15432`; se trató solo como laboratorio.
- No había proceso Node productivo visible en la estación durante la comprobación.
- Se detectaron archivos SQLite locales, incluidos artefactos bajo `.vs` y archivos del repositorio. No se inspeccionaron ni se consideraron origen productivo.
- `.env.example` solo contiene nombres de variables y valores vacíos; no contiene credenciales productivas.
- `pruebas/migracion/validar_migracion_cloud.js` mantiene los controles productivos en `PENDIENTE` y exige autorización explícita para cualquier comprobación HTTP.

## Accesos y evidencias necesarios antes del corte

1. Acceso temporal de solo lectura al proyecto `web-sinac`, entorno `production`, que permita consultar release, rama, commit y variables sin revelar secretos.
2. Identificación documentada de la SQLite usada por el proceso, o un respaldo de corte entregado por el responsable autorizado.
3. Ejecución controlada de `sqlite_master`, `PRAGMA integrity_check`, conteos por tabla, códigos únicos y SHA-256 sobre esa fuente, sin publicar datos personales.
4. Acceso de solo lectura al PostgreSQL destino, confirmando host, puerto, TLS, base/esquema y conteos iniciales. El nombre `sinac_produccion` no queda confirmado por esta auditoría.
5. Comparación del commit publicado contra el commit objetivo local y aprobación del alcance de tablas.
6. Ventana de corte, respaldo final, autorización de migración y plan de reversión aprobados formalmente.

## Conclusión

No es seguro solicitar todavía la ejecución del corte. La evidencia local prepara el procedimiento, pero no sustituye la verificación de Cloud, del SQLite productivo ni del destino PostgreSQL. Una base local vacía o un PostgreSQL de laboratorio no permiten concluir que no existan datos históricos en producción.
