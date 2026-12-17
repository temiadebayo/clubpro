import { and, asc, desc, eq } from 'drizzle-orm';
import { type DbClientHandle, withTenantContext } from '@/db';
import {
  membershipCategories,
  members,
  memberHistory,
  memberRelationships,
  importBatches,
  importRows,
  type MemberStanding,
} from '@/db/schema/membership';
import { memberSubscriptions, subscriptionPlans, subscriptionEvents } from '@/db/schema/subscriptions';
import { accessCredentials, accessEligibilityStates, accessOverrides } from '@/db/schema/access';
import { payments, receipts } from '@/db/schema/payments';
import { dockets, outstandingBalances } from '@/db/schema/hospitality';
import { users, tenantConfigs } from '@/db/schema';
import { hashPassword } from '@/lib/crypto';
import { parseSpreadsheetBuffer } from '@/lib/csv-xlsx';
import { AppError } from '@/lib/errors';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';
import { recalculateAccessEligibility } from '@/modules/access/service';

export async function listCategories(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      return tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId))
        .orderBy(asc(membershipCategories.name));
    },
    handleOverride
  );
}

export async function createCategory(
  tenantId: string,
  actor: AuditActor,
  input: {
    code: string;
    name: string;
    description?: string;
    defaultCreditThresholdMinor?: number | null;
  },
  handleOverride?: DbClientHandle
) {
  const code = input.code.trim().toUpperCase();
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [dup] = await tx
        .select({ id: membershipCategories.id })
        .from(membershipCategories)
        .where(and(eq(membershipCategories.tenantId, tenantId), eq(membershipCategories.code, code)))
        .limit(1);
      if (dup) {
        throw new AppError('DUPLICATE_CATEGORY', `Category code "${code}" already exists`, 409);
      }

      const [created] = await tx
        .insert(membershipCategories)
        .values({
          tenantId,
          code,
          name: input.name.trim(),
          description: input.description ?? null,
          defaultCreditThresholdMinor: input.defaultCreditThresholdMinor ?? null,
          isActive: true,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'CATEGORY_CREATED',
        targetType: 'MEMBERSHIP_CATEGORY',
        targetId: created.id,
        targetLabel: `${created.code} — ${created.name}`,
      });

      return created;
    },
    handleOverride
  );
}

export async function updateCategory(
  tenantId: string,
  actor: AuditActor,
  categoryId: string,
  input: {
    name?: string;
    description?: string | null;
    defaultCreditThresholdMinor?: number | null;
    isActive?: boolean;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(membershipCategories)
        .where(and(eq(membershipCategories.tenantId, tenantId), eq(membershipCategories.id, categoryId)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Category not found', 404);

      const [updated] = await tx
        .update(membershipCategories)
        .set({
          name: input.name ?? existing.name,
          description: input.description !== undefined ? input.description : existing.description,
          defaultCreditThresholdMinor:
            input.defaultCreditThresholdMinor !== undefined
              ? input.defaultCreditThresholdMinor
              : existing.defaultCreditThresholdMinor,
          isActive: input.isActive !== undefined ? input.isActive : existing.isActive,
          updatedAt: new Date(),
        })
        .where(eq(membershipCategories.id, existing.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'CATEGORY_UPDATED',
        targetType: 'MEMBERSHIP_CATEGORY',
        targetId: updated.id,
        targetLabel: updated.code,
        beforeState: { name: existing.name, isActive: existing.isActive },
        afterState: { name: updated.name, isActive: updated.isActive },
      });

      return updated;
    },
    handleOverride
  );
}

export async function listMembers(
  tenantId: string,
  filters?: { search?: string; standing?: string; categoryId?: string },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allMembers = await tx
        .select()
        .from(members)
        .where(eq(members.tenantId, tenantId))
        .orderBy(asc(members.memberId));
      const cats = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));
      const subs = await tx
        .select()
        .from(memberSubscriptions)
        .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.isCurrent, true)));
      const accessStates = await tx
        .select()
        .from(accessEligibilityStates)
        .where(eq(accessEligibilityStates.tenantId, tenantId));
      const balances = await tx
        .select()
        .from(outstandingBalances)
        .where(eq(outstandingBalances.tenantId, tenantId));

      const catMap = new Map(cats.map((c) => [c.id, c]));
      const subMap = new Map(subs.map((s) => [s.memberUuid, s]));
      const accessMap = new Map(accessStates.map((a) => [a.memberUuid, a]));
      const balanceByMember = new Map<string, number>();
      for (const b of balances) {
        if (b.status !== 'SETTLED') {
          balanceByMember.set(
            b.memberUuid,
            (balanceByMember.get(b.memberUuid) ?? 0) + Number(b.remainingAmountMinor)
          );
        }
      }

      const q = filters?.search?.trim().toLowerCase();
      return allMembers
        .filter((m) => {
          if (filters?.standing && m.standing !== filters.standing) return false;
          if (filters?.categoryId && m.categoryId !== filters.categoryId) return false;
          if (q) {
            const hay = `${m.memberId} ${m.firstName} ${m.lastName} ${m.email ?? ''} ${m.phone ?? ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        })
        .map((m) => {
          const cat = catMap.get(m.categoryId);
          const sub = subMap.get(m.id);
          const acc = accessMap.get(m.id);
          return {
            ...m,
            fullName: `${m.firstName} ${m.lastName}`,
            categoryName: cat?.name ?? 'Unknown',
            categoryCode: cat?.code ?? '',
            subscriptionStatus: sub?.status ?? null,
            subscriptionExpiryDate: sub?.expiryDate ?? null,
            accessEligibility: acc?.effectiveEligibility ?? 'RESTRICTED',
            accessSyncState: acc?.syncState ?? 'NOT_MAPPED',
            outstandingHospitalityMinor: balanceByMember.get(m.id) ?? 0,
          };
        });
    },
    handleOverride
  );
}

export async function getMemberDetail(
  tenantId: string,
  memberUuid: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
        .limit(1);
      if (!member) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [category] = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.id, member.categoryId))
        .limit(1);

      const subs = await tx
        .select()
        .from(memberSubscriptions)
        .where(and(eq(memberSubscriptions.tenantId, tenantId), eq(memberSubscriptions.memberUuid, member.id)))
        .orderBy(desc(memberSubscriptions.createdAt));

      const plans = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.tenantId, tenantId));
      const planMap = new Map(plans.map((p) => [p.id, p]));

      const history = await tx
        .select()
        .from(memberHistory)
        .where(and(eq(memberHistory.tenantId, tenantId), eq(memberHistory.memberUuid, member.id)))
        .orderBy(desc(memberHistory.createdAt));

      const relationships = await tx
        .select()
        .from(memberRelationships)
        .where(
          and(
            eq(memberRelationships.tenantId, tenantId),
            eq(memberRelationships.sponsorMemberUuid, member.id)
          )
        );

      const [accessState] = await tx
        .select()
        .from(accessEligibilityStates)
        .where(
          and(
            eq(accessEligibilityStates.tenantId, tenantId),
            eq(accessEligibilityStates.memberUuid, member.id)
          )
        )
        .limit(1);

      const credentials = await tx
        .select()
        .from(accessCredentials)
        .where(
          and(eq(accessCredentials.tenantId, tenantId), eq(accessCredentials.memberUuid, member.id))
        );

      const overrides = await tx
        .select()
        .from(accessOverrides)
        .where(and(eq(accessOverrides.tenantId, tenantId), eq(accessOverrides.memberUuid, member.id)))
        .orderBy(desc(accessOverrides.createdAt));

      const memberPayments = await tx
        .select()
        .from(payments)
        .where(and(eq(payments.tenantId, tenantId), eq(payments.memberUuid, member.id)))
        .orderBy(desc(payments.createdAt));

      const memberReceipts = await tx
        .select()
        .from(receipts)
        .where(and(eq(receipts.tenantId, tenantId), eq(receipts.memberUuid, member.id)))
        .orderBy(desc(receipts.issuedAt));

      const memberDockets = await tx
        .select()
        .from(dockets)
        .where(and(eq(dockets.tenantId, tenantId), eq(dockets.memberUuid, member.id)))
        .orderBy(desc(dockets.openedAt));

      const balances = await tx
        .select()
        .from(outstandingBalances)
        .where(
          and(
            eq(outstandingBalances.tenantId, tenantId),
            eq(outstandingBalances.memberUuid, member.id)
          )
        )
        .orderBy(desc(outstandingBalances.createdAt));

      return {
        member: { ...member, fullName: `${member.firstName} ${member.lastName}` },
        category: category ?? null,
        currentSubscription: subs.find((s) => s.isCurrent) ?? null,
        subscriptions: subs.map((s) => ({
          ...s,
          planName: planMap.get(s.planId)?.name ?? 'Plan',
          planCode: planMap.get(s.planId)?.code ?? '',
        })),
        history,
        relationships,
        accessState: accessState ?? null,
        credentials,
        overrides,
        payments: memberPayments,
        receipts: memberReceipts,
        dockets: memberDockets,
        outstandingBalances: balances,
      };
    },
    handleOverride
  );
}

export interface RegisterMemberInput {
  memberId: string;
  firstName: string;
  lastName: string;
  categoryId: string;
  email?: string | null;
  phone?: string | null;
  standing?: MemberStanding;
  dateJoined?: Date;
  address?: string | null;
  emergencyContact?: string | null;
  creditThresholdOverrideMinor?: number | null;
  planId?: string;
  subscriptionStartDate?: Date;
  subscriptionExpiryDate?: Date;
  credentialUid?: string;
  portalPassword?: string;
}

export async function registerMember(
  tenantId: string,
  actor: AuditActor,
  input: RegisterMemberInput,
  handleOverride?: DbClientHandle
) {
  const cleanMemberId = input.memberId.trim().toUpperCase();
  if (!cleanMemberId) {
    throw new AppError('INVALID_MEMBER_ID', 'Member ID is required', 400);
  }

  return withTenantContext(
    tenantId,
    async (tx) => {
      const [dup] = await tx
        .select({ id: members.id })
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.memberId, cleanMemberId)))
        .limit(1);
      if (dup) {
        throw new AppError(
          'DUPLICATE_MEMBER_ID',
          `Member ID "${cleanMemberId}" already exists in this club`,
          409
        );
      }

      const [category] = await tx
        .select()
        .from(membershipCategories)
        .where(and(eq(membershipCategories.tenantId, tenantId), eq(membershipCategories.id, input.categoryId)))
        .limit(1);
      if (!category) {
        throw new AppError('CATEGORY_NOT_FOUND', 'Membership category not found', 404);
      }

      const [created] = await tx
        .insert(members)
        .values({
          tenantId,
          memberId: cleanMemberId,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          email: input.email?.trim().toLowerCase() || null,
          phone: input.phone?.trim() || null,
          categoryId: category.id,
          standing: input.standing ?? 'ACTIVE',
          dateJoined: input.dateJoined ?? new Date(),
          address: input.address ?? null,
          emergencyContact: input.emergencyContact ?? null,
          creditThresholdOverrideMinor: input.creditThresholdOverrideMinor ?? null,
        })
        .returning();

      await tx.insert(memberHistory).values({
        tenantId,
        memberUuid: created.id,
        changedByUserId: actor.userId,
        changeType: 'REGISTERED',
        previousValues: {},
        newValues: {
          memberId: created.memberId,
          categoryCode: category.code,
          standing: created.standing,
        },
        reason: 'Member registration',
      });

      if (input.planId) {
        const [plan] = await tx
          .select()
          .from(subscriptionPlans)
          .where(and(eq(subscriptionPlans.tenantId, tenantId), eq(subscriptionPlans.id, input.planId)))
          .limit(1);
        if (!plan) throw new AppError('PLAN_NOT_FOUND', 'Subscription plan not found', 404);

        const startDate = input.subscriptionStartDate ?? new Date();
        const expiryDate =
          input.subscriptionExpiryDate ??
          new Date(startDate.getTime() + plan.durationDays * 86_400_000);
        const now = new Date();
        const daysLeft = Math.ceil((expiryDate.getTime() - now.getTime()) / 86_400_000);
        const initialStatus = daysLeft <= 0 ? 'EXPIRED' : daysLeft <= 30 ? 'EXPIRING_SOON' : 'ACTIVE';

        const [sub] = await tx
          .insert(memberSubscriptions)
          .values({
            tenantId,
            memberUuid: created.id,
            planId: plan.id,
            status: initialStatus,
            feeSnapshotMinor: plan.feeMinor,
            startDate,
            expiryDate,
            isCurrent: true,
          })
          .returning();

        await tx.insert(subscriptionEvents).values({
          tenantId,
          memberSubscriptionId: sub.id,
          memberUuid: created.id,
          eventType: 'CREATED',
          newStatus: sub.status,
          newExpiry: sub.expiryDate,
          actorUserId: actor.userId,
          reason: 'Initial subscription assignment',
        });
      }

      if (input.credentialUid?.trim()) {
        await tx.insert(accessCredentials).values({
          tenantId,
          memberUuid: created.id,
          credentialUid: input.credentialUid.trim(),
          credentialType: 'RFID_CARD',
          providerName: 'SIMULATED',
          isActive: true,
        });
      }

      if (input.portalPassword && created.email) {
        await tx.insert(users).values({
          scope: 'TENANT',
          tenantId,
          memberUuid: created.id,
          email: created.email,
          fullName: `${created.firstName} ${created.lastName}`,
          phone: created.phone,
          passwordHash: hashPassword(input.portalPassword),
          role: 'MEMBER',
          customPermissions: { grant: [], revoke: [] },
          isActive: true,
        });
      }

      await recalculateAccessEligibility(tx, tenantId, created.id, 'Member registered', actor);

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'MEMBER_REGISTERED',
        targetType: 'MEMBER',
        targetId: created.id,
        targetLabel: `${created.memberId} (${created.firstName} ${created.lastName})`,
        afterState: { memberId: created.memberId, categoryId: created.categoryId },
      });

      return created;
    },
    handleOverride
  );
}

export async function updateMemberProfile(
  tenantId: string,
  actor: AuditActor,
  memberUuid: string,
  input: {
    firstName?: string;
    lastName?: string;
    email?: string | null;
    phone?: string | null;
    categoryId?: string;
    address?: string | null;
    emergencyContact?: string | null;
    creditThresholdOverrideMinor?: number | null;
    reason?: string;
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [updated] = await tx
        .update(members)
        .set({
          firstName: input.firstName?.trim() ?? existing.firstName,
          lastName: input.lastName?.trim() ?? existing.lastName,
          email: input.email !== undefined ? input.email?.trim().toLowerCase() || null : existing.email,
          phone: input.phone !== undefined ? input.phone?.trim() || null : existing.phone,
          categoryId: input.categoryId ?? existing.categoryId,
          address: input.address !== undefined ? input.address : existing.address,
          emergencyContact:
            input.emergencyContact !== undefined ? input.emergencyContact : existing.emergencyContact,
          creditThresholdOverrideMinor:
            input.creditThresholdOverrideMinor !== undefined
              ? input.creditThresholdOverrideMinor
              : existing.creditThresholdOverrideMinor,
          updatedAt: new Date(),
        })
        .where(eq(members.id, existing.id))
        .returning();

      await tx.insert(memberHistory).values({
        tenantId,
        memberUuid: existing.id,
        changedByUserId: actor.userId,
        changeType: 'PROFILE_UPDATED',
        previousValues: {
          firstName: existing.firstName,
          lastName: existing.lastName,
          email: existing.email,
          phone: existing.phone,
          categoryId: existing.categoryId,
        },
        newValues: {
          firstName: updated.firstName,
          lastName: updated.lastName,
          email: updated.email,
          phone: updated.phone,
          categoryId: updated.categoryId,
        },
        reason: input.reason ?? 'Profile updated',
      });

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'MEMBER_PROFILE_UPDATED',
        targetType: 'MEMBER',
        targetId: existing.id,
        targetLabel: existing.memberId,
        reason: input.reason ?? null,
      });

      return updated;
    },
    handleOverride
  );
}

export async function changeMemberStanding(
  tenantId: string,
  actor: AuditActor,
  memberUuid: string,
  standing: MemberStanding,
  reason: string,
  handleOverride?: DbClientHandle
) {
  if (!reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required when changing member standing', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [updated] = await tx
        .update(members)
        .set({ standing, updatedAt: new Date() })
        .where(eq(members.id, existing.id))
        .returning();

      await tx.insert(memberHistory).values({
        tenantId,
        memberUuid: existing.id,
        changedByUserId: actor.userId,
        changeType: 'STANDING_CHANGED',
        previousValues: { standing: existing.standing },
        newValues: { standing },
        reason,
      });

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'MEMBER_STANDING_CHANGED',
        targetType: 'MEMBER',
        targetId: existing.id,
        targetLabel: existing.memberId,
        reason,
        beforeState: { standing: existing.standing },
        afterState: { standing },
      });

      const accessState = await recalculateAccessEligibility(
        tx,
        tenantId,
        existing.id,
        `Member standing changed to ${standing}`,
        actor
      );

      return { member: updated, accessState };
    },
    handleOverride
  );
}

export async function updateSelfServiceProfile(
  tenantId: string,
  memberUuid: string,
  actor: AuditActor,
  input: Record<string, unknown>,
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
      const allowed = new Set(
        cfg?.membershipPolicy?.allowSelfProfileEditFields ?? ['phone', 'email', 'address', 'emergencyContact']
      );

      for (const key of Object.keys(input)) {
        if (!allowed.has(key)) {
          throw new AppError(
            'FIELD_NOT_EDITABLE',
            `Field "${key}" cannot be changed via self-service; contact membership administration.`,
            403
          );
        }
      }

      const [existing] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [updated] = await tx
        .update(members)
        .set({
          phone: typeof input.phone === 'string' ? input.phone.trim() : existing.phone,
          email: typeof input.email === 'string' ? input.email.trim().toLowerCase() : existing.email,
          address: typeof input.address === 'string' ? input.address.trim() : existing.address,
          emergencyContact:
            typeof input.emergencyContact === 'string'
              ? input.emergencyContact.trim()
              : existing.emergencyContact,
          notificationPreferences:
            input.notificationPreferences && typeof input.notificationPreferences === 'object'
              ? (input.notificationPreferences as typeof existing.notificationPreferences)
              : existing.notificationPreferences,
          updatedAt: new Date(),
        })
        .where(eq(members.id, existing.id))
        .returning();

      await tx.insert(memberHistory).values({
        tenantId,
        memberUuid: existing.id,
        changedByUserId: actor.userId,
        changeType: 'SELF_SERVICE_CONTACT_UPDATE',
        previousValues: { phone: existing.phone, email: existing.email, address: existing.address },
        newValues: { phone: updated.phone, email: updated.email, address: updated.address },
        reason: 'Member Portal self-service contact update',
      });

      return updated;
    },
    handleOverride
  );
}

export async function addMemberRelationship(
  tenantId: string,
  actor: AuditActor,
  sponsorMemberUuid: string,
  input: {
    relatedName: string;
    relationshipType: 'DEPENDANT' | 'FAMILY' | 'NOMINEE' | 'SPONSORED_GUEST';
    financialResponsibility?: 'SPONSOR' | 'SELF';
  },
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [rel] = await tx
        .insert(memberRelationships)
        .values({
          tenantId,
          sponsorMemberUuid,
          relatedName: input.relatedName.trim(),
          relationshipType: input.relationshipType,
          financialResponsibility: input.financialResponsibility ?? 'SPONSOR',
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'MEMBER_RELATIONSHIP_ADDED',
        targetType: 'MEMBER',
        targetId: sponsorMemberUuid,
        afterState: { relatedName: rel.relatedName, relationshipType: rel.relationshipType },
      });

      return rel;
    },
    handleOverride
  );
}

export async function previewMemberImport(
  tenantId: string,
  actor: AuditActor,
  filename: string,
  buffer: Buffer,
  handleOverride?: DbClientHandle
) {
  const parsed = parseSpreadsheetBuffer(buffer, filename);

  return withTenantContext(
    tenantId,
    async (tx) => {
      const cats = await tx
        .select()
        .from(membershipCategories)
        .where(eq(membershipCategories.tenantId, tenantId));
      const catByCode = new Map(cats.map((c) => [c.code.toUpperCase(), c]));

      const plans = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.tenantId, tenantId));
      const planByCode = new Map(plans.map((p) => [p.code.toUpperCase(), p]));

      const existingMembers = await tx
        .select({ memberId: members.memberId })
        .from(members)
        .where(eq(members.tenantId, tenantId));
      const existingIds = new Set(existingMembers.map((m) => m.memberId.toUpperCase()));
      const seenInFile = new Set<string>();

      let validRows = 0;
      let warningRows = 0;
      let errorRows = 0;
      let duplicateRows = 0;

      const evaluatedRows: Array<{
        rowNumber: number;
        rawData: Record<string, unknown>;
        parsedData: Record<string, unknown>;
        validationStatus: 'VALID' | 'WARNING' | 'ERROR' | 'DUPLICATE';
        messages: string[];
      }> = [];

      parsed.rows.forEach((raw, idx) => {
        const rowNumber = idx + 2; // 1-based header + row
        const messages: string[] = [];
        const memberId = (raw.member_id || '').trim().toUpperCase();
        const firstName = (raw.first_name || '').trim();
        const lastName = (raw.last_name || '').trim();
        const categoryCode = (raw.category_code || '').trim().toUpperCase();
        const email = (raw.email || '').trim().toLowerCase();
        const phone = (raw.phone || '').trim();
        const standing = ((raw.standing || 'ACTIVE').trim().toUpperCase()) as MemberStanding;
        const planCode = (raw.plan_code || '').trim().toUpperCase();

        let isDuplicate = false;
        let hasError = false;
        let hasWarning = false;

        if (!memberId) {
          hasError = true;
          messages.push('Missing mandatory member_id');
        } else if (existingIds.has(memberId)) {
          isDuplicate = true;
          messages.push(`Member ID "${memberId}" already exists in club registry`);
        } else if (seenInFile.has(memberId)) {
          isDuplicate = true;
          messages.push(`Duplicate Member ID "${memberId}" within import file`);
        } else {
          seenInFile.add(memberId);
        }

        if (!firstName) {
          hasError = true;
          messages.push('Missing mandatory first_name');
        }
        if (!lastName) {
          hasError = true;
          messages.push('Missing mandatory last_name');
        }
        const cat = catByCode.get(categoryCode);
        if (!cat) {
          hasError = true;
          messages.push(`Unknown membership category_code "${categoryCode || '(blank)'}"`);
        }

        if (!['ACTIVE', 'SUSPENDED', 'INACTIVE', 'DECEASED', 'RESIGNED'].includes(standing)) {
          hasError = true;
          messages.push(`Invalid standing "${standing}"`);
        }

        if (planCode && !planByCode.has(planCode)) {
          hasError = true;
          messages.push(`Unknown subscription plan_code "${planCode}"`);
        }

        if (!email && !phone) {
          hasWarning = true;
          messages.push('No email or phone supplied; notifications will be limited');
        }

        let validationStatus: 'VALID' | 'WARNING' | 'ERROR' | 'DUPLICATE' = 'VALID';
        if (isDuplicate) {
          validationStatus = 'DUPLICATE';
          duplicateRows++;
        } else if (hasError) {
          validationStatus = 'ERROR';
          errorRows++;
        } else if (hasWarning) {
          validationStatus = 'WARNING';
          warningRows++;
          validRows++;
        } else {
          validRows++;
        }

        evaluatedRows.push({
          rowNumber,
          rawData: raw,
          parsedData: {
            memberId,
            firstName,
            lastName,
            categoryId: cat?.id ?? null,
            categoryCode,
            email: email || null,
            phone: phone || null,
            standing,
            dateJoined: raw.date_joined || null,
            planId: planByCode.get(planCode)?.id ?? null,
            planCode: planCode || null,
            subscriptionStart: raw.subscription_start || null,
            subscriptionExpiry: raw.subscription_expiry || null,
            credentialUid: (raw.credential_uid || '').trim() || null,
          },
          validationStatus,
          messages,
        });
      });

      const [batch] = await tx
        .insert(importBatches)
        .values({
          tenantId,
          sourceFilename: filename,
          fileFormat: parsed.format,
          status: 'PREVIEW',
          totalRows: evaluatedRows.length,
          validRows,
          warningRows,
          errorRows,
          duplicateRows,
          importedCount: 0,
          uploadedByUserId: actor.userId,
        })
        .returning();

      if (evaluatedRows.length > 0) {
        await tx.insert(importRows).values(
          evaluatedRows.map((r) => ({
            tenantId,
            batchId: batch.id,
            rowNumber: r.rowNumber,
            rawData: r.rawData,
            parsedData: r.parsedData,
            validationStatus: r.validationStatus,
            messages: r.messages,
          }))
        );
      }

      const rows = await tx
        .select()
        .from(importRows)
        .where(eq(importRows.batchId, batch.id))
        .orderBy(asc(importRows.rowNumber));

      return { batch, rows };
    },
    handleOverride
  );
}

export async function commitMemberImport(
  tenantId: string,
  actor: AuditActor,
  batchId: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [batch] = await tx
        .select()
        .from(importBatches)
        .where(and(eq(importBatches.tenantId, tenantId), eq(importBatches.id, batchId)))
        .limit(1);
      if (!batch) throw new AppError('NOT_FOUND', 'Import batch not found', 404);
      if (batch.status !== 'PREVIEW') {
        throw new AppError('ALREADY_PROCESSED', `Import batch is already ${batch.status}`, 409);
      }

      const rows = await tx
        .select()
        .from(importRows)
        .where(and(eq(importRows.tenantId, tenantId), eq(importRows.batchId, batch.id)))
        .orderBy(asc(importRows.rowNumber));

      let importedCount = 0;
      let skippedCount = 0;

      for (const row of rows) {
        if (row.validationStatus !== 'VALID' && row.validationStatus !== 'WARNING') {
          skippedCount++;
          continue;
        }
        const p = row.parsedData as {
          memberId: string;
          firstName: string;
          lastName: string;
          categoryId: string;
          email: string | null;
          phone: string | null;
          standing: MemberStanding;
          dateJoined: string | null;
          planId: string | null;
          subscriptionStart: string | null;
          subscriptionExpiry: string | null;
          credentialUid: string | null;
        };

        // Re-check uniqueness right before commit
        const [dup] = await tx
          .select({ id: members.id })
          .from(members)
          .where(and(eq(members.tenantId, tenantId), eq(members.memberId, p.memberId)))
          .limit(1);
        if (dup) {
          skippedCount++;
          continue;
        }

        const [createdMember] = await tx
          .insert(members)
          .values({
            tenantId,
            memberId: p.memberId,
            firstName: p.firstName,
            lastName: p.lastName,
            email: p.email,
            phone: p.phone,
            categoryId: p.categoryId,
            standing: p.standing,
            dateJoined: p.dateJoined ? new Date(p.dateJoined) : new Date(),
            importBatchId: batch.id,
          })
          .returning();

        await tx
          .update(importRows)
          .set({ committedMemberUuid: createdMember.id })
          .where(eq(importRows.id, row.id));

        if (p.planId) {
          const [plan] = await tx
            .select()
            .from(subscriptionPlans)
            .where(eq(subscriptionPlans.id, p.planId))
            .limit(1);
          if (plan) {
            const start = p.subscriptionStart ? new Date(p.subscriptionStart) : new Date();
            const expiry = p.subscriptionExpiry
              ? new Date(p.subscriptionExpiry)
              : new Date(start.getTime() + plan.durationDays * 86_400_000);
            const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / 86_400_000);
            const status = daysLeft <= 0 ? 'EXPIRED' : daysLeft <= 30 ? 'EXPIRING_SOON' : 'ACTIVE';
            await tx.insert(memberSubscriptions).values({
              tenantId,
              memberUuid: createdMember.id,
              planId: plan.id,
              status,
              feeSnapshotMinor: plan.feeMinor,
              startDate: start,
              expiryDate: expiry,
              isCurrent: true,
            });
          }
        }

        if (p.credentialUid) {
          const [dupCred] = await tx
            .select({ id: accessCredentials.id })
            .from(accessCredentials)
            .where(
              and(
                eq(accessCredentials.tenantId, tenantId),
                eq(accessCredentials.credentialUid, p.credentialUid)
              )
            )
            .limit(1);
          if (!dupCred) {
            await tx.insert(accessCredentials).values({
              tenantId,
              memberUuid: createdMember.id,
              credentialUid: p.credentialUid,
              credentialType: 'RFID_CARD',
              providerName: 'SIMULATED',
            });
          }
        }

        await recalculateAccessEligibility(
          tx,
          tenantId,
          createdMember.id,
          `Imported in batch ${batch.id}`,
          actor
        );
        importedCount++;
      }

      const reconciliationSummary = {
        totalRows: batch.totalRows,
        importedCount,
        skippedCount,
        errorRows: batch.errorRows,
        duplicateRows: batch.duplicateRows,
        warningRows: batch.warningRows,
      };

      const [committedBatch] = await tx
        .update(importBatches)
        .set({
          status: 'COMMITTED',
          importedCount,
          committedByUserId: actor.userId,
          committedAt: new Date(),
          reconciliationSummary,
        })
        .where(eq(importBatches.id, batch.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'MEMBERSHIP',
        action: 'MEMBER_IMPORT_COMMITTED',
        targetType: 'IMPORT_BATCH',
        targetId: batch.id,
        targetLabel: batch.sourceFilename,
        afterState: reconciliationSummary,
      });

      return committedBatch;
    },
    handleOverride
  );
}

export async function listImportBatches(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      return tx
        .select()
        .from(importBatches)
        .where(eq(importBatches.tenantId, tenantId))
        .orderBy(desc(importBatches.createdAt));
    },
    handleOverride
  );
}
