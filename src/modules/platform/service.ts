import { asc, desc, eq, sql } from 'drizzle-orm';
import { type DbClientHandle, withPlatformContext, withSystemContext } from '@/db';
import {
  saasPlans,
  tenants,
  tenantConfigs,
  saasInvoices,
  saasPayments,
  supportSessions,
  users,
  sessions,
  accessSyncEvents,
  notifications,
  members,
  type ModuleKey,
  type TenantLifecycleStatus,
  type SaasInvoiceLineItem,
} from '@/db/schema';
import { generateOpaqueToken, hashPassword, hashToken } from '@/lib/crypto';
import { AppError } from '@/lib/errors';
import { generateSaasInvoiceRef, generateSaasPaymentRef } from '@/lib/references';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';

export function buildDefaultTenantConfigs(
  tenantDisplayName: string,
  contactEmail: string,
  contactPhone: string
): Omit<typeof tenantConfigs.$inferInsert, 'tenantId' | 'updatedAt'> {
  return {
    branding: {
      logoText: tenantDisplayName,
      primaryColor: '#0F3D2E',
      accentColor: '#B48A3E',
      supportEmail: contactEmail,
      supportPhone: contactPhone,
      address: '',
    },
    membershipPolicy: {
      allowSelfProfileEditFields: ['phone', 'email', 'address', 'emergencyContact', 'notificationPreferences'],
      allowDependants: true,
    },
    reminderPolicy: {
      initialDaysBefore: 30,
      weeklyStartDaysBefore: 21,
      dailyStartDaysBefore: 7,
      channels: ['IN_APP', 'EMAIL'] as Array<'IN_APP' | 'EMAIL' | 'SMS'>,
      approved: false,
      approvedAt: null,
      approvedBy: null,
    },
    gracePolicy: {
      durationHours: 48,
      eligibleCategoryCodes: ['FULL', 'LADIES', 'CORPORATE', 'COUNTRY'],
      permitAccessDuringGrace: true,
      approved: false,
      approvedAt: null,
      approvedBy: null,
    },
    accessPolicy: {
      stateAccessMap: {
        ACTIVE: 'PERMITTED' as const,
        EXPIRING_SOON: 'PERMITTED' as const,
        PENDING_PAYMENT: 'USE_PRIOR' as const,
        EXPIRED: 'RESTRICTED' as const,
        GRACE_PERIOD: 'PERMITTED' as const,
        SUSPENDED: 'RESTRICTED' as const,
        EXEMPTED: 'PERMITTED' as const,
      },
      providerType: 'SIMULATED' as const,
      providerConfig: { vendorName: 'ClubPro Gate Simulator' },
      simulateFailure: false,
    },
    hospitalityPolicy: {
      allowMultipleOpenDockets: false,
      defaultCreditThresholdMinor: 5000000, // ₦50,000.00 configurable baseline
      warningThresholdPercent: 80,
      requireDualControlPaymentVerification: true,
      acceptedPaymentMethods: ['CASH', 'POS_CARD', 'BANK_TRANSFER'] as Array<
        'CASH' | 'POS_CARD' | 'BANK_TRANSFER' | 'ONLINE_GATEWAY'
      >,
      eodCloseTime: '23:00',
      eodOpenTabPolicy: 'SUPERVISOR_REVIEW' as const,
      approved: false,
      approvedAt: null,
      approvedBy: null,
    },
    paymentPolicy: {
      gatewayProvider: 'SANDBOX' as const,
      acceptedOfflineMethods: ['CASH', 'POS_CARD', 'BANK_TRANSFER'] as Array<
        'CASH' | 'POS_CARD' | 'BANK_TRANSFER'
      >,
    },
    notificationPolicy: {
      enabledChannels: ['IN_APP', 'EMAIL', 'SMS'] as Array<'IN_APP' | 'EMAIL' | 'SMS'>,
      emailSenderName: tenantDisplayName,
      smsSenderId: 'ClubPro',
    },
    sessionPolicy: {
      idleTimeoutMinutes: 480,
      absoluteTimeoutHours: 24,
      requireMfaForPrivileged: false,
    },
  };
}

export async function getPlatformDashboard(handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    const allTenants = await tx.select().from(tenants).orderBy(asc(tenants.displayName));
    const plans = await tx.select().from(saasPlans);
    const invoices = await tx.select().from(saasInvoices).orderBy(desc(saasInvoices.issuedAt));
    const recentSupport = await tx
      .select()
      .from(supportSessions)
      .orderBy(desc(supportSessions.startedAt))
      .limit(10);

    // Operational health only — NO member financial records exposed (CP-005 / RPT-007)
    const [failedSyncRes] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(accessSyncEvents)
      .where(eq(accessSyncEvents.status, 'FAILED'));
    const [failedNotifRes] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(eq(notifications.deliveryStatus, 'FAILED'));

    const memberCountRows = await tx
      .select({ tenantId: members.tenantId, count: sql<number>`count(*)::int` })
      .from(members)
      .groupBy(members.tenantId);

    const memberCountsByTenant = new Map(memberCountRows.map((r) => [r.tenantId, r.count]));
    const planMap = new Map(plans.map((p) => [p.id, p]));

    const statusCounts: Record<string, number> = {};
    for (const t of allTenants) {
      statusCounts[t.lifecycleStatus] = (statusCounts[t.lifecycleStatus] ?? 0) + 1;
    }

    const totalSaasBilledMinor = invoices.reduce((s, i) => s + Number(i.totalMinor), 0);
    const totalSaasCollectedMinor = invoices.reduce((s, i) => s + Number(i.paidMinor), 0);

    return {
      summary: {
        totalTenants: allTenants.length,
        statusCounts,
        totalSaasBilledMinor,
        totalSaasCollectedMinor,
        failedAccessSyncCount: failedSyncRes?.count ?? 0,
        failedNotificationCount: failedNotifRes?.count ?? 0,
      },
      tenants: allTenants.map((t) => ({
        ...t,
        planCode: planMap.get(t.saasPlanId)?.code ?? 'CUSTOM',
        planName: planMap.get(t.saasPlanId)?.name ?? 'Custom',
        memberCount: memberCountsByTenant.get(t.id) ?? 0,
      })),
      plans,
      recentInvoices: invoices.slice(0, 10),
      recentSupportSessions: recentSupport,
    };
  }, handleOverride);
}

export async function listSaasPlans(handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    return tx.select().from(saasPlans).orderBy(asc(saasPlans.annualFeeMinor));
  }, handleOverride);
}

export async function listTenants(handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    const rows = await tx.select().from(tenants).orderBy(asc(tenants.displayName));
    const plans = await tx.select().from(saasPlans);
    const planMap = new Map(plans.map((p) => [p.id, p]));
    return rows.map((t) => ({
      ...t,
      planCode: planMap.get(t.saasPlanId)?.code ?? 'CORE',
      planName: planMap.get(t.saasPlanId)?.name ?? 'Core',
    }));
  }, handleOverride);
}

export interface ProvisionTenantInput {
  slug: string;
  shortCode: string;
  legalName: string;
  displayName: string;
  planCode: string;
  lifecycleStatus?: TenantLifecycleStatus;
  enabledModules?: ModuleKey[];
  timezone?: string;
  currency?: string;
  locale?: string;
  primaryContactName: string;
  primaryContactEmail: string;
  primaryContactPhone: string;
  billingContactEmail?: string;
  initialAdminEmail: string;
  initialAdminName: string;
  initialAdminPassword: string;
  createInitialInvoice?: boolean;
}

export async function provisionTenant(
  actor: AuditActor,
  input: ProvisionTenantInput,
  handleOverride?: DbClientHandle
) {
  const slug = input.slug.trim().toLowerCase();
  const shortCode = input.shortCode.trim().toUpperCase();

  return withSystemContext(async (tx) => {
    const [plan] = await tx
      .select()
      .from(saasPlans)
      .where(eq(saasPlans.code, input.planCode.toUpperCase()))
      .limit(1);
    if (!plan) {
      throw new AppError('PLAN_NOT_FOUND', `Unknown SaaS plan "${input.planCode}"`, 404);
    }

    const [dup] = await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug)).limit(1);
    if (dup) {
      throw new AppError('DUPLICATE_TENANT', `Tenant slug "${slug}" already exists`, 409);
    }

    const now = new Date();
    const oneYearLater = new Date(now);
    oneYearLater.setUTCFullYear(oneYearLater.getUTCFullYear() + 1);

    const enabledModules = input.enabledModules ?? plan.defaultModules;

    const [tenant] = await tx
      .insert(tenants)
      .values({
        slug,
        shortCode,
        legalName: input.legalName.trim(),
        displayName: input.displayName.trim(),
        lifecycleStatus: input.lifecycleStatus ?? 'PILOT_TRIAL',
        saasPlanId: plan.id,
        enabledModules,
        maxMembers: plan.maxMembers,
        maxStaff: plan.maxStaff,
        supportTier: plan.code === 'ENTERPRISE' ? 'PRIORITY' : 'STANDARD',
        timezone: input.timezone ?? 'Africa/Lagos',
        currency: input.currency ?? 'NGN',
        locale: input.locale ?? 'en-NG',
        primaryContactName: input.primaryContactName.trim(),
        primaryContactEmail: input.primaryContactEmail.trim().toLowerCase(),
        primaryContactPhone: input.primaryContactPhone.trim(),
        billingContactEmail: (input.billingContactEmail || input.primaryContactEmail).trim().toLowerCase(),
        licenceStartAt: now,
        licenceEndAt: oneYearLater,
      })
      .returning();

    const defaults = buildDefaultTenantConfigs(
      tenant.displayName,
      tenant.primaryContactEmail,
      tenant.primaryContactPhone
    );
    await tx.insert(tenantConfigs).values({
      tenantId: tenant.id,
      ...defaults,
    });

    const [adminUserRow] = await tx
      .insert(users)
      .values({
        scope: 'TENANT',
        tenantId: tenant.id,
        email: input.initialAdminEmail.trim().toLowerCase(),
        fullName: input.initialAdminName.trim(),
        phone: input.primaryContactPhone.trim(),
        passwordHash: hashPassword(input.initialAdminPassword),
        role: 'CLUB_ADMIN',
        customPermissions: { grant: [], revoke: [] },
        isActive: true,
      })
      .returning();
    const adminUser = {
      id: adminUserRow.id,
      email: adminUserRow.email,
      fullName: adminUserRow.fullName,
      role: adminUserRow.role,
    };

    let invoice = null;
    if (input.createInitialInvoice !== false) {
      const lineItems: SaasInvoiceLineItem[] = [
        {
          type: 'ANNUAL_LICENCE',
          description: `Club Pro ${plan.name} Annual Licence (${tenant.displayName})`,
          amountMinor: plan.annualFeeMinor,
        },
      ];
      const [inv] = await tx
        .insert(saasInvoices)
        .values({
          invoiceRef: generateSaasInvoiceRef(),
          tenantId: tenant.id,
          termStart: now,
          termEnd: oneYearLater,
          lineItems,
          totalMinor: plan.annualFeeMinor,
          paidMinor: 0,
          currency: plan.currency,
          status: 'ISSUED',
          dueAt: new Date(now.getTime() + 14 * 86_400_000),
        })
        .returning();
      invoice = inv;
    }

    await writeAuditLog(tx, {
      tenantId: tenant.id,
      actor,
      category: 'PLATFORM',
      action: 'TENANT_PROVISIONED',
      targetType: 'TENANT',
      targetId: tenant.id,
      targetLabel: `${tenant.displayName} (${tenant.slug})`,
      afterState: {
        lifecycleStatus: tenant.lifecycleStatus,
        planCode: plan.code,
        enabledModules,
      },
    });

    return { tenant, adminUser, invoice };
  }, handleOverride);
}

export async function updateTenantEntitlements(
  actor: AuditActor,
  tenantId: string,
  input: {
    planCode?: string;
    enabledModules?: ModuleKey[];
    maxMembers?: number;
    maxStaff?: number;
    supportTier?: string;
    reason?: string;
  },
  handleOverride?: DbClientHandle
) {
  return withPlatformContext(async (tx) => {
    const [existing] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!existing) throw new AppError('NOT_FOUND', 'Tenant not found', 404);

    let saasPlanId = existing.saasPlanId;
    let planModules = existing.enabledModules;
    if (input.planCode) {
      const [plan] = await tx
        .select()
        .from(saasPlans)
        .where(eq(saasPlans.code, input.planCode.toUpperCase()))
        .limit(1);
      if (!plan) throw new AppError('PLAN_NOT_FOUND', `Unknown plan "${input.planCode}"`, 404);
      saasPlanId = plan.id;
      planModules = plan.defaultModules;
    }

    const [updated] = await tx
      .update(tenants)
      .set({
        saasPlanId,
        enabledModules: input.enabledModules ?? planModules,
        maxMembers: input.maxMembers ?? existing.maxMembers,
        maxStaff: input.maxStaff ?? existing.maxStaff,
        supportTier: input.supportTier ?? existing.supportTier,
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, tenantId))
      .returning();

    await writeAuditLog(tx, {
      tenantId: existing.id,
      actor,
      category: 'PLATFORM',
      action: 'TENANT_ENTITLEMENTS_UPDATED',
      targetType: 'TENANT',
      targetId: existing.id,
      targetLabel: existing.displayName,
      reason: input.reason ?? 'Plan/entitlement update',
      beforeState: {
        saasPlanId: existing.saasPlanId,
        enabledModules: existing.enabledModules,
        maxMembers: existing.maxMembers,
      },
      afterState: {
        saasPlanId: updated.saasPlanId,
        enabledModules: updated.enabledModules,
        maxMembers: updated.maxMembers,
      },
    });

    return updated;
  }, handleOverride);
}

export async function transitionTenantLifecycle(
  actor: AuditActor,
  tenantId: string,
  targetStatus: TenantLifecycleStatus,
  reason: string,
  handleOverride?: DbClientHandle
) {
  if (!reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required for tenant lifecycle transitions', 400);
  }
  return withPlatformContext(async (tx) => {
    const [existing] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!existing) throw new AppError('NOT_FOUND', 'Tenant not found', 404);

    const [updated] = await tx
      .update(tenants)
      .set({ lifecycleStatus: targetStatus, updatedAt: new Date() })
      .where(eq(tenants.id, tenantId))
      .returning();

    if (targetStatus === 'SUSPENDED' || targetStatus === 'ARCHIVED') {
      await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.tenantId, tenantId));
    }

    await writeAuditLog(tx, {
      tenantId: existing.id,
      actor,
      category: 'PLATFORM',
      action: 'TENANT_LIFECYCLE_CHANGED',
      targetType: 'TENANT',
      targetId: existing.id,
      targetLabel: existing.displayName,
      reason,
      beforeState: { lifecycleStatus: existing.lifecycleStatus },
      afterState: { lifecycleStatus: updated.lifecycleStatus },
    });

    return updated;
  }, handleOverride);
}

export async function listSaasInvoices(tenantId?: string, handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    const invs = tenantId
      ? await tx
          .select()
          .from(saasInvoices)
          .where(eq(saasInvoices.tenantId, tenantId))
          .orderBy(desc(saasInvoices.issuedAt))
      : await tx.select().from(saasInvoices).orderBy(desc(saasInvoices.issuedAt));
    const allTenants = await tx.select({ id: tenants.id, displayName: tenants.displayName, slug: tenants.slug }).from(tenants);
    const tenantMap = new Map(allTenants.map((t) => [t.id, t]));
    return invs.map((inv) => ({
      ...inv,
      tenantName: tenantMap.get(inv.tenantId)?.displayName ?? 'Unknown',
      tenantSlug: tenantMap.get(inv.tenantId)?.slug ?? '',
    }));
  }, handleOverride);
}

export async function createSaasInvoice(
  actor: AuditActor,
  input: {
    tenantId: string;
    termStart: Date;
    termEnd: Date;
    dueAt: Date;
    lineItems: SaasInvoiceLineItem[];
  },
  handleOverride?: DbClientHandle
) {
  const totalMinor = input.lineItems.reduce((sum, item) => sum + item.amountMinor, 0);
  if (totalMinor <= 0) {
    throw new AppError('INVALID_INVOICE', 'SaaS invoice total must be greater than zero', 400);
  }
  return withPlatformContext(async (tx) => {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
    if (!tenant) throw new AppError('NOT_FOUND', 'Tenant not found', 404);

    const [invoice] = await tx
      .insert(saasInvoices)
      .values({
        invoiceRef: generateSaasInvoiceRef(),
        tenantId: tenant.id,
        termStart: input.termStart,
        termEnd: input.termEnd,
        lineItems: input.lineItems,
        totalMinor,
        paidMinor: 0,
        currency: tenant.currency,
        status: 'ISSUED',
        dueAt: input.dueAt,
      })
      .returning();

    await writeAuditLog(tx, {
      tenantId: tenant.id,
      actor,
      category: 'PLATFORM',
      action: 'SAAS_INVOICE_CREATED',
      targetType: 'SAAS_INVOICE',
      targetId: invoice.id,
      targetLabel: invoice.invoiceRef,
      afterState: { totalMinor: invoice.totalMinor, lineItems: input.lineItems },
    });

    return invoice;
  }, handleOverride);
}

export async function recordSaasPayment(
  actor: AuditActor,
  invoiceId: string,
  input: { amountMinor: number; method: string; notes?: string },
  handleOverride?: DbClientHandle
) {
  if (input.amountMinor <= 0) {
    throw new AppError('INVALID_AMOUNT', 'Payment amount must be positive', 400);
  }
  return withPlatformContext(async (tx) => {
    const [inv] = await tx.select().from(saasInvoices).where(eq(saasInvoices.id, invoiceId)).limit(1);
    if (!inv) throw new AppError('NOT_FOUND', 'SaaS invoice not found', 404);

    const [payment] = await tx
      .insert(saasPayments)
      .values({
        saasInvoiceId: inv.id,
        tenantId: inv.tenantId,
        paymentRef: generateSaasPaymentRef(),
        amountMinor: input.amountMinor,
        method: input.method,
        recordedByUserId: actor.userId,
        notes: input.notes ?? null,
      })
      .returning();

    const newPaidMinor = Number(inv.paidMinor) + input.amountMinor;
    const newStatus = newPaidMinor >= Number(inv.totalMinor) ? 'PAID' : 'PARTIALLY_PAID';

    const [updatedInv] = await tx
      .update(saasInvoices)
      .set({ paidMinor: newPaidMinor, status: newStatus, updatedAt: new Date() })
      .where(eq(saasInvoices.id, inv.id))
      .returning();

    if (newStatus === 'PAID') {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, inv.tenantId)).limit(1);
      if (tenant && (tenant.lifecycleStatus === 'PAST_DUE' || tenant.lifecycleStatus === 'PROVISIONING')) {
        await tx
          .update(tenants)
          .set({
            lifecycleStatus: 'ACTIVE',
            licenceStartAt: inv.termStart,
            licenceEndAt: inv.termEnd,
            updatedAt: new Date(),
          })
          .where(eq(tenants.id, tenant.id));
      }
    }

    await writeAuditLog(tx, {
      tenantId: inv.tenantId,
      actor,
      category: 'PLATFORM',
      action: 'SAAS_PAYMENT_RECORDED',
      targetType: 'SAAS_INVOICE',
      targetId: inv.id,
      targetLabel: inv.invoiceRef,
      afterState: { paymentRef: payment.paymentRef, amountMinor: payment.amountMinor, status: newStatus },
    });

    return { payment, invoice: updatedInv };
  }, handleOverride);
}

export async function startSupportSession(
  actor: AuditActor,
  tenantId: string,
  purpose: string,
  ticketRef: string,
  durationMinutes = 30,
  handleOverride?: DbClientHandle
) {
  if (!purpose.trim() || !ticketRef.trim()) {
    throw new AppError('SUPPORT_REASON_REQUIRED', 'Purpose and ticket reference are required for support access', 400);
  }
  return withSystemContext(async (tx) => {
    const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    if (!tenant) throw new AppError('NOT_FOUND', 'Tenant not found', 404);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationMinutes * 60_000);

    const [supportSess] = await tx
      .insert(supportSessions)
      .values({
        platformUserId: actor.userId,
        tenantId: tenant.id,
        purpose: purpose.trim(),
        ticketRef: ticketRef.trim(),
        startedAt: now,
        expiresAt,
        status: 'ACTIVE',
      })
      .returning();

    const rawToken = generateOpaqueToken(32);
    await tx.insert(sessions).values({
      tokenHash: hashToken(rawToken),
      userId: actor.userId,
      tenantId: tenant.id,
      supportSessionId: supportSess.id,
      expiresAt,
      lastActiveAt: now,
      userAgent: 'ClubPro-Support-Session',
    });

    await writeAuditLog(tx, {
      tenantId: tenant.id,
      actor: { ...actor, supportSessionId: supportSess.id },
      category: 'PLATFORM',
      action: 'SUPPORT_SESSION_STARTED',
      targetType: 'SUPPORT_SESSION',
      targetId: supportSess.id,
      targetLabel: `${tenant.displayName} (${ticketRef})`,
      reason: purpose,
      afterState: { expiresAt: expiresAt.toISOString(), ticketRef },
    });

    return { supportSession: supportSess, sessionToken: rawToken, tenant };
  }, handleOverride);
}

export async function endSupportSession(
  actor: AuditActor,
  supportSessionId: string,
  handleOverride?: DbClientHandle
) {
  return withSystemContext(async (tx) => {
    const [existing] = await tx
      .select()
      .from(supportSessions)
      .where(eq(supportSessions.id, supportSessionId))
      .limit(1);
    if (!existing) throw new AppError('NOT_FOUND', 'Support session not found', 404);

    const now = new Date();
    const [ended] = await tx
      .update(supportSessions)
      .set({ status: 'ENDED', endedAt: now })
      .where(eq(supportSessions.id, existing.id))
      .returning();

    await tx
      .update(sessions)
      .set({ revokedAt: now })
      .where(eq(sessions.supportSessionId, existing.id));

    await writeAuditLog(tx, {
      tenantId: existing.tenantId,
      actor,
      category: 'PLATFORM',
      action: 'SUPPORT_SESSION_ENDED',
      targetType: 'SUPPORT_SESSION',
      targetId: existing.id,
      targetLabel: existing.ticketRef,
    });

    return ended;
  }, handleOverride);
}

export async function listSupportSessions(handleOverride?: DbClientHandle) {
  return withPlatformContext(async (tx) => {
    const rows = await tx.select().from(supportSessions).orderBy(desc(supportSessions.startedAt)).limit(50);
    const allTenants = await tx.select({ id: tenants.id, displayName: tenants.displayName }).from(tenants);
    const map = new Map(allTenants.map((t) => [t.id, t.displayName]));
    return rows.map((r) => ({ ...r, tenantName: map.get(r.tenantId) ?? 'Unknown' }));
  }, handleOverride);
}
