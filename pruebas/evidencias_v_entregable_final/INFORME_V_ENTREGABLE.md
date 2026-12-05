# Universidad Técnica Nacional · Sede San Carlos
## V Entregable de Web-SINAC · Informe técnico de cierre

**Programa:** Bachillerato en Tecnologías de la Información
**Proyecto:** Portal del Parque Nacional Volcán Tenorio
**Fecha de revisión:** 5 de diciembre de 2026

## 1. Introducción y objetivos

Web-SINAC permite consultar información del parque y registrar reservaciones de visita. El V Entregable consolida la migración del almacenamiento de reservaciones a PostgreSQL, la puesta en operación en Laravel Cloud y la verificación de continuidad mediante una prueba controlada de persistencia. La evaluación distingue expresamente resultados de producción, resultados de laboratorio y verificaciones aún pendientes.

## 2. Arquitectura y configuración de producción

La interfaz usa React y Vite. El backend usa Node.js y Express, sirve la aplicación compilada y expone los servicios HTTP. La aplicación `web-sinac` se ejecuta en el entorno `production` de Laravel Cloud y se conecta al PostgreSQL 18 del clúster `web_sinac`, base `sinac_produccion`. El backend obtiene la conexión mediante `DATABASE_URL`, administra el acceso a la lectura de reservaciones con un token y restringe el origen de CORS al dominio público configurado. Los secretos permanecen en la plataforma. El diagrama de arquitectura ya versionado se conserva como referencia del equipo.

[Diagrama de arquitectura](../evidencias_jocelyn/entrega_20261204/05_Evidencias/Arquitectura_actualizada_20261204.png)

## 3. Migración, despliegue e integración del equipo

Hasta el corte, el almacenamiento activo de reservaciones era SQLite. Se abrió la base SQLite en modo de solo lectura, se verificó la integridad y se generó una copia coherente con cero reservaciones. Se preparó la tabla PostgreSQL y el migrador se ensayó en un ambiente separado. El conteo inicial de PostgreSQL también fue cero, por lo que la transición de almacenamiento no requirió transferir filas productivas. El alcance comprobado corresponde a `reservaciones`.

El PR #8 integró el trabajo en `main` y produjo el commit `5d64f9922e2a67f6cf11c64d645fcc3617b897b5`. Los aportes de Camila documentaron inventario, equivalencias y condiciones de corte. Los de Jocelyn cubrieron respaldo, restauración aislada, monitoreo y mediciones de recuperación. Los de Royner documentaron seguridad, pruebas de rendimiento y automatización de respaldo. Los artefactos originales quedan referenciados en el repositorio.

En el primer despliegue con PostgreSQL, el alias de conexión inyectado no coincidía con el certificado y `/health` respondió 503. Se ajustó el arranque en Laravel Cloud para utilizar el nombre del proveedor comprobado y mantener la validación TLS. El despliegue #20 quedó operativo. El único redeploy posterior, #21, mantuvo el mismo commit y la plataforma reportó que no hubo cambios de configuración.

## 4. Pruebas funcionales y persistencia

La reserva de prueba `SINAC-c71c4406-5402-42f9-88b9-1f2b9f64c4ff` se registró desde el sitio. Se verificaron el código, parque `pn-volcan-tenorio`, tres visitantes, fecha 6 de diciembre de 2026 y estado Pendiente. Antes y después del redeploy hubo una coincidencia exacta y una fila total. La consulta posterior, a las 07:02:17.061 UTC, se hizo dentro de una transacción de solo lectura y confirmó el certificado TLS. La respuesta de salud fue HTTP 200; el enrutamiento al #21 figura como finalizado en Laravel Cloud.

En laboratorio, las pruebas HTTP documentaron tres creaciones válidas, respuestas 400 ante entradas inválidas y persistencia 3/3 después del reinicio local. Las evidencias de laboratorio complementan las comprobaciones directas efectuadas sobre el servicio en producción.

[Índice con capturas y fuentes](README.md) · [Matriz de pruebas](MATRIZ_PRUEBAS.md)

## 5. Respaldos, seguridad, monitoreo y rendimiento

La política de recuperación a un punto en el tiempo del clúster tiene un día de retención. Antes del redeploy se verificó un punto seleccionable de las 07:00:05 UTC, posterior a la observación de la reserva a las 06:57:00.224 UTC. La verificación se limitó a la disponibilidad mostrada por el proveedor y se canceló el diálogo sin restaurar.

EV14 registra el nombre y el SHA-256 coincidente del cifrado SQLite histórico. El archivo `sinac-respaldo-2026-12-03.sqlite.gz.enc` no apareció en los archivos disponibles, el repositorio ni la búsqueda accesible en Drive y archivos guardados. Tampoco se dispuso de acceso autorizado a su contraseña. EV15 describe una SQLite restaurada de cero filas y registra el hash del archivo descifrado, pero no documenta la correspondencia con el hash del cifrado de EV14. EV-JOC-04 verifica integridad y recuperación de tres filas de un dump PostgreSQL de laboratorio. Esa prueba no acredita la recuperación de la reserva productiva.

En el #20 se comprobó que la lectura de reservaciones devuelve 401 sin token y 200 con autenticación, además del origen CORS esperado. Los registros del #21 mostraron la conexión verificada, la comprobación de la tabla y el inicializado de PostgreSQL sin errores nuevos en la ventana revisada. Los ensayos de rendimiento de laboratorio registraron 15/15 solicitudes exitosas por escenario y 0 % de errores en las muestras documentadas. El alcance de esas muestras no permite estimar la capacidad de producción. Esta revisión no ejecutó carga productiva.

## 6. Limitaciones y conclusión

La evidencia permite presentar la integración, el cambio de almacenamiento, la conexión con TLS y la persistencia de una reservación real de prueba después de un redeploy. Para dar por acreditada la recuperación de extremo a extremo, siguen pendientes la restauración verificable del cifrado histórico, una recuperación de PostgreSQL productivo en un destino aislado y la medición del tiempo y punto efectivos de recuperación. También queda pendiente una prueba representativa de capacidad en producción si la rúbrica la exige. No se localizó un enunciado académico independiente que permita certificar todos los requisitos de evaluación.

## Referencias

- [Informe histórico y resultados de laboratorio](../evidencias_v_entregable_codex/INFORME_V_ENTREGABLE.md)
- [Aporte de Camila](../../APORTE_CAMILA_AUDITORIA_PRELIMINAR.md)
- [Evidencias de continuidad de Jocelyn](../evidencias_jocelyn/entrega_20261204/LEEME.txt)
- [Informe de seguridad y rendimiento de Royner](../evidencias_v_entregable_codex/seguridad_y_rendimiento_royner/INFORME_ROYNER_SEGURIDAD_Y_RENDIMIENTO.md)
- [PR #8](https://github.com/Tatiana2472/Web-SINAC/pull/8)
- [Despliegue #21](https://cloud.laravel.com/arroligatatiana74/web-sinac/production/deployments/21/5d64f99)
