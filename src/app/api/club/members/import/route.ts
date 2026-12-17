import { AppError, jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { listImportBatches, previewMemberImport } from '@/modules/membership/service';

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:import',
      allowReadOnlyTenant: true,
    });
    return jsonOk({ batches: await listImportBatches(ctx.tenant!.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:import',
    });

    const contentType = req.headers.get('content-type') || '';
    let filename = 'members.csv';
    let buffer: Buffer;

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!file || !(file instanceof File)) {
        throw new AppError('FILE_REQUIRED', 'Upload a CSV or XLSX file', 400);
      }
      filename = file.name || 'members.csv';
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      const json = (await req.json()) as { filename?: string; csvText?: string };
      if (!json.csvText) {
        throw new AppError('FILE_REQUIRED', 'Provide csvText or multipart file upload', 400);
      }
      filename = json.filename || 'members.csv';
      buffer = Buffer.from(json.csvText, 'utf8');
    }

    const preview = await previewMemberImport(ctx.tenant!.id, actorFromAuth(ctx), filename, buffer);
    return jsonOk(preview, 201);
  } catch (err) {
    return jsonError(err);
  }
}
