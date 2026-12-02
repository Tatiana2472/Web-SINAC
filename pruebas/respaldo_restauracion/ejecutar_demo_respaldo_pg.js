import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// SEGURIDAD:
// Esta demostración permanece deshabilitada. No inicia ni detiene servidores,
// no crea ni elimina bases de datos y no conecta automáticamente a producción.
console.error('[SEGURIDAD] Demostración deshabilitada.');
console.error('Configuración pendiente: laboratorio PostgreSQL aislado, base nueva vacía y autorización explícita.');
console.error(`Archivo bloqueado: ${path.basename(__filename)} en ${__dirname}`);

process.exitCode = 1;
