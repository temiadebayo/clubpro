import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { getPlatformJobsStatus, runTenantMaintenanceJobs } from '@/modules/jobs/service';
import { queryPlatformAuditLogs } from '@/modules/audit/service';

const triggerSchema = z.object({ tenantId: z.string().uuid() });

export async function GET() {
  try {
    await requireAuth({ scope: 'PLATFORM', permission: 'platform:ops' });
    const [jobs, auditLogs] = await Promise.all([
      getPlatformJobsStatus(),
      queryPlatformAuditLogs({ limit: 50 }),
    ]);
    return jsonOk({ ...jobs, auditLogs });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({ scope: 'PLATFORM', permission: 'platform:ops' });
    const body = triggerSchema.parse(await req.json());
    const result = await runTenantMaintenanceJobs(body.tenantId, actorFromAuth(ctx));
    return jsonOk(result);
  } catch (err) {
    return jsonError(err);
  }
}
