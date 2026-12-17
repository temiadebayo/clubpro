import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { commitEodReconciliation, getEodSummary } from '@/modules/hospitality/service';

const schema = z.object({
  operatingDate: z.string().optional(),
  dispositions: z.array(
    z.object({
      docketId: z.string().uuid(),
      docketRef: z.string(),
      status: z.string(),
      disposition: z.enum(['CARRY_FORWARD', 'ESCALATED', 'BILLED', 'SUPERVISOR_REVIEW']),
      note: z.string(),
    })
  ),
  notes: z.string().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:eod',
      allowReadOnlyTenant: true,
    });
    return jsonOk(await getEodSummary(ctx.tenant!.id));
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      permission: 'hospitality:eod',
    });
    const body = schema.parse(await req.json());
    const reconciliation = await commitEodReconciliation(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ reconciliation }, 201);
  } catch (err) {
    return jsonError(err);
  }
}
