import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createTestDb,
  type DbClientHandle,
  withTenantContext,
  withUnscopedRoleContext,
  withSystemContext,
} from '@/db';
import { seedDatabase } from '@/db/seed-data';
import { members, membershipCategories } from '@/db/schema/membership';
import { payments } from '@/db/schema/payments';
import { dockets } from '@/db/schema/hospitality';
import { auditLogs } from '@/db/schema/audit';
import { tenants, users } from '@/db/schema';
import { resolveAuthFromToken, validateAuthContext } from '@/lib/auth-context';
import { hasPermission } from '@/lib/permissions';
import { createTenantStaff, loginWithPassword } from '@/modules/iam/service';
import { transitionTenantLifecycle } from '@/modules/platform/service';
import { generateReportData } from '@/modules/reporting/service';

describe('Multi-Tenant PostgreSQL RLS, Module Entitlements & RBAC Isolation', () => {
  let handle: DbClientHandle;
  let igcId: string;
  let viccId: string;

  beforeAll(async () => {
    handle = await createTestDb();
    const res = await seedDatabase(handle);
    igcId = res.igcId!;
    viccId = res.viccId!;
  });

  afterAll(async () => {
    await handle.close();
  });

  it('enforces PostgreSQL RLS on SELECT, UPDATE, and DELETE even without WHERE tenant_id', async () => {
    const igcMembers = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members),
      handle
    );
    const viccMembers = await withTenantContext(
      viccId,
      (tx) => tx.select().from(members),
      handle
    );

    expect(igcMembers.length).toBeGreaterThan(0);
    expect(viccMembers.length).toBeGreaterThan(0);
    expect(igcMembers.every((m) => m.tenantId === igcId)).toBe(true);
    expect(viccMembers.every((m) => m.tenantId === viccId)).toBe(true);

    const targetViccMember = viccMembers[0];

    // Tenant 1 trying to read, update, or delete Tenant 2's member ID directly gets 0 rows
    const crossReads = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.id, targetViccMember.id)),
      handle
    );
    expect(crossReads).toHaveLength(0);

    const crossUpdated = await withTenantContext(
      igcId,
      (tx) =>
        tx
          .update(members)
          .set({ firstName: 'Hacked' })
          .where(eq(members.id, targetViccMember.id))
          .returning(),
      handle
    );
    expect(crossUpdated).toHaveLength(0);

    const crossDeleted = await withTenantContext(
      igcId,
      (tx) => tx.delete(members).where(eq(members.id, targetViccMember.id)).returning(),
      handle
    );
    expect(crossDeleted).toHaveLength(0);

    // Tenant 2 payments & audit logs invisible from Tenant 1
    const igcDockets = await withTenantContext(igcId, (tx) => tx.select().from(dockets), handle);
    const viccDockets = await withTenantContext(viccId, (tx) => tx.select().from(dockets), handle);
    expect(igcDockets.length).toBeGreaterThan(0);
    expect(viccDockets).toHaveLength(0);

    const igcPayments = await withTenantContext(igcId, (tx) => tx.select().from(payments), handle);
    expect(igcPayments.every((p) => p.tenantId === igcId)).toBe(true);
  });

  it('denies reads and rejects inserts under clubpro_app when app.tenant_id is unset', async () => {
    const unscopedMembers = await withUnscopedRoleContext(
      (tx) => tx.select().from(members),
      handle
    );
    expect(unscopedMembers).toHaveLength(0);

    const [igcCat] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(membershipCategories).limit(1),
      handle
    );

    await expect(
      withUnscopedRoleContext(
        async (tx) => {
          await tx.insert(members).values({
            tenantId: igcId,
            memberId: 'UNSCOPED-999',
            firstName: 'Should',
            lastName: 'Fail',
            categoryId: igcCat.id,
          });
        },
        handle
      )
    ).rejects.toThrow();
  });

  it('allows identical Member ID "MEM-001" across two tenants without cross-exposure', async () => {
    const [igcOverlap] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'MEM-001')),
      handle
    );
    const [viccOverlap] = await withTenantContext(
      viccId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'MEM-001')),
      handle
    );

    expect(igcOverlap).toBeDefined();
    expect(viccOverlap).toBeDefined();
    expect(igcOverlap.id).not.toBe(viccOverlap.id);
    expect(igcOverlap.firstName).toBe('Kunle');
    expect(viccOverlap.firstName).toBe('Chidi');
  });

  it('enforces append-only immutability on audit_logs at the PostgreSQL level', async () => {
    const [logRow] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(auditLogs).limit(1),
      handle
    );
    expect(logRow).toBeDefined();

    await expect(
      withTenantContext(
        igcId,
        async (tx) => {
          await tx.update(auditLogs).set({ action: 'TAMPERED' }).where(eq(auditLogs.id, logRow.id));
        },
        handle
      )
    ).rejects.toThrow();

    await expect(
      withTenantContext(
        igcId,
        async (tx) => {
          await tx.delete(auditLogs).where(eq(auditLogs.id, logRow.id));
        },
        handle
      )
    ).rejects.toThrow();
  });

  it('enforces backend module entitlements (CP-008) when Tenant 2 requests Hospitality', async () => {
    const loginRes = await loginWithPassword(
      { email: 'admin@vicc.ng', password: 'ClubPro2026!', tenantSlug: 'vi-country-club' },
      handle
    );

    const [viccTenant] = await withSystemContext(
      (tx) => tx.select().from(tenants).where(eq(tenants.id, viccId)),
      handle
    );
    const [viccUser] = await withSystemContext(
      (tx) => tx.select().from(users).where(eq(users.id, loginRes.user.id)),
      handle
    );

    const fakeAuth = {
      sessionId: loginRes.sessionId,
      user: {
        id: viccUser.id,
        scope: viccUser.scope,
        tenantId: viccUser.tenantId,
        memberUuid: null,
        email: viccUser.email,
        fullName: viccUser.fullName,
        role: viccUser.role,
        customPermissions: viccUser.customPermissions,
        mfaEnabled: false,
      },
      tenant: {
        id: viccTenant.id,
        slug: viccTenant.slug,
        shortCode: viccTenant.shortCode,
        displayName: viccTenant.displayName,
        legalName: viccTenant.legalName,
        lifecycleStatus: viccTenant.lifecycleStatus,
        enabledModules: viccTenant.enabledModules,
        timezone: viccTenant.timezone,
        currency: viccTenant.currency,
        locale: viccTenant.locale,
        maxMembers: viccTenant.maxMembers,
        maxStaff: viccTenant.maxStaff,
      },
      tenantConfig: null,
      supportSession: null,
    };

    expect(() =>
      validateAuthContext(fakeAuth, {
        scope: 'TENANT',
        module: 'hospitality',
        permission: 'hospitality:order',
      })
    ).toThrow(/not enabled/i);

    // Core membership module IS entitled
    expect(() =>
      validateAuthContext(fakeAuth, {
        scope: 'TENANT',
        module: 'membership',
        permission: 'members:read',
      })
    ).not.toThrow();
  });

  it('prevents tenant admins from assigning platform roles or platform permissions (IAM-008)', async () => {
    const [gm] = await withSystemContext(
      (tx) => tx.select().from(users).where(eq(users.email, 'gm@ikejagolf.ng')),
      handle
    );
    const actor = { userId: gm.id, name: gm.fullName, role: gm.role };

    await expect(
      createTenantStaff(
        igcId,
        actor,
        {
          email: 'rogue@ikejagolf.ng',
          fullName: 'Rogue Admin',
          password: 'Password123!',
          role: 'PLATFORM_ADMIN',
        },
        handle
      )
    ).rejects.toThrow(/IAM-008/i);

    await expect(
      createTenantStaff(
        igcId,
        actor,
        {
          email: 'rogue2@ikejagolf.ng',
          fullName: 'Rogue Grant',
          password: 'Password123!',
          role: 'CLUB_ADMIN',
          customPermissions: { grant: ['platform:tenants'], revoke: [] },
        },
        handle
      )
    ).rejects.toThrow(/IAM-008/i);
  });

  it('enforces separation of payment recording and verification for Waiter role (HOS-013)', () => {
    const waiter = { scope: 'TENANT' as const, role: 'WAITER' as const };
    expect(hasPermission(waiter, 'hospitality:order')).toBe(true);
    expect(hasPermission(waiter, 'payments:record')).toBe(true);
    expect(hasPermission(waiter, 'payments:verify')).toBe(false);
    expect(hasPermission(waiter, 'hospitality:issue')).toBe(false);
    expect(hasPermission(waiter, 'hospitality:bill')).toBe(false);
  });

  it('keeps Club Pro SaaS billing completely separate from club member payment reports (CP-004 / PAY-010)', async () => {
    const recon = await generateReportData(igcId, 'reconciliation', undefined, handle);
    const refs = recon.rows.map((r) => String((r as Record<string, unknown>).paymentRef ?? ''));
    expect(refs.some((r) => r.startsWith('CPINV') || r.startsWith('CPAY'))).toBe(false);
    expect(refs.some((r) => r.startsWith('PAY-IGC'))).toBe(true);
  });

  it('blocks suspended tenant operations without deleting tenant data (CP-007)', async () => {
    const [ops] = await withSystemContext(
      (tx) => tx.select().from(users).where(eq(users.email, 'ops@clubpro.ng')),
      handle
    );
    const opsActor = { userId: ops.id, name: ops.fullName, role: ops.role };

    await transitionTenantLifecycle(opsActor, viccId, 'SUSPENDED', 'Overdue SaaS test', handle);

    await expect(
      loginWithPassword(
        { email: 'admin@vicc.ng', password: 'ClubPro2026!', tenantSlug: 'vi-country-club' },
        handle
      )
    ).rejects.toThrow(/suspended/i);

    // Data remains preserved in DB
    const preservedMembers = await withTenantContext(
      viccId,
      (tx) => tx.select().from(members),
      handle
    );
    expect(preservedMembers.length).toBe(4);

    // Restore to ACTIVE
    await transitionTenantLifecycle(opsActor, viccId, 'ACTIVE', 'Restored after test', handle);
  });
});
