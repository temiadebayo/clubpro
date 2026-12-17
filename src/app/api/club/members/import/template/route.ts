import { jsonError } from '@/lib/errors';
import { requireAuth } from '@/lib/auth-context';
import { buildMemberTemplateCsv, buildMemberTemplateXlsx } from '@/lib/csv-xlsx';

export async function GET(req: Request) {
  try {
    await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:import',
      allowReadOnlyTenant: true,
    });
    const url = new URL(req.url);
    const format = url.searchParams.get('format') === 'xlsx' ? 'xlsx' : 'csv';
    if (format === 'xlsx') {
      const buf = buildMemberTemplateXlsx();
      return new Response(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': 'attachment; filename="clubpro-member-import-template.xlsx"',
        },
      });
    }
    return new Response(buildMemberTemplateCsv(), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="clubpro-member-import-template.csv"',
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
