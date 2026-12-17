import { jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { generateReportData } from '@/modules/reporting/service';
import { getClubDashboard } from '@/modules/reporting/service';

export async function GET() {
  try {
    const ctx = await requireAuth({ scope: 'TENANT', allowReadOnlyTenant: true });
    if (ctx.user.role === 'MEMBER' && !ctx.supportSession) {
      return jsonOk({ redirect: '/portal' });
    }
    const dashboard = await getClubDashboard(ctx.tenant!.id);
    const recon = await generateReportData(ctx.tenant!.id, 'reconciliation');
    return jsonOk({ ...dashboard, paymentMethodBreakdown: recon.byMethod });
  } catch (err) {
    return jsonError(err);
  }
}
