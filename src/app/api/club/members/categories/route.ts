import { z } from 'zod';
import { jsonError, jsonOk } from '@/lib/errors';
import { actorFromAuth, requireAuth } from '@/lib/auth-context';
import { createCategory, listCategories, updateCategory } from '@/modules/membership/service';

const createSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  description: z.string().optional(),
  defaultCreditThresholdMinor: z.number().int().nonnegative().nullable().optional(),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(2).optional(),
  description: z.string().nullable().optional(),
  defaultCreditThresholdMinor: z.number().int().nonnegative().nullable().optional(),
  isActive: z.boolean().optional(),
});

export async function GET() {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:read',
      allowReadOnlyTenant: true,
    });
    return jsonOk({ categories: await listCategories(ctx.tenant!.id) });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:write',
    });
    const body = createSchema.parse(await req.json());
    const category = await createCategory(ctx.tenant!.id, actorFromAuth(ctx), body);
    return jsonOk({ category }, 201);
  } catch (err) {
    return jsonError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await requireAuth({
      scope: 'TENANT',
      module: 'membership',
      permission: 'members:write',
    });
    const body = patchSchema.parse(await req.json());
    const category = await updateCategory(ctx.tenant!.id, actorFromAuth(ctx), body.id, body);
    return jsonOk({ category });
  } catch (err) {
    return jsonError(err);
  }
}
