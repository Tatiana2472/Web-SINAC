# Configuración propuesta de UptimeRobot

Estado actual: **PENDIENTE DE CONFIGURACIÓN HUMANA**.

No existe una cuenta ni una configuración de UptimeRobot verificable dentro del repositorio. Estas instrucciones no constituyen evidencia de monitoreo productivo.

## Monitor recomendado

- Tipo: HTTP(s) Keyword o HTTP(s).
- URL: `https://DOMINIO_PRODUCTIVO_APROBADO/health`.
- Intervalo: 5 minutos como mínimo para el plan disponible.
- Condición esperada: HTTP 200.
- Palabra opcional: `"status":"ok"`.
- Tiempo de espera: 10 segundos.
- No incluir `ADMIN_TOKEN`, `DATABASE_URL` ni credenciales en la URL.

## Alertas

El responsable debe configurar al menos un contacto institucional y un canal de escalamiento. La alerta debe activarse por disponibilidad fallida, respuesta distinta de 200 o ausencia de `status=ok`, y debe cerrarse únicamente después de verificar la recuperación.

## Prueba de laboratorio

Con el backend local iniciado, ejecutar:

```powershell
$env:SINAC_HEALTH_LAB_AUTHORIZED='1'
$env:BASE_URL='http://127.0.0.1:3316'
node pruebas/monitoreo/verificar_health_laboratorio.js
```

La prueba de caída controlada usa un puerto local no atendido y debe terminar con código distinto de cero; no se debe apuntar a producción:

```powershell
$env:SINAC_HEALTH_LAB_AUTHORIZED='1'
$env:BASE_URL='http://127.0.0.1:39999'
node pruebas/monitoreo/verificar_health_laboratorio.js
```

La configuración real queda pendiente de que una persona autorizada cree el monitor, confirme la URL y entregue evidencia de una alerta y su recuperación.
