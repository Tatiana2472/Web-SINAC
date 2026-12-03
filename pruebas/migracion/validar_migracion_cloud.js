import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const urlArg = process.argv.find((arg) => arg.startsWith('--url='));
const urlBase = urlArg ? urlArg.slice('--url='.length).replace(/\/$/, '') : null;

const checks = {
  productionDatabaseProvisioned: 'PENDIENTE',
  productionBackupVerified: 'PENDIENTE',
  productionMaintenanceWindowAuthorized: 'PENDIENTE',
  migrationExecutedWithExplicitAuthorization: 'PENDIENTE',
  sourceReservationCountCaptured: 'PENDIENTE',
  targetReservationCountAndCodesVerified: 'PENDIENTE',
  redeployPersistenceVerified: 'PENDIENTE',
  adminTokenRotated: 'PENDIENTE',
  adminEndpointWithoutToken: 'PENDIENTE',
  adminEndpointWithRotatedToken: 'PENDIENTE',
  rollbackPlanAvailable: 'PENDIENTE',
  productionApprovedByEvidence: 'NO_APROBADO',
};

async function run() {
  const report = {
    timestamp: new Date().toISOString(),
    scope: 'Laravel Cloud; no deployment or production mutation was executed',
    urlConfigured: Boolean(urlBase),
    checks,
  };

  if (urlBase) {
    if (!/^https:\/\//i.test(urlBase)) {
      throw new Error('Solo se permite una URL HTTPS para comprobaciones reales de Laravel Cloud');
    }

    if (!process.env.SINAC_CLOUD_READ_AUTHORIZED || process.env.SINAC_CLOUD_READ_AUTHORIZED !== '1') {
      throw new Error('Lectura bloqueada: configure SINAC_CLOUD_READ_AUTHORIZED=1 explícitamente');
    }

    if (process.env.ADMIN_TOKEN) {
      const response = await fetch(`${urlBase}/api/reservations`, {
        headers: { Authorization: `Bearer ${process.env.ADMIN_TOKEN}` },
        signal: AbortSignal.timeout(15000),
      });
      report.cloudAdminEndpointStatus = response.status;
      report.checks.adminEndpointWithRotatedToken = response.status === 200 ? 'COMPROBADO' : 'PENDIENTE';

      const unauthenticated = await fetch(`${urlBase}/api/reservations`, {
        signal: AbortSignal.timeout(15000),
      });
      report.cloudAdminEndpointWithoutTokenStatus = unauthenticated.status;
      report.checks.adminEndpointWithoutToken = unauthenticated.status === 401 ? 'COMPROBADO' : 'PENDIENTE';
    } else {
      report.cloudAdminEndpointStatus = 'NO_EJECUTADO_SIN_ADMIN_TOKEN';
    }

    const areas = await fetch(`${urlBase}/api/conservation-areas`, { signal: AbortSignal.timeout(15000) });
    report.cloudPublicEndpointStatus = areas.status;
  }

  const outDir = path.join(__dirname, 'evidencias');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'checklist_migracion_cloud.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

run().catch((error) => {
  console.error(`[ERROR] ${error.message}`);
  process.exit(1);
});
