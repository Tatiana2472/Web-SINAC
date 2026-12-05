# Validación de procedencia SQLite

El verificador `pruebas/migracion/verificar_procedencia_sqlite.js` quedó preparado para exigir:

- ruta de origen explícita;
- `--approved-path` idéntico a la ruta de origen;
- rechazo de fuentes dentro de `database/` del repositorio;
- SHA-256 del archivo completo;
- fecha de corte;
- identificador del responsable;
- `PRAGMA integrity_check` igual a `ok`;
- conteo de reservaciones, códigos únicos y máximo de ID;
- manifiesto nuevo con escritura `wx`, sin sobrescritura.

## Ejecución local comprobada

Se utilizó exclusivamente una SQLite sintética temporal fuera del repositorio:

- Archivo: `sinac_schema_valid_20261203.sqlite`.
- SHA-256: `5afdbdae3e26de114a652194ae122dc93cda9245357f913df78f893e1dd07f21`.
- Integridad: `ok`.
- Registros: 2.
- Códigos únicos: 2.
- Responsable de prueba: `codex-laboratorio`.
- Manifiesto: `pruebas/evidencias_v_entregable_codex/EV10_procedencia_sqlite_sintetica.json`.

No se verificó ni se accedió a una SQLite productiva. La ejecución productiva deberá usar la ruta aprobada, hash real, fecha de corte y responsable autorizados.
