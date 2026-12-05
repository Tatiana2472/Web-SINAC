# Matriz de pruebas del V Entregable

| Prueba | Ámbito | Estado | Evidencia o condición pendiente |
| --- | --- | --- | --- |
| Registro y consulta de una reservación | Producción | Aprobada | Registro en logs y consulta original, 1 coincidencia |
| Integración HTTP, validación y datos | Laboratorio | Aprobada | HTTP 201 y 400, persistencia local de 3/3 |
| PostgreSQL, conexión y certificado | Producción | Aprobada | EVF-06 y EVF-07 |
| Autenticación y CORS | Producción, despliegue #20 | Aprobada para los controles ejercitados | HTTP 401 sin token, HTTP 200 con token y origen permitido. La prueba del #21 comprobó salud y persistencia |
| HTTPS y salud | Producción | Aprobada | EVF-05 y EVF-07, HTTP 200; certificado del cliente PostgreSQL validado |
| Validaciones negativas de la API | Laboratorio | Aprobada | Campos faltantes y cantidad inválida devuelven HTTP 400 |
| Carga de lectura y escritura | Laboratorio | Aprobada para la muestra | 15/15 solicitudes exitosas por escenario reportado, 0 % de errores. Los tiempos por corrida se conservan en las fuentes |
| Carga controlada representativa | Producción | Pendiente | No se ejecutó una nueva prueba de carga ni se infiere capacidad a partir del laboratorio |
| PITR después de la reserva | Producción | Aprobada para disponibilidad | Punto seleccionable anterior al redeploy y posterior a la consulta que observó la reserva. Retención de un día |
| Respaldo PostgreSQL independiente con la reserva actual | Producción | No verificado | No se obtuvo un dump independiente verificable con esa fila. La política PITR es una evidencia distinta |
| Respaldo y restauración SQLite sintética | Laboratorio | Aprobada | EV17, 1/1, con validación de integridad |
| Restauración del cifrado SQLite histórico EV14 | Aislado | No verificada | Faltan el archivo cifrado y acceso autorizado a la contraseña |
| Restauración PostgreSQL de dump cifrado | Laboratorio | Aprobada | EV-JOC-04, SHA-256 y AES-256-GCM verificados, 3/3 |
| Restauración de datos de producción en destino aislado | Aislado | Pendiente | Falta ejecutar la recuperación en destino independiente con aprobación de recursos si aplica |
| Persistencia tras redeploy | Producción | Aprobada | #20 a #21, mismo commit, 1/1 |
| Monitoreo de arranque y errores PostgreSQL | Producción | Aprobada para la ventana observada | De 07:01:46.823 a 07:02:24.128 UTC, EVF-06 |
| RPO y RTO operativos de producción | Producción | Pendientes | No se midieron mediante una recuperación productiva ensayada |

[Índice de evidencias](README.md) · [Informe histórico de laboratorio](../evidencias_v_entregable_codex/INFORME_V_ENTREGABLE.md)

## Revalidación local durante el cierre

`npm run build` terminó correctamente desde la copia del commit desplegado. Vite emitió una advertencia por el tamaño del paquete JavaScript principal.
