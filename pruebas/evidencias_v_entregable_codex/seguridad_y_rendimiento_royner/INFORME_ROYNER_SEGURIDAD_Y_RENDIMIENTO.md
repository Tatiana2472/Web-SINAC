# Informe Técnico: Seguridad, Dependencias, HTTPS y Rendimiento — V Entregable Web-SINAC

**Responsable:** Royner Gutiérrez Ugalde (`gutierrezroyner3@gmail.com`)  
**Fecha de ejecución:** 04 de diciembre de 2026  
**Rama de trabajo:** `integracion/prueba-main-v-entregable`  
**Motor de base de datos en backend y pruebas:** **PostgreSQL 18.6** (`pg@8.23.1`, cero uso de SQLite en el servidor ni en las pruebas ejecutadas)

---

## 1. Investigación de las 5 vulnerabilidades altas en `npm audit` y análisis de dependencias

Al auditar el árbol de dependencias previo a la remediación (`npm audit`), se identificaron **5 paquetes con severidad `high`** (3 dependencias directas y 2 dependencias transitivas de construcción/desarrollo):

| Paquete | Tipo en el proyecto | Versión anterior | Avisos de seguridad principales (GHSA / CWE) | Impacto técnico | Corrección compatible aplicada |
|---|---|---|---|---|---|
| **`react-router`** | Directa (`dependencies`) | `7.13.0` | `GHSA-49rj-9fvp-4h2h` (`CWE-502`, CVSS 8.1, RCE por deserialización en `turbo-stream`), `GHSA-8646-j5j9-6r62` (`CWE-79`, XSS en redirecciones RSC), `GHSA-8x6r-g9mw-2r78` / `GHSA-rxv8-25v2-qmq8` / `GHSA-chx6-hx7r-mcp5` / `GHSA-2rq8-3rm6-2w8f` / `GHSA-x8j4-g9rr-8j87` (`CWE-400`/`CWE-1333`, DoS y ReDoS en rutas), `GHSA-qhgm-jj2j-75wj` (`CWE-1321`, contaminación de prototipo), `GHSA-qwww-vcr4-c8h2` (`CWE-352`, CSRF) | Afectaba el enrutador SPA del frontend. Actualizar a `v8` implicaría cambios incompatibles de versión mayor (`SemVer major`), mientras que `7.18.7` corrige todos los avisos manteniendo compatibilidad total con React 18. | Actualizado a **`7.18.7`** en `package.json` y `package-lock.json`. |
| **`sharp`** | Directa (`dependencies`, utilería de imágenes) | `^0.35.3` (`0.35.3`) | `GHSA-rgj7-g3m4-5g8c` (`CWE-122`, desbordamiento de heap en `libheif`) y `GHSA-wq5f-xc86-pv6w` (`CWE-416`/`CWE-1395`, vulnerabilidad en dependencia nativa `librsvg` `CVE-2026-96889`) | Riesgo al procesar imágenes o gráficos SVG/HEIF malformados en scripts auxiliares. | Actualizado a **`^0.35.6`** (resuelto en **`0.35.6`**). |
| **`vite`** | Directa (`devDependencies`) | `6.3.5` | `GHSA-p9ff-h696-f583` (`CWE-200`/`CWE-306`, lectura arbitraria de archivos vía WebSocket del servidor de desarrollo), `GHSA-587h-7wmj-h5pm` (`CWE-77`, evasión de `fs.existsSync()` en `launch-editor` para Windows) y avisos moderados de traversal en `server.fs.deny` | Exposición local durante sesiones de desarrollo (`vite dev`). Pasar a `vite@8` rompería compatibilidad de plugins; `6.4.6` resuelve todos los fallos dentro de la rama `6.x` compatible con `@tailwindcss/vite@4.1.12` y `@vitejs/plugin-react@4.7.0`. | Actualizado a **`6.4.6`** en `devDependencies` y `pnpm.overrides`. |
| **`source-map-js`** | Transitiva (`@tailwindcss/node` y `postcss`) | `1.2.1` | `GHSA-68fv-2mgg-jv7q` (`CWE-1284`, denegación de servicio del bucle de eventos mediante desplazamientos malformados en mapas de código) | Dependencia transitiva de compilación CSS (`@tailwindcss/vite` → `@tailwindcss/node` / `postcss`). | Fijado mediante `"overrides"` a **`1.2.2`**. |
| **`tar`** | Transitiva (`@tailwindcss/oxide`) | `<= 8.0.1` (`^7.4.3`) | `GHSA-7c32-79xj-j3jp` (`CWE-401`/`CWE-770`, agotamiento de memoria/CPU), `GHSA-mpg7-vg3p-wc3m` (`CWE-22`/`CWE-93`, inyección en cabeceras PAX en Windows), `GHSA-mhqm-9wj8-w7r4` (`CWE-22`/`CWE-59`, evasión de enlaces simbólicos) y 11 avisos adicionales en `< 8.0.2` | Dependencia transitiva del instalador binario de `@tailwindcss/oxide`. | Fijado mediante `"overrides"` a **`8.0.2`**. |

### Verificación posterior a la corrección
- **`npm audit` (contra registro oficial de npm):** **`0` vulnerabilidades** (`info: 0`, `low: 0`, `moderate: 0`, `high: 0`, `critical: 0`, `total: 0` sobre 456 paquetes auditados).
- **`npm ls --depth=0`:** código de salida `0`, sin conflictos de `peerDependencies` (`pg@8.23.1`, `express@5.3.0`, `cors@2.8.6`, `react-router@7.18.7`, `sharp@0.35.6`, `vite@6.4.6`).
- **Corrección adicional aplicada en pruebas de rendimiento ([prueba_carga.js](../../rendimiento/prueba_carga.js)):** se corrigió el temporizador global `TIMEOUT_TOTAL_MS` agregando `timerId.unref()` y `clearTimeout(timerId)` en un bloque `finally` para evitar que el proceso Node.js quedara retenido 120 segundos tras finalizar la medición.
- **Endurecimiento compatible adicional en [server/index.js](../../../server/index.js) y [.gitignore](../../../.gitignore):**
  - Se añadieron las cabeceras `X-Frame-Options: SAMEORIGIN` (que protege contra *clickjacking* externo sin bloquear el visor modal del PDF `/organigrama-sinac.pdf` en `Footer.tsx`), `Referrer-Policy: strict-origin-when-cross-origin` y `Cache-Control: no-store` en `GET /api/reservations` (evitando almacenamiento en caché de datos personales de visitantes).
  - Se ampliaron las reglas de `.gitignore` para excluir volcados y artefactos PostgreSQL/DPAPI (`*.dump`, `*.dump.enc`, `*.enc`, `*.gz`, `*.dpapi`).

---

## 2. Reejecución de la compilación y pruebas integrales con PostgreSQL 18.6

### 2.1. Compilación de producción y verificación sintáctica
- **`npm run build` (`vite v6.4.6`):** código de salida `0`, `2053` módulos transformados en `3.80 s`, generando `dist/index.html` (`0.91 kB`), `dist/assets/index-BUsqV-aH.css` (`147.17 kB`) y `dist/assets/index-CuNepb52.js` (`1,027.60 kB` / `447.08 kB` gzip).
- **`node --check server/index.js` y `node --check server/db.js`:** código de salida `0` (sin errores sintácticos y sin referencias a SQLite en el backend).

### 2.2. Suite funcional, persistencia y controles de seguridad sobre PostgreSQL 18.6
Se levantó un clúster aislado de **PostgreSQL 18.6** en `127.0.0.1:15432` utilizando un rol de **mínimo privilegio** (`web_sinac_app` con `NOSUPERUSER NOCREATEDB NOCREATEROLE`, verificado en `pg_roles`) sobre la base desechable `sinac_lab_test_royner_v5`, con credenciales efímeras generadas únicamente en memoria (`crypto.randomBytes`):

| Prueba ejecutada (Laboratorio PostgreSQL 18.6) | Resultado esperado | Resultado obtenido | Estado |
|---|---|---|---|
| Rol PostgreSQL `web_sinac_app` sin privilegios de superusuario | `rolsuper=false`, `rolcreatedb=false`, `rolcreaterole=false` | Comprobado (`false / false / false`) | **APROBADO** |
| `GET /health` con PostgreSQL 18.6 activo (`verificar_health_laboratorio.js`) | `HTTP 200` (`status: "ok"`, `database: "ok"`) | `HTTP 200` sin exponer host ni credenciales | **APROBADO** |
| `GET /health` y `/api/*` con PostgreSQL inaccesible (modo degradado) | `HTTP 503` (`status: "degraded"`, `database: "unavailable"`) | `HTTP 503` en `/health` y `HTTP 503` en `/api/parks` | **APROBADO** |
| Arranque con `NODE_ENV=production` y `CORS_ALLOWED_ORIGINS` vacío o `*` | Rechazo controlado del arranque (código `!= 0`) | Ambos rechazados antes de abrir tráfico | **APROBADO** |
| CORS con origen exacto permitido vs. origen externo no autorizado | Cabecera `Access-Control-Allow-Origin` solo en origen permitido | Permitido: exacto; externo: `null` (bloqueado) | **APROBADO** |
| Cabeceras HTTP de seguridad en respuestas Express | `HSTS`, `nosniff`, `SAMEORIGIN`, `Referrer-Policy`, `no-store`, sin `X-Powered-By` | Todas presentes; `X-Powered-By: null` | **APROBADO** |
| `GET /api/reservations` sin token y con token inválido | `HTTP 401` (`{"error":"No autorizado"}`) | `401` sin token y `401` con token inválido | **APROBADO** |
| `GET /api/reservations` con `Bearer ADMIN_TOKEN` válido (`timingSafeEqual`) | `HTTP 200` (`status: "success"`) | `HTTP 200` con `Cache-Control: no-store` | **APROBADO** |
| Validaciones `POST /api/reservations` (campos faltantes, cantidad `0`, correo, fecha y teléfono inválidos) | `HTTP 400` sin insertar filas en PostgreSQL | `HTTP 400` en los 5 casos negativos | **APROBADO** |
| Creación de 3 reservaciones válidas y persistencia tras reinicio local | `HTTP 201` y `3/3` códigos UUID conservados en PostgreSQL | `3/3` antes y `3/3` después del reinicio | **APROBADO** |

> Evidencia estructurada: [EV_ROYNER_SEGURIDAD_Y_CAPACIDAD_PG.json](./EV_ROYNER_SEGURIDAD_Y_CAPACIDAD_PG.json). *(Nota: estas pruebas corresponden exclusivamente al laboratorio local con PostgreSQL 18.6 y no representan un redeploy en Laravel Cloud).*

---

## 3. Comprobación de HTTPS, TLS y cabeceras en el ambiente final (`Laravel Cloud`)

Mediante el script reproducible [verificar_https_y_carga_url_final.js](../../rendimiento/verificar_https_y_carga_url_final.js) se verificó en modo no destructivo la URL pública final **`https://web-sinac-production-khogar.laravel.cloud`** el `05/12/2026 04:40:22 UTC` (`04/12/2026 22:40:22 UTC-6`):

### 3.1. Certificado TLS y cifrado en tránsito
- **Validación estricta de cadena (`rejectUnauthorized: true`):** **`authorized: true`** (`authorizationError: null`).
- **Protocolo y suite negociada:** **`TLSv1.3`** con **`TLS_AES_256_GCM_SHA384`**.
- **Emisor (CA):** **`Google Trust Services` (`CN=WE1`, `C=US`)**.
- **Sujeto y SAN:** `CN=laravel.cloud` | `DNS:laravel.cloud, DNS:*.laravel.cloud` (cubre válidamente `web-sinac-production-khogar.laravel.cloud`).
- **Vigencia del certificado:** desde `Nov 29 22:22:16 2026 GMT` hasta `Feb 27 23:21:59 2027 GMT` (**`84` días restantes**, renovado automáticamente).
- **Huella SHA-256:** `7D:FB:00:7B:0D:A6:07:97:C7:E3:B1:AF:90:99:52:1D:37:88:CB:1A:F2:D2:EC:95:85:88:40:AA:F8:AB:F0:B6`.

### 3.2. Redirección HTTP → HTTPS, cabeceras y estado de endpoints públicos
- **Redirección forzada a HTTPS:** una petición en texto claro a `http://web-sinac-production-khogar.laravel.cloud/` respondió **`HTTP 301 Moved Permanently`** con `Location: https://web-sinac-production-khogar.laravel.cloud/`.
- **Cabeceras observadas en `https://web-sinac-production-khogar.laravel.cloud/` (`HTTP 200`):**
  - `Strict-Transport-Security`: `max-age=31536000; includeSubDomains`
  - `X-Content-Type-Options`: `nosniff`
  - `Referrer-Policy`: `strict-origin-when-cross-origin`
  - `X-Powered-By`: ausente (`null`)
  - `X-Frame-Options`: ausente en el *release* actualmente publicado en `main`; ya incorporada como `SAMEORIGIN` en `server/index.js` de esta rama para el siguiente despliegue.
- **Comprobación sin escritura sobre endpoints públicos en producción:**
  - `GET /api/conservation-areas`: **`HTTP 200`** (`status: "success"`).
  - `GET /api/reservations` (sin token): **`HTTP 401`** (confirma que el bloqueo de acceso no autorizado está activo en la URL pública).
  - `POST /api/reservations` con cuerpo vacío `{}`: **`HTTP 400`** en `188.58 ms` (`{"error":"Faltan campos requeridos (nombre, email, fecha_visita)"}`), sin insertar registros.
  - `GET /health`: devolvió `HTTP 200` con `text/html` (el *fallback* SPA de React), lo que confirma de forma transparente que la URL pública aún ejecuta el *release* de `main` previo al corte a PostgreSQL; el endpoint JSON `/health` (`200`/`503`) entrará en vigor al desplegar esta rama.

---

## 4. Auditoría del manejo de credenciales y secretos

Se realizó una revisión en tres niveles (código actual, configuración de exclusión y auditoría completa del historial de Git):

1. **Código fuente actual (`HEAD` de `integracion/prueba-main-v-entregable`):**
   - `server/db.js` exige variables de entorno (`DATABASE_URL` con validación TLS `rejectUnauthorized: true` y SNI para conexiones remotas, o `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` en laboratorio) y en caso de fallo de conexión solo registra `{ codigo, nombreHost }`, sin imprimir contraseñas ni `DATABASE_URL`.
   - `server/index.js` exige `ADMIN_TOKEN` no vacío al iniciar y compara el encabezado `Authorization: Bearer <token>` en tiempo constante mediante `crypto.timingSafeEqual`.
   - `pruebas/respaldo_restauracion/respaldo_postgresql.js` y `restauracion_postgresql.js` exigen `process.env.BACKUP_PASSPHRASE` y `DB_PASSWORD` por entorno (o `DPAPI` en los scripts PowerShell), sin valores por defecto en el código.
   - `.env.example` contiene únicamente nombres de variables vacías o banderas seguras (`SINAC_MIGRATION_AUTHORIZED=0`, `NODE_ENV=development`), sin credenciales reales.
2. **Reglas de exclusión (`.gitignore`):**
   - Excluye `.env` y `.env.*` (conservando `!.env.example`), bases locales (`*.sqlite*`, `*.db*`), volcados y respaldos cifrados (`*.dump`, `*.dump.enc`, `*.enc`, `*.gz`, `*.dpapi`, `*.sha256`), bitácoras (`*.log`, `*.bak`) y manifiestos JSON de respaldo/restauración.
3. **Auditoría del historial completo de Git (`git log --all --no-textconv -p`):**
   - **Resultado sobre secretos productivos:** **No se encontró ningún archivo `.env`, ninguna cadena `DATABASE_URL` con credenciales, ningún `ADMIN_TOKEN` real ni claves de API en todo el historial de commits del repositorio.**
   - **Hallazgos históricos documentados y mitigados:**
     - En el commit inicial `3357d35`, `database/seed.sql` incluyó un marcador ficticio no funcional (`'$2b$10$e8T73nK...dummyhash'`); además, el backend no utiliza la tabla `usuarios` para autenticación.
     - En los commits históricos de laboratorio `ffd7fbc` y `789d78f`, los scripts de respaldo tuvieron una frase de prueba por defecto (`*ClaveSegura!`), la cual fue **eliminada en los commits `03e13cc` y `88efed5`**. Como medida obligatoria de higiene criptográfica, **ninguna frase de paso que haya aparecido en commits históricos debe reutilizarse jamás** en respaldos nuevos ni en producción, y `ADMIN_TOKEN` debe rotarse en el gestor de variables de Laravel Cloud durante la ventana de corte autorizada.

---

## 5. Pruebas de carga, tiempos de respuesta, errores y capacidad del sistema

Para evaluar el comportamiento real sin contaminar datos en la nube y medir también la capacidad de escritura en PostgreSQL, se ejecutaron dos campañas complementarias y claramente diferenciadas:

### 5.1. Prueba escalonada de carga sobre la URL pública final (`https://web-sinac-production-khogar.laravel.cloud`)
- **Alcance y seguridad:** `1,400` solicitudes reales `GET` sobre HTTPS/TLS 1.3 distribuidas en 4 niveles progresivos de concurrencia (`5`, `10`, `20` y `35` usuarios concurrentes, `10` solicitudes por usuario en cada endpoint), **sin realizar escrituras en producción**.
- **Evidencia primaria:** [EV_ROYNER_HTTPS_Y_CARGA_URL_FINAL.json](./EV_ROYNER_HTTPS_Y_CARGA_URL_FINAL.json).

| Nivel (VUs) | Endpoint evaluado (HTTPS TLS 1.3) | Solicitudes | Exitosas (`200`) | Errores (`%`) | Throughput (`RPS`) | Mín (`ms`) | Promedio (`ms`) | P50 (`ms`) | P95 (`ms`) | P99 (`ms`) | Máx (`ms`) | Cumple P95 < 500 ms |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **5 VUs** | `GET /` (Página principal) | 50 | 50 | `0.00 %` | `36.95` | 63.74 | 122.72 | 121.15 | **222.28** | 224.10 | 224.10 | **SÍ** |
| **5 VUs** | `GET /api/conservation-areas` | 50 | 50 | `0.00 %` | `36.32` | 107.29 | 130.08 | 124.42 | **166.18** | 239.83 | 239.83 | **SÍ** |
| **10 VUs** | `GET /` (Página principal) | 100 | 100 | `0.00 %` | `77.55` | 67.57 | 115.10 | 113.91 | **167.68** | 224.92 | 273.56 | **SÍ** |
| **10 VUs** | `GET /api/conservation-areas` | 100 | 100 | `0.00 %` | `63.79` | 107.51 | 132.52 | 123.75 | **215.23** | 225.61 | 227.15 | **SÍ** |
| **20 VUs** | `GET /` (Página principal) | 200 | 200 | `0.00 %` | `138.59` | 61.39 | 123.81 | 116.83 | **189.11** | 227.10 | 273.71 | **SÍ** |
| **20 VUs** | `GET /api/conservation-areas` | 200 | 200 | `0.00 %` | `130.89` | 106.44 | 130.61 | 123.29 | **201.71** | 223.57 | 312.09 | **SÍ** |
| **35 VUs** | `GET /` (Página principal) | 350 | 350 | `0.00 %` | **`246.76`** | 61.23 | 120.29 | 114.81 | **169.77** | 295.35 | 342.69 | **SÍ** |
| **35 VUs** | `GET /api/conservation-areas` | 350 | 350 | `0.00 %` | **`230.82`** | 102.68 | 126.12 | 116.21 | **215.18** | 240.66 | 286.01 | **SÍ** |

### 5.2. Prueba escalonada de lectura y escritura concurrente en PostgreSQL 18.6 (Laboratorio local)
- **Alcance:** `2,100` solicitudes HTTP totales (`700` lecturas `GET /`, `700` escrituras reales `POST /api/reservations` y `700` consultas autenticadas `GET /api/reservations`) ejecutadas con [prueba_carga.js](../../rendimiento/prueba_carga.js) contra el backend Express + `pg` (`pool.max = 5`) conectado a PostgreSQL 18.6 (`sinac_lab_load_royner_v5`).
- **Evidencia primaria:** [EV_ROYNER_SEGURIDAD_Y_CAPACIDAD_PG.json](./EV_ROYNER_SEGURIDAD_Y_CAPACIDAD_PG.json).

| Nivel (VUs) | Endpoint (Express + PostgreSQL 18.6) | Solicitudes | Exitosas | Errores (`%`) | Throughput (`RPS`) | Promedio (`ms`) | P50 (`ms`) | P95 (`ms`) | P99 (`ms`) | Máx (`ms`) |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **5 VUs** | `GET /` | 100 | 100 | `0.00 %` | `850.90` | 4.78 | 3.66 | **11.06** | 21.63 | 42.05 |
| **5 VUs** | `POST /api/reservations` (INSERT PG) | 100 | 100 | `0.00 %` | `518.27` | 8.48 | 3.72 | **15.88** | 106.39 | 110.74 |
| **5 VUs** | `GET /api/reservations` (SELECT PG) | 100 | 100 | `0.00 %` | `761.49` | 6.41 | 5.76 | **7.67** | 22.33 | 22.83 |
| **10 VUs** | `GET /` | 200 | 200 | `0.00 %` | `1,328.11` | 6.26 | 4.81 | **19.04** | 28.91 | 41.59 |
| **10 VUs** | `POST /api/reservations` (INSERT PG) | 200 | 200 | `0.00 %` | `1,424.59` | 6.86 | 6.41 | **11.01** | 13.32 | 13.66 |
| **10 VUs** | `GET /api/reservations` (SELECT PG) | 200 | 200 | `0.00 %` | `496.11` | 19.13 | 19.39 | **25.84** | 27.54 | 31.11 |
| **20 VUs** | `GET /` | 400 | 400 | `0.00 %` | `1,594.68` | 11.12 | 8.95 | **22.42** | 32.45 | 46.55 |
| **20 VUs** | `POST /api/reservations` (INSERT PG) | 400 | 400 | `0.00 %` | **`2,292.37`** | 8.51 | 7.90 | **12.93** | 17.04 | 17.59 |
| **20 VUs** | `GET /api/reservations` (SELECT PG) | 400 | 400 | `0.00 %` | `238.35` | 80.06 | 80.76 | **122.49** | 137.10 | 142.31 |

- **Integridad poscarga en PostgreSQL 18.6:** de las `700` inserciones concurrentes acumuladas (`100 + 200 + 400`), se verificaron en PostgreSQL **`700` filas almacenadas**, **`700` códigos `SINAC-<UUID>` únicos**, **`0` duplicados** y **`0` escrituras perdidas**.

### 5.3. Análisis de capacidad soportada y cuellos de botella identificados
1. **Capacidad comprobada en la URL pública HTTPS (`Laravel Cloud`):**
   - El servicio sostuvo hasta **`35` usuarios concurrentes continuos** (`230.82` a `246.76` solicitudes/segundo) con **`0.00 %` de errores (`0` códigos `429` o `5xx`)** y una latencia estable gobernada por el RTT de red internacional hacia `us-east-1` (`P50` entre `113.9 ms` y `124.4 ms`; `P95` entre `166.2 ms` y `222.3 ms`), holgadamente por debajo del umbral de `500 ms` (`1,000 ms` en red pública). Para el volumen operativo estimado de un parque nacional del SINAC (decenas de visitantes concurrentes en horas pico), la capacidad de lectura y entrega HTTPS supera con amplio margen la demanda esperada.
2. **Capacidad transaccional en PostgreSQL 18.6 y recomendación de escalabilidad:**
   - En escritura (`POST /api/reservations`), el pool de `5` conexiones (`max: 5` en `server/db.js`) con generación UUID sin bloqueo sostuvo hasta **`20` clientes concurrentes** a **`2,292.37 RPS`** con **`P95 = 12.93 ms`** y **`0 %` de errores**.
   - En consulta administrativa (`GET /api/reservations`), se observó que al crecer la tabla de `100` a `700` registros, el `P95` subió de `7.67 ms` (`5 VUs`) a `122.49 ms` (`20 VUs`) porque el endpoint devuelve todas las filas (`SELECT ... FROM reservaciones ORDER BY id ASC`) sin paginación (`LIMIT / OFFSET`). Aunque cumple cómodamente el umbral (`122.49 ms < 500 ms`), se documenta como recomendación técnica incorporar paginación en `GET /api/reservations` cuando el histórico supere varios miles de reservaciones, evitando serializar respuestas JSON grandes a través del pool de `5` conexiones.
   - Asimismo, dado que la migración productiva a PostgreSQL en Laravel Cloud permanece sujeta a ventana de corte autorizada, la capacidad de escritura **en la nube conectada a Serverless Postgres** deberá revalidarse en `staging` una vez autorizado dicho entorno.

---

## 6. Comandos reproducibles para verificación manual y toma de capturas

Puedes ejecutar cualquiera de estos comandos en tu terminal (`PowerShell` o `CMD`) en la raíz del proyecto para tomar capturas propias sin exponer ningún secreto:

```powershell
# 1. Auditoría de vulnerabilidades (0 vulnerabilidades) y árbol de versiones corregidas
npm audit
npm explain react-router sharp source-map-js tar vite

# 2. Compilación de producción y validación sintáctica del servidor PostgreSQL
npm run build
node --check server/index.js
node --check server/db.js

# 3. Verificación de protección de archivos sensibles (.env y volcados)
git check-ignore -v .env .env.production backup.dump backup.dump.enc secreto.dpapi

# 4. Comprobación en vivo de HTTPS, TLS 1.3, redirección 301, cabeceras y carga de lectura sobre la URL final
node pruebas/rendimiento/verificar_https_y_carga_url_final.js
```
