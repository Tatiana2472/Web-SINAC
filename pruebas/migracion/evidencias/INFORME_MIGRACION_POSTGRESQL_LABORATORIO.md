# Evidencia de migración SQLite a PostgreSQL — V Entregable

## Objetivo

Comprobar la migración de reservaciones desde SQLite hacia PostgreSQL y validar el funcionamiento de Web-SINAC utilizando la base migrada.

## Entorno

- Tipo de ejecución: laboratorio local.
- Origen: copia consistente de `database/sinac.sqlite`.
- Copia utilizada: `sinac_snapshot.sqlite`.
- Destino: `sinac_lab_migracion_completa_v5`.
- Servidor PostgreSQL: `127.0.0.1:5432`.
- Backend Express: puerto 3101.
- Frontend React/Vite: puerto 5173.
- Ejecución productiva: no realizada.

## Resultados de migración

| Comprobación | Resultado |
|---|---|
| Integridad SQLite | OK |
| Reservaciones de origen | 503 |
| Códigos únicos de origen | 503 |
| Registros previos en PostgreSQL | 0 |
| Registros migrados | 503 |
| Registros posteriores a migración | 503 |
| Errores reportados | 0 |
| Conflictos reportados | 0 |

Se ejecutó primero un DRY_RUN sin escrituras y posteriormente una migración controlada mediante el script `pruebas/migracion/sqlite_a_postgresql.js`.

La ejecución se completó mediante una transacción y el conteo independiente en PostgreSQL confirmó 503 registros y 503 códigos únicos.

## Validación funcional de Web-SINAC

Se inició el backend Express conectado a PostgreSQL y se verificó:

- Endpoint `/health`: HTTP 200.
- Conexión con PostgreSQL: correcta.
- Comunicación React → Express mediante proxy de desarrollo Vite.
- Apertura del formulario de reservaciones.
- Creación exitosa de una reservación ficticia desde la página.
- Total posterior en PostgreSQL: 504 registros.
- Código generado localizado en PostgreSQL.
- Estado de la nueva reservación: Pendiente.
- Compilación `npm run build`: satisfactoria.

## Alcance y limitaciones

El SQLite utilizado contenía únicamente la tabla `reservaciones`. La documentación general contempla nueve tablas, pero esta prueba no acredita la migración de las otras ocho.

La procedencia productiva del SQLite original no quedó acreditada. Por tanto, estos resultados corresponden exclusivamente a laboratorio.

No se ejecutó una migración productiva en Laravel Cloud.

El proxy de Vite se utiliza solamente durante desarrollo y admite configuración mediante `SINAC_DEV_API_TARGET`.

## Conclusión

La migración de las 503 reservaciones a PostgreSQL local fue exitosa. Se comprobó que Web-SINAC puede utilizar la base migrada y crear nuevas reservaciones desde su interfaz.

La migración productiva y su conciliación requieren verificaciones y autorizaciones independientes.
