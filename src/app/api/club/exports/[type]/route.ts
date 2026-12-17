import { AppError, jsonError } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { exportReportFile } from '@/modules/reporting/service';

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
      permission: 'reports:export',
      allowReadOnlyTenant: true,
    });
    const { type } = await context.params;
    if (!VALID_TYPES.has(type)) {
      throw new AppError('INVALID_REPORT', `Unknown export type "${type}"`, 400);
    }
    const url = new URL(req.url);
    const format = url.searchParams.get('format') === 'xlsx' ? 'xlsx' : 'csv';
    const file = await exportReportFile(
      ctx.tenant!.id,
      actorFromAuth(ctx),
      type as 'membership' | 'subscriptions' | 'hospitality' | 'outstanding' | 'reconciliation',
      format,
      {
        from: url.searchParams.get('from') || undefined,
        to: url.searchParams.get('to') || undefined,
        status: url.searchParams.get('status') || undefined,
      }
    );

    return new Response(new Uint8Array(file.body), {
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `attachment; filename="${file.filename}"`,
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
