# V Entregable · Persistencia de Web-SINAC en producción

**Resultado: aprobado.** El 5 de diciembre de 2026 se ejecutó un único redeploy en `web-sinac / production`. Laravel Cloud pasó del despliegue #20 al #21 con el mismo commit `5d64f9922e2a67f6cf11c64d645fcc3617b897b5`. El panel del #21 indicó `Deployed`, enrutamiento de tráfico finalizado y `No configuration changes`.

## Recuperación verificada antes del redeploy

El selector de recuperación a un punto en el tiempo de Laravel Cloud mostró como límite inferior el **4 de diciembre de 2026 a las 06:57:06 UTC**, y presentó un punto seleccionable del **5 de diciembre de 2026 a las 07:00:05 UTC**. Ese punto es posterior a la consulta que ya observó la reserva el 5 de diciembre a las **06:57:00.224 UTC**. La recuperación está habilitada para el clúster `web_sinac`, con retención de un día. Se canceló el diálogo de restauración tras la comprobación. No se creó otro clúster ni se ejecutó una restauración.

## Comparación antes y después

| Comprobación | Antes · #20 | Después · #21 |
| --- | --- | --- |
| Base PostgreSQL | `sinac_produccion` | `sinac_produccion` |
| Código | `SINAC-c71c4406-5402-42f9-88b9-1f2b9f64c4ff` | Mismo código |
| Parque | `pn-volcan-tenorio` | `pn-volcan-tenorio` |
| Visitantes | 3 | 3 |
| Fecha de visita | 2026-12-06 | 2026-12-06 |
| Estado | Pendiente | Pendiente |
| Coincidencias | 1 | 1 |
| Total de reservaciones | 1 | 1 |
| Certificado TLS validado | Sí | Sí |

La consulta posterior se ejecutó a las **07:02:17.061 UTC** en una transacción de solo lectura. Consultó el nombre de la base, el total de filas en `public.reservaciones` y los cinco campos de la reserva filtrada por el código exacto. La comprobación de `GET /health` devolvió **HTTP 200**, con `status=ok` y `database=ok`.

## Registros de producción

| Hora UTC | Evidencia visible |
| --- | --- |
| 07:01:46.823 | Laravel Cloud registró el arranque del clúster para el despliegue #21. |
| 07:01:47.141 | El backend registró la conexión verificada a `sinac_produccion`. |
| 07:01:47.145 | El backend registró la verificación de `reservaciones` y la inicialización de PostgreSQL. |
| 07:02:16.977 | El registro de acceso mostró `GET /health` con HTTP 200. |
| 07:02:24.128 | Última entrada visible en la revisión, correspondiente al cierre de procesos del release anterior. |

No se observaron errores nuevos de PostgreSQL en los registros revisados desde el arranque del #21 hasta las **07:02:24.128 UTC**. El historial incluía errores de certificado anteriores al arranque del #21. Durante la prueba no se editaron el código, la configuración ni los registros de la base.

- [Despliegue #21](https://cloud.laravel.com/arroligatatiana74/web-sinac/production/deployments/21/5d64f99)
- [Logs de producción](https://cloud.laravel.com/arroligatatiana74/web-sinac/production/monitoring/logs)
- [Recuperación del clúster web_sinac](https://cloud.laravel.com/org/arroligatatiana74/resources/databases/web_sinac)
