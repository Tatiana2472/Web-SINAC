# Guía de migración segura SQLite -> PostgreSQL en Laravel Cloud

## Estado actual

- **Estado: NO APROBADO / NO EJECUTADO en producción.**
- No se confirmó una base PostgreSQL de producción aprovisionada en Laravel Cloud.
- Las pruebas locales demostraron PostgreSQL, restauración y persistencia tras reinicio local; no prueban Laravel Cloud ni un redeploy real.
- La rama actual usa PostgreSQL por `DATABASE_URL` o las variables `DB_*` y exige `ADMIN_TOKEN` al iniciar.
- No existe una migración automática de SQLite instalada en Laravel Cloud. Debe ejecutarse una única ventana aprobada.

## Recursos que deben existir antes de migrar

1. Base PostgreSQL privada aprovisionada en Laravel Cloud.
2. Respaldo cifrado de la base SQLite de producción, verificado con integridad y hash.
3. Respaldo independiente de la base PostgreSQL destino antes del primer corte, si ya contiene datos.
4. Contrato de ventana de mantenimiento con el propietario de la aplicación.
5. Responsable autorizado para cambiar variables y realizar/revertir el redeploy.
6. Registro externo de hora, commit, identificador de release y resultado de cada verificación.

## Variables requeridas en Laravel Cloud

Configure únicamente como secretos administrados por Laravel Cloud:

- `DATABASE_URL`: URL completa PostgreSQL, preferida por el proveedor. Debe usar `postgres://` o `postgresql://` y TLS.
- Alternativa `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` cuando no se use `DATABASE_URL`.
- `ADMIN_TOKEN`: secreto nuevo, largo y aleatorio. Debe configurarse después de rotarlo. No poner el valor en Git ni capturas.
- `PORT`: normalmente administrado por Laravel Cloud; no es secreto.
- `PGSSLMODE=require` solo en modo local si se usan `DB_*`; no deshabilitar la verificación TLS.

No se deben incluir credenciales en `package.json`, scripts, SQL, logs o documentación.

## Prerrequisitos de respaldo

Durante mantenimiento:

1. Detener escrituras temporales o colocar el servicio SQLite en modo solo lectura si el operador lo permite.
2. Ejecutar una copia consistente de SQLite mediante el script existente de respaldo cifrado.
3. Verificar el hash cifrado y restaurar una copia temporal si el procedimiento permite demostrar que el respaldo es utilizable.
4. Capturar: conteo de SQLite, códigos únicos, total de IDs, checksum o exportación técnica autorizada y hora de corte.
5. No borrar ni sobrescribir respaldos anteriores.

El script de producción no puede ejecutarse desde este entorno sin autorización y una ruta de respaldo aprobada.

## Respaldo previo de PostgreSQL

Si el destino ya tiene datos:

- Ejecutar un respaldo usando el procedimiento PostgreSQL existente, conservando el archivo fuera del repositorio.
- Confirmar que el respaldo no contiene secretos visibles y registrar su ubicación segura.
- No realizar `DROP`, `TRUNCATE`, restauración directa ni cambios que eliminen datos.

## Procedimiento seguro de migración

Ejecutar desde una estación autorizada y con el archivo SQLite proveniente del respaldo, no desde una base local adivinada:

```powershell
node pruebas/migracion/sqlite_a_postgresql.js --source=C:\ruta\aprobada\sinac.sqlite
```

Este modo es solo de lectura y clasificación. Debe terminar con 0 errores, integridad SQLite `ok`, conteo informado y códigos únicos confirmados.

Una ejecución real solo debe hacerse por el operador autorizado, con todos los prerrequisitos cumplidos:

```powershell
$env:SINAC_MIGRATION_AUTHORIZED="1"
node pruebas/migracion/sqlite_a_postgresql.js --execute --confirm-target="NOMBRE_EXACTO_DE_BASE" --source="C:\ruta\aprobada\sinac.sqlite"
Remove-Item Env:SINAC_MIGRATION_AUTHORIZED
```

El modo `--execute` rechaza cualquier SQLite ubicada dentro de `database/` del
repositorio, incluyendo `database/sinac.sqlite`, para impedir que los datos
sintéticos locales se traten como fuente productiva. La ejecución autorizada
utiliza una conexión PostgreSQL dedicada: las comprobaciones de conflictos, los
`INSERT`, la actualización de la secuencia, el `COMMIT` y el `ROLLBACK` se
realizan sobre el mismo cliente y la conexión se libera en `finally`.

El script:

- Valida la integridad SQLite y el esquema mínimo.
- Detecta códigos vacíos o duplicados.
- Detecta campos obligatorios, cantidades y montos inválidos.
- Crea la tabla únicamente con `--execute`.
- Usa una transacción PostgreSQL.
- No actualiza filas existentes: un código igual con datos idénticos se omite; un código igual con datos diferentes detiene el proceso.
- Detecta conflictos de ID y asigna identidad cuando sea necesario.
- Actualiza la secuencia de identidad.
- Verifica que no existan códigos duplicados.

Debe detenerse ante cualquier error de validación. No debe usarse `--execute` con la base de destino desconocida o no confirmada.

## Ventana de mantenimiento

1. Autorizar el corte por el contraparte responsable.
2. Suspender escrituras en SQLite.
3. Crear y verificar respaldo.
4. Ejecutar la validación DRY_RUN.
5. Obtener conteos y códigos fuente/destino.
6. Ejecutar migración real con confirmación explícita del nombre de base.
7. Verificar conteos y muestreo de registros autorizados.
8. Desplegar la rama integrada en un ambiente no destructivo primero.
9. Configurar variables PostgreSQL y el nuevo `ADMIN_TOKEN`.
10. Redeployar y verificar persistencia.
11. Mantener mantenimiento hasta cerrar verificaciones o activar reversión.

## Verificaciones posteriores

- `GET /api/conservation-areas` responde 200.
- `POST /api/reservations` crea una reserva de prueba no inventada en producción; en producción no debe hacerse sin autorización y debe identificarse como prueba.
- La reserva creada persiste después de reiniciar/redeployar.
- `GET /api/reservations` sin token responde 401.
- `GET /api/reservations` con el token nuevo responde 200 y contiene los registros migrados.
- Conteo PostgreSQL coincide con la fuente y no hay códigos duplicados.
- No aparecen filas de datos reales en logs o capturas.
- Evidencias contienen timestamps, commits, conteos, hashes y estados PENDIENTE/COMPLETADO.

Las pruebas de Laravel Cloud deben ejecutarse solo cuando exista autorización:

```powershell
$env:ADMIN_TOKEN="<nuevo_token_inyectado_por_entorno>"
$env:SINAC_CLOUD_READ_AUTHORIZED="1"
node pruebas/migracion/validar_migracion_cloud.js --url="https://<dominio-aprobado>"
Remove-Item Env:ADMIN_TOKEN, Env:SINAC_CLOUD_READ_AUTHORIZED
```

Este comando realiza solamente lecturas HTTPS y no crea reservaciones.

## Persistencia después del redeploy

Capturar:

- Código de release antes y después.
- Hash del commit desplegado.
- Hora del redeploy.
- Código de una reserva creada o una reserva autorizada existente.
- Resultado del endpoint administrativo con el token nuevo.
- Resultado del conteo directo PostgreSQL.

El estado no debe declararse aprobado hasta que una reserva persista después del redeploy real.

## Rotación segura de ADMIN_TOKEN

1. Generar el nuevo valor fuera del repositorio, por ejemplo con un gestor de secretos o CSPNG.
2. Registrar la hora y el operador sin registrar el secreto.
3. Configurar el nuevo `ADMIN_TOKEN` en Laravel Cloud.
4. Redeployar o reiniciar la aplicación según el mecanismo del proveedor.
5. Probar 401 sin token y 200 con el nuevo token desde una sesión segura.
6. Revocar todo uso conocido del token anterior.
7. Eliminarlo de capturas, historial local, terminal y archivos temporales cuando sea seguro.

No ejecutar esta operación automáticamente desde este repositorio.

## Plan de reversión

Continuar solo si las verificaciones pasan. Revertir si:

- Falta alguna reserva o código.
- Hay conteos distintos sin explicación técnica.
- Hay duplicados o errores de integridad.
- PostgreSQL no acepta conexiones/TLS.
- El endpoint administrativo expone datos sin autorización.
- No persiste una reserva después del redeploy.
- La base destino no corresponde al ambiente aprobado.

Reversión:

1. Mantener PostgreSQL sin borrar ni modificar respaldos.
2. Detener escrituras nuevas si la causa requiere corte.
3. Redeployar el commit SQLite anterior aprobado.
4. Restaurar la configuración SQLite conocida.
5. Reiniciar la aplicación.
6. Verificar el respaldo cifrado SQLite y el conteo original.
7. Reabrir solo después de confirmar el servicio y la integridad.

No sobrescribir la base SQLite ni eliminar respaldos de PostgreSQL durante la reversión.

## Evidencias para el V Entregable

Guardar fuera del repositorio o en un directorio protegido:

- Captura de recurso PostgreSQL aprovisionado.
- Variables configuradas con valores ocultos.
- Hash y ubicación del respaldo SQLite.
- Hash y ubicación del respaldo PostgreSQL, si aplica.
- Resultado DRY_RUN.
- Resultado de migración real solo cuando exista.
- Consulta de conteos y códigos únicos.
- Capturas HTTPS 401/200 con datos sensibles ocultos.
- Captura antes y después del redeploy.
- Identificador de commit y hora.
- Resultado de reversión o decisión formal de continuidad.

## Condiciones de cancelación

Cancelar sin migrar si:

- No existe base PostgreSQL confirmada.
- El respaldo no pasa integridad o hash.
- Hay registros SQLite inválidos o códigos duplicados.
- No hay contraparte autorizada para la ventana.
- `ADMIN_TOKEN` no puede rotarse con seguridad.
- El nombre/host de destino no coincide con el registrado.
- No existe respaldo independiente anterior.

## Riesgos que requieren autorización

- Mantenimiento que detenga reservaciones.
- Acceso a datos reales de reservas.
- Migración de registros reales a Laravel Cloud.
- Redeploy de producción.
- Rotación de `ADMIN_TOKEN`.
- Restauración o reversión de producción.
- Uso de una URL remota distinta a la aprobada.
