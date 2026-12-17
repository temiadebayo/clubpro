import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { getHospitalityDashboard } from '@/modules/hospitality/service';

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'hospitality',
      allowReadOnlyTenant: true,
    });
    return jsonOk(await getHospitalityDashboard(ctx.tenant!.id));
  } catch (err) {
    return jsonError(err);
  }
}
