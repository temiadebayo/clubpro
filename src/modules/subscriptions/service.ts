import { and, asc, eq } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withTenantContext } from '@/db';
import {
  subscriptionPlans,
  memberSubscriptions,
  subscriptionEvents,
  reminderLogs,
  type BillingPeriod,
  type RenewalRule,
  type SubscriptionStatus,
} from '@/db/schema/subscriptions';
import { members, membershipCategories } from '@/db/schema/membership';
import { payments } from '@/db/schema/payments';
import { tenantConfigs, tenants } from '@/db/schema/platform';
import { AppError } from '@/lib/errors';
import { generatePaymentRef } from '@/lib/references';
import { formatMoney } from '@/lib/money';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';
import { recalculateAccessEligibility } from '@/modules/access/service';
import { dispatchNotification } from '@/modules/notifications/service';

export async function listSubscriptionPlans(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      return tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.tenantId, tenantId))
        .orderBy(asc(subscriptionPlans.name));
    },
    handleOverride
  );
}

export async function createSubscriptionPlan(
  tenantId: string,
  actor: AuditActor,
  input: {
    code: string;
    name: string;
    categoryId?: string | null;
    billingPeriod: BillingPeriod;
    durationDays: number;
    feeMinor: number;
    renewalRule?: RenewalRule;
  },
  handleOverride?: DbClientHandle
) {
  const code = input.code.trim().toUpperCase();
  if (input.feeMinor < 0 || input.durationDays <= 0) {
    throw new AppError('INVALID_PLAN', 'Plan fee must be >= 0 and durationDays > 0', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [dup] = await tx
        .select({ id: subscriptionPlans.id })
        .from(subscriptionPlans)
        .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.code, code)))
        .limit(1);
      if (dup) throw new AppError('DUPLICATE_PLAN', `Plan code "${code}" already exists`, 409);

      const [plan] = await tx
        .insert(subscriptionPlans)
        .values({
          tenantId,
          code,
          name: input.name.trim(),
          categoryId: input.categoryId ?? null,
          billingPeriod: input.billingPeriod,
          durationDays: input.durationDays,
          feeMinor: input.feeMinor,
          renewalRule: input.renewalRule ?? 'EXTEND_FROM_EXPIRY',
          isActive: true,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'SUBSCRIPTION',
        action: 'SUBSCRIPTION_PLAN_CREATED',
        targetType: 'SUBSCRIPTION_PLAN',
        targetId: plan.id,
        targetLabel: `${plan.code} (${formatMoney(plan.feeMinor)})`,
      });

      return plan;
    },
    handleOverride
  );
}

export async function updateSubscriptionPlan(
  tenantId: string,
  actor: AuditActor,
  planId: string,
  input: {
    name?: string;
    feeMinor?: number;
    durationDays?: number;
    renewalRule?: RenewalRule;
    isActive?: boolean;
    reason: string;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.reason?.trim()) {
    throw new AppError('REASON_REQUIRED', 'Reason is required when changing a subscription plan or fee', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(subscriptionPlans)
        .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.id, planId)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Subscription plan not found', 404);

      // SUB-003: Updating plan fee only affects future charges; existing member_subscriptions.feeSnapshotMinor is untouched
      const [updated] = await tx
        .update(subscriptionPlans)
        .set({
          name: input.name?.trim() ?? existing.name,
          feeMinor: input.feeMinor !== undefined ? input.feeMinor : existing.feeMinor,
          durationDays: input.durationDays ?? existing.durationDays,
          renewalRule: input.renewalRule ?? existing.renewalRule,
          isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(subscriptionPlans.id, existing.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'SUBSCRIPTION',
        action: 'SUBSCRIPTION_PLAN_UPDATED',
        targetType: 'SUBSCRIPTION_PLAN',
        targetId: updated.id,
        targetLabel: updated.code,
        reason: input.reason,
        beforeState: { feeMinor: existing.feeMinor, name: existing.name },
        afterState: { feeMinor: updated.feeMinor, name: updated.name },
      });

      return updated;
    },
    handleOverride
  );
}

export async function listSubscriptions(
  tenantId: string,
  filters?: { status?: string; expiringWithinDays?: number },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const subs = await tx
        .select()
        .from(memberSubscriptions)
        .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.isCurrent, true)))
        .orderBy(asc(memberSubscriptions.expiryDate));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const cats = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));
      const plans = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const catMap = new Map(cats.map((c) => [c.id, c]));
      const planMap = new Map(plans.map((p) => [p.id, p]));
      const now = Date.now();

      return subs
        .map((s) => {
          const m = memberMap.get(s.memberUuid);
          const p = planMap.get(s.planId);
          const cat = m ? catMap.get(m.categoryId) : undefined;
          const daysRemaining = Math.ceil((s.expiryDate.getTime() - now) / 86_400_000);
          return {
            ...s,
            memberId: m?.memberId ?? '',
            memberName: m ? `${m.firstName} ${m.lastName}` : '',
            memberEmail: m?.email ?? null,
            memberStanding: m?.standing ?? 'ACTIVE',
            categoryName: cat?.name ?? '',
            planCode: p?.code ?? '',
            planName: p?.name ?? '',
            currentPlanFeeMinor: p?.feeMinor ?? s.feeSnapshotMinor,
            daysRemaining,
          };
        })
        .filter((item) => {
          if (filters?.status && item.status !== filters.status) return false;
          if (
            filters?.expiringWithinDays !== undefined &&
            item.daysRemaining > filters.expiringWithinDays
          ) {
            return false;
          }
          return true;
        });
    },
    handleOverride
  );
}

export async function assignMemberSubscription(
  tenantId: string,
  actor: AuditActor,
  input: {
    memberUuid: string;
    planId: string;
    startDate?: Date;
    expiryDate?: Date;
    discountOrOverrideMinor?: number;
    overrideReason?: string;
    status?: SubscriptionStatus;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberUuid)))
        .limit(1);
      if (!member) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.id, input.planId)))
        .limit(1);
      if (!plan) throw new AppError('PLAN_NOT_FOUND', 'Subscription plan not found', 404);

      const start = input.startDate ?? new Date();
      const expiry =
        input.expiryDate ?? new Date(start.getTime() + plan.durationDays * 86_400_000);
      const effectiveFee = Math.max(0, plan.feeMinor - (input.discountOrOverrideMinor ?? 0));
      const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / 86_400_000);
      const status: SubscriptionStatus =
        input.status ?? (daysLeft <= 0 ? 'EXPIRED' : daysLeft <= 30 ? 'EXPIRING_SOON' : 'ACTIVE');

      await tx
        .update(memberSubscriptions)
        .set({ isCurrent: false, updatedAt: new Date() })
        .where(
          and(
            eq(memberSubscriptions.tenantId, tenantId),
            eq(memberSubscriptions.memberUuid, member.id),
            eq(memberSubscriptions.isCurrent, true)
          )
        );

      const [created] = await tx
        .insert(memberSubscriptions)
        .values({
          tenantId,
          memberUuid: member.id,
          planId: plan.id,
          status,
          feeSnapshotMinor: effectiveFee,
          discountOrOverrideMinor: input.discountOrOverrideMinor ?? 0,
          overrideReason: input.overrideReason ?? null,
          approvedByUserId: input.discountOrOverrideMinor ? actor.userId : null,
          startDate: start,
          expiryDate: expiry,
          isCurrent: true,
        })
        .returning();

      await tx.insert(subscriptionEvents).values({
        tenantId,
        memberSubscriptionId: created.id,
        memberUuid: member.id,
        eventType: 'CREATED',
        newStatus: created.status,
        newExpiry: created.expiryDate,
        actorUserId: actor.userId,
        reason: input.overrideReason ?? 'Assigned subscription plan',
      });

      await recalculateAccessEligibility(tx, tenantId, member.id, 'Subscription assigned', actor);

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'SUBSCRIPTION',
        action: 'SUBSCRIPTION_ASSIGNED',
        targetType: 'MEMBER_SUBSCRIPTION',
        targetId: created.id,
        targetLabel: `${member.memberId} — ${plan.name}`,
        afterState: {
          feeSnapshotMinor: created.feeSnapshotMinor,
          status: created.status,
          expiryDate: created.expiryDate.toISOString(),
        },
      });

      return created;
    },
    handleOverride
  );
}

export async function initiateSubscriptionRenewal(
  tenantId: string,
  actor: AuditActor,
  memberUuid: string,
  opts?: { planId?: string; method?: 'ONLINE_GATEWAY' | 'CASH' | 'POS_CARD' | 'BANK_TRANSFER' },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).limit(1);
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
        .limit(1);
      if (!member || !tenant) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [currentSub] = await tx
        .select()
        .from(memberSubscriptions)
        .where(
          and(
            eq(memberSubscriptions.tenantId, tenantId),
            eq(memberSubscriptions.memberUuid, member.id),
            eq(memberSubscriptions.isCurrent, true)
          )
        )
        .limit(1);

      const targetPlanId = opts?.planId ?? currentSub?.planId;
      if (!targetPlanId) {
        throw new AppError('NO_PLAN', 'No subscription plan specified for renewal', 400);
      }

      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.id, targetPlanId)))
        .limit(1);
      if (!plan) throw new AppError('PLAN_NOT_FOUND', 'Subscription plan not found', 404);

      // Ensure a subscription record exists to attach the obligation
      let subId = currentSub?.id;
      if (!subId) {
        const now = new Date();
        const [pendingSub] = await tx
          .insert(memberSubscriptions)
          .values({
            tenantId,
            memberUuid: member.id,
            planId: plan.id,
            status: 'PENDING_PAYMENT',
            feeSnapshotMinor: plan.feeMinor,
            startDate: now,
            expiryDate: now,
            isCurrent: true,
          })
          .returning();
        subId = pendingSub.id;
      }

      // Compute applicable renewal fee from plan (respecting any active approved discount)
      const applicableFeeMinor = Math.max(
        0,
        plan.feeMinor - (currentSub?.discountOrOverrideMinor ?? 0)
      );

      const paymentRef = generatePaymentRef(tenant.shortCode);
      const method = opts?.method ?? 'ONLINE_GATEWAY';
      const [payment] = await tx
        .insert(payments)
        .values({
          tenantId,
          paymentRef,
          memberUuid: member.id,
          obligationType: 'SUBSCRIPTION',
          obligationId: subId,
          amountMinor: applicableFeeMinor,
          currency: plan.currency,
          method,
          provider: method === 'ONLINE_GATEWAY' ? 'SANDBOX' : 'OFFLINE',
          payerName: `${member.firstName} ${member.lastName}`,
          status: method === 'ONLINE_GATEWAY' ? 'INITIATED' : 'PENDING',
          recordedByUserId: actor.userId,
          metadata: { planId: plan.id, planName: plan.name, previousExpiry: currentSub?.expiryDate },
        })
        .returning();

      // SUB-005 / ACC-011: Do NOT extend expiryDate or grant access on initiation!
      await tx.insert(subscriptionEvents).values({
        tenantId,
        memberSubscriptionId: subId,
        memberUuid: member.id,
        eventType: 'RENEWAL_INITIATED',
        previousStatus: currentSub?.status ?? null,
        newStatus: currentSub?.status ?? 'PENDING_PAYMENT',
        previousExpiry: currentSub?.expiryDate ?? null,
        newExpiry: currentSub?.expiryDate ?? null,
        paymentId: payment.id,
        actorUserId: actor.userId,
        reason: `Initiated renewal (${paymentRef}) — awaiting verified payment`,
      });

      return {
        payment,
        plan,
        applicableFeeMinor,
        subscriptionId: subId,
      };
    },
    handleOverride
  );
}

export async function applyVerifiedSubscriptionPayment(
  tx: DbTx,
  tenantId: string,
  paymentRow: typeof payments.$inferSelect,
  actor: AuditActor
) {
  const [existingSub] = await tx
    .select()
    .from(memberSubscriptions)
    .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.id, paymentRow.obligationId)))
    .limit(1);

  const metaPlanId =
    paymentRow.metadata && typeof paymentRow.metadata.planId === 'string'
      ? paymentRow.metadata.planId
      : existingSub?.planId;

  if (!metaPlanId) {
    throw new AppError('PLAN_NOT_FOUND', 'Unable to resolve subscription plan for verified payment', 400);
  }

  const [plan] = await tx
    .select()
    .from(subscriptionPlans)
    .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.id, metaPlanId)))
    .limit(1);
  if (!plan) throw new AppError('PLAN_NOT_FOUND', 'Subscription plan not found', 404);

  const now = new Date();
  let newStart = now;
  if (
    existingSub &&
    plan.renewalRule === 'EXTEND_FROM_EXPIRY' &&
    existingSub.expiryDate.getTime() > now.getTime()
  ) {
    newStart = existingSub.expiryDate;
  }
  const newExpiry = new Date(newStart.getTime() + plan.durationDays * 86_400_000);

  // Preserve historical subscription period (SUB-003, SUB-015)
  await tx
    .update(memberSubscriptions)
    .set({ isCurrent: false, updatedAt: now })
    .where(
      and(
        eq(memberSubscriptions.tenantId, tenantId),
        eq(memberSubscriptions.memberUuid, paymentRow.memberUuid),
        eq(memberSubscriptions.isCurrent, true)
      )
    );

  const [renewedSub] = await tx
    .insert(memberSubscriptions)
    .values({
      tenantId,
      memberUuid: paymentRow.memberUuid,
      planId: plan.id,
      status: 'ACTIVE',
      feeSnapshotMinor: paymentRow.amountMinor,
      discountOrOverrideMinor: existingSub?.discountOrOverrideMinor ?? 0,
      startDate: newStart,
      expiryDate: newExpiry,
      isCurrent: true,
      lastPaymentId: paymentRow.id,
    })
    .returning();

  await tx.insert(subscriptionEvents).values({
    tenantId,
    memberSubscriptionId: renewedSub.id,
    memberUuid: paymentRow.memberUuid,
    eventType: 'RENEWED',
    previousStatus: existingSub?.status ?? null,
    newStatus: 'ACTIVE',
    previousExpiry: existingSub?.expiryDate ?? null,
    newExpiry,
    paymentId: paymentRow.id,
    actorUserId: actor.userId,
    reason: `Verified payment ${paymentRow.paymentRef}`,
  });

  await recalculateAccessEligibility(
    tx,
    tenantId,
    paymentRow.memberUuid,
    `Subscription renewed via verified payment ${paymentRow.paymentRef}`,
    actor
  );

  await dispatchNotification(tx, {
    tenantId,
    memberUuid: paymentRow.memberUuid,
    eventCode: 'SUBSCRIPTION_RENEWED',
    channels: ['IN_APP', 'EMAIL'],
    title: 'Subscription Renewed',
    body: `Your ${plan.name} subscription is now active through ${newExpiry.toISOString().slice(0, 10)} (Ref: ${paymentRow.paymentRef}).`,
    entityType: 'MEMBER_SUBSCRIPTION',
    entityId: renewedSub.id,
    idempotencyPrefix: `sub_renewed:${paymentRow.id}`,
  });

  return renewedSub;
}

export async function applySubscriptionAdjustment(
  tenantId: string,
  actor: AuditActor,
  subId: string,
  input: {
    adjustmentType: 'EXTEND' | 'WAIVE' | 'EXEMPT' | 'SUSPEND' | 'REACTIVATE' | 'DISCOUNT';
    reason: string;
    extendDays?: number;
    discountMinor?: number;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required for subscription adjustments', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [sub] = await tx
        .select()
        .from(memberSubscriptions)
        .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.id, subId)))
        .limit(1);
      if (!sub) throw new AppError('NOT_FOUND', 'Member subscription not found', 404);

      let nextStatus = sub.status;
      let nextExpiry = sub.expiryDate;
      let nextFee = sub.feeSnapshotMinor;
      let nextDiscount = sub.discountOrOverrideMinor;

      switch (input.adjustmentType) {
        case 'EXTEND': {
          const days = input.extendDays ?? 30;
          nextExpiry = new Date(sub.expiryDate.getTime() + days * 86_400_000);
          nextStatus = 'ACTIVE';
          break;
        }
        case 'EXEMPT':
        case 'WAIVE':
          nextStatus = 'EXEMPTED';
          nextFee = 0;
          break;
        case 'SUSPEND':
          nextStatus = 'SUSPENDED';
          break;
        case 'REACTIVATE':
          nextStatus = sub.expiryDate.getTime() > Date.now() ? 'ACTIVE' : 'EXPIRED';
          break;
        case 'DISCOUNT':
          nextDiscount = input.discountMinor ?? 0;
          nextFee = Math.max(0, sub.feeSnapshotMinor - nextDiscount);
          break;
      }

      const [updated] = await tx
        .update(memberSubscriptions)
        .set({
          status: nextStatus,
          expiryDate: nextExpiry,
          feeSnapshotMinor: nextFee,
          discountOrOverrideMinor: nextDiscount,
          overrideReason: input.reason,
          approvedByUserId: actor.userId,
          updatedAt: new Date(),
        })
        .where(eq(memberSubscriptions.id, sub.id))
        .returning();

      await tx.insert(subscriptionEvents).values({
        tenantId,
        memberSubscriptionId: sub.id,
        memberUuid: sub.memberUuid,
        eventType: input.adjustmentType,
        previousStatus: sub.status,
        newStatus: nextStatus,
        previousExpiry: sub.expiryDate,
        newExpiry: nextExpiry,
        actorUserId: actor.userId,
        reason: input.reason,
      });

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'SUBSCRIPTION',
        action: `SUBSCRIPTION_${input.adjustmentType}`,
        targetType: 'MEMBER_SUBSCRIPTION',
        targetId: sub.id,
        reason: input.reason,
        beforeState: { status: sub.status, expiryDate: sub.expiryDate.toISOString(), feeSnapshotMinor: sub.feeSnapshotMinor },
        afterState: { status: nextStatus, expiryDate: nextExpiry.toISOString(), feeSnapshotMinor: nextFee },
      });

      await recalculateAccessEligibility(
        tx,
        tenantId,
        sub.memberUuid,
        `Subscription ${input.adjustmentType.toLowerCase()}`,
        actor
      );

      return updated;
    },
    handleOverride
  );
}

export async function runSubscriptionAndReminderSweep(
  tenantId: string,
  actor: AuditActor,
  asOfDate = new Date(),
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);

      const subs = await tx
        .select()
        .from(memberSubscriptions)
        .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.isCurrent, true)));
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const cats = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));

      const memberMap = new Map(allMembers.map((m) => [m.id, m]));
      const catMap = new Map(cats.map((c) => [c.id, c]));

      const reminderPolicy = cfg?.reminderPolicy;
      const gracePolicy = cfg?.gracePolicy;
      const dayStr = asOfDate.toISOString().slice(0, 10);

      let updatedStatuses = 0;
      let remindersSent = 0;
      let remindersDeduplicated = 0;

      for (const sub of subs) {
        if (sub.status === 'SUSPENDED' || sub.status === 'EXEMPTED') continue;
        const member = memberMap.get(sub.memberUuid);
        const cat = member ? catMap.get(member.categoryId) : undefined;
        const msLeft = sub.expiryDate.getTime() - asOfDate.getTime();
        const daysLeft = Math.ceil(msLeft / 86_400_000);

        let targetStatus: SubscriptionStatus = sub.status;
        let graceUntil = sub.graceUntil;

        if (msLeft <= 0) {
          // Expired — check approved grace period policy (SUB-010)
          const graceHours = gracePolicy?.durationHours ?? 48;
          const graceDeadline = new Date(sub.expiryDate.getTime() + graceHours * 3_600_000);
          const categoryEligible =
            !gracePolicy?.eligibleCategoryCodes?.length ||
            (cat && gracePolicy.eligibleCategoryCodes.includes(cat.code));

          if (gracePolicy?.approved && categoryEligible && asOfDate <= graceDeadline) {
            targetStatus = 'GRACE_PERIOD';
            graceUntil = graceDeadline;
          } else {
            targetStatus = 'EXPIRED';
          }
        } else if (
          reminderPolicy &&
          daysLeft <= (reminderPolicy.initialDaysBefore ?? 30)
        ) {
          targetStatus = 'EXPIRING_SOON';
        } else {
          targetStatus = 'ACTIVE';
        }

        if (targetStatus !== sub.status) {
          await tx
            .update(memberSubscriptions)
            .set({ status: targetStatus, graceUntil, updatedAt: new Date() })
            .where(eq(memberSubscriptions.id, sub.id));

          await tx.insert(subscriptionEvents).values({
            tenantId,
            memberSubscriptionId: sub.id,
            memberUuid: sub.memberUuid,
            eventType: targetStatus === 'GRACE_PERIOD' ? 'GRACE_ENTERED' : 'STATUS_SWEEP',
            previousStatus: sub.status,
            newStatus: targetStatus,
            previousExpiry: sub.expiryDate,
            newExpiry: sub.expiryDate,
            actorUserId: actor.userId,
            reason: `Scheduled sweep as of ${dayStr}`,
          });

          await recalculateAccessEligibility(
            tx,
            tenantId,
            sub.memberUuid,
            `Subscription status transitioned to ${targetStatus}`,
            actor
          );
          updatedStatuses++;
        }

        // Send deduplicated reminders if reminderPolicy is approved
        if (reminderPolicy?.approved && member) {
          let stage: string | null = null;
          if (daysLeft <= 0) {
            stage = targetStatus === 'GRACE_PERIOD' ? 'GRACE' : 'EXPIRED';
          } else if (daysLeft <= (reminderPolicy.dailyStartDaysBefore ?? 7)) {
            stage = `DAILY_${dayStr}`;
          } else if (daysLeft <= (reminderPolicy.weeklyStartDaysBefore ?? 21)) {
            const weekBucket = Math.floor(daysLeft / 7);
            stage = `WEEKLY_W${weekBucket}`;
          } else if (daysLeft <= (reminderPolicy.initialDaysBefore ?? 30)) {
            stage = 'INITIAL_30D';
          }

          if (stage) {
            const idempotencyKey = `${tenantId}:${sub.id}:${stage}`;
            const [existingLog] = await tx
              .select({ id: reminderLogs.id })
              .from(reminderLogs)
              .where(eq(reminderLogs.idempotencyKey, idempotencyKey))
              .limit(1);

            if (existingLog) {
              remindersDeduplicated++;
            } else {
              const notifs = await dispatchNotification(tx, {
                tenantId,
                memberUuid: member.id,
                eventCode: 'SUBSCRIPTION_REMINDER',
                channels: reminderPolicy.channels ?? ['IN_APP', 'EMAIL'],
                title:
                  daysLeft <= 0
                    ? 'Subscription Renewal Required'
                    : `Subscription Expiring in ${daysLeft} Day(s)`,
                body:
                  daysLeft <= 0
                    ? `Your membership subscription expired on ${sub.expiryDate.toISOString().slice(0, 10)}. Please renew via the Member Portal.`
                    : `Your membership subscription will expire on ${sub.expiryDate.toISOString().slice(0, 10)}.`,
                entityType: 'MEMBER_SUBSCRIPTION',
                entityId: sub.id,
                idempotencyPrefix: `rem:${sub.id}:${stage}`,
              });
              await tx.insert(reminderLogs).values({
                tenantId,
                memberSubscriptionId: sub.id,
                memberUuid: member.id,
                reminderStage: stage,
                idempotencyKey,
                channel: reminderPolicy.channels?.[0] ?? 'IN_APP',
                notificationId: notifs[0]?.id ?? null,
              });
              remindersSent++;
            }
          }
        }
      }

      return {
        evaluated: subs.length,
        updatedStatuses,
        remindersSent,
        remindersDeduplicated,
      };
    },
    handleOverride
  );
}
