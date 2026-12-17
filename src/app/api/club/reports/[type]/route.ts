import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { generateReportData } from '@/modules/reporting/service';

const VALID_TYPES = new Set([
  'membership',
  'subscriptions',
  'hospitality',
  'outstanding',
  'reconciliation',
]);

export async function GET(req: Request, context: { params: Promise<{ type: string }> }) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'reporting',
      permission: 'reports:read',
      allowReadOnlyTenant: true,
    });
    const { type } = await context.params;
    if (!VALID_TYPES.has(type)) {
      throw new AppError('INVALID_REPORT', `Unknown report type "${type}"`, 400);
    }
    const url = new URL(req.url);
    const data = await generateReportData(
      ctx.tenant!.id,
      type as 'membership' | 'subscriptions' | 'hospitality' | 'outstanding' | 'reconciliation',
      {
        from: url.searchParams.get('from') || undefined,
        to: url.searchParams.get('to') || undefined,
        status: url.searchParams.get('status') || undefined,
      }
    );
    return jsonOk(data);
  } catch (err) {
    return jsonError(err);
  }
}
