import { and, desc, eq, gt, isNull, lte } from 'drizzle-orm';
import { type DbClientHandle, type DbTx, withTenantContext } from '@/db';
import {
  accessCredentials,
  accessEligibilityStates,
  accessOverrides,
  accessSyncEvents,
} from '@/db/schema/access';
import { members } from '@/db/schema/membership';
import { memberSubscriptions } from '@/db/schema/subscriptions';
import { tenantConfigs, type AccessPolicyConfig } from '@/db/schema/platform';
import { AppError } from '@/lib/errors';
import { writeAuditLog, type AuditActor } from '@/modules/audit/service';
import { dispatchNotification } from '@/modules/notifications/service';

export interface AccessSyncResult {
  success: boolean;
  providerRequestId?: string;
  responseSummary?: string;
  errorMessage?: string;
  manualFallback?: boolean;
}

export interface AccessControlAdapter {
  readonly name: string;
  pushEligibility(payload: {
    memberId: string;
    credentialUid: string;
    targetEligibility: string;
  }): Promise<AccessSyncResult>;
  queryCredentialState(credentialUid: string): Promise<{ reportedState: string }>;
}

class SimulatedAccessVendorAdapter implements AccessControlAdapter {
  readonly name = 'SIMULATED';
  constructor(private readonly simulateFailure: boolean) {}

  async pushEligibility(payload: {
    memberId: string;
    credentialUid: string;
    targetEligibility: string;
  }): Promise<AccessSyncResult> {
    if (this.simulateFailure) {
      return {
        success: false,
        errorMessage: 'Simulated physical access controller timeout / unreachable (vendor test mode)',
      };
    }
    return {
      success: true,
      providerRequestId: `SIM-ACC-${Date.now()}`,
      responseSummary: `Controller acknowledged ${payload.credentialUid} => ${payload.targetEligibility}`,
    };
  }

  async queryCredentialState(credentialUid: string) {
    return {
      reportedState: this.simulateFailure ? 'UNKNOWN' : `SYNCED:${credentialUid}`,
    };
  }
}

class WebhookRestAccessAdapter implements AccessControlAdapter {
  readonly name = 'WEBHOOK_REST';
  constructor(private readonly endpointUrl?: string) {}

  async pushEligibility(payload: {
    memberId: string;
    credentialUid: string;
    targetEligibility: string;
  }): Promise<AccessSyncResult> {
    const url = this.endpointUrl || process.env.ACCESS_VENDOR_API_URL;
    if (!url) {
      return {
        success: false,
        errorMessage: 'Access vendor REST endpoint URL is not configured',
      };
    }
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env.ACCESS_VENDOR_API_KEY
            ? { Authorization: `Bearer ${process.env.ACCESS_VENDOR_API_KEY}` }
            : {}),
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        return { success: false, errorMessage: `Vendor API returned HTTP ${res.status}` };
      }
      return {
        success: true,
        providerRequestId: `REST-${Date.now()}`,
        responseSummary: `Vendor HTTP ${res.status} accepted eligibility update`,
      };
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : 'Vendor connection failed',
      };
    }
  }

  async queryCredentialState() {
    return { reportedState: 'EXTERNAL_VENDOR' };
  }
}

class ManualFallbackAdapter implements AccessControlAdapter {
  readonly name = 'MANUAL_FALLBACK';
  async pushEligibility(payload: {
    memberId: string;
    credentialUid: string;
    targetEligibility: string;
  }): Promise<AccessSyncResult> {
    return {
      success: true,
      manualFallback: true,
      providerRequestId: `MANUAL-${Date.now()}`,
      responseSummary: `Manual gate list updated: ${payload.memberId} => ${payload.targetEligibility}`,
    };
  }
  async queryCredentialState() {
    return { reportedState: 'MANUAL_FALLBACK' };
  }
}

function getAccessAdapter(policy?: AccessPolicyConfig | null): AccessControlAdapter {
  if (!policy || policy.providerType === 'SIMULATED') {
    return new SimulatedAccessVendorAdapter(Boolean(policy?.simulateFailure));
  }
  if (policy.providerType === 'WEBHOOK_REST') {
    return new WebhookRestAccessAdapter(policy.providerConfig?.endpointUrl);
  }
  return new ManualFallbackAdapter();
}

export async function recalculateAccessEligibility(
  tx: DbTx,
  tenantId: string,
  memberUuid: string,
  triggerReason: string,
  actor: AuditActor
) {
  const [member] = await tx
    .select()
    .from(members)
    .where(and(eq(members.tenantId, tenantId), eq(members.id, memberUuid)))
    .limit(1);
  if (!member) {
    throw new AppError('NOT_FOUND', 'Member not found', 404);
  }

  const [cfg] = await tx
    .select()
    .from(tenantConfigs)
    .where(eq(tenantConfigs.tenantId, tenantId))
    .limit(1);

  const [currentSub] = await tx
    .select()
    .from(memberSubscriptions)
    .where(
      and(
        eq(memberSubscriptions.tenantId, tenantId),
        eq(memberSubscriptions.memberUuid, memberUuid),
        eq(memberSubscriptions.isCurrent, true)
      )
    )
    .limit(1);

  const [priorState] = await tx
    .select()
    .from(accessEligibilityStates)
    .where(
      and(
        eq(accessEligibilityStates.tenantId, tenantId),
        eq(accessEligibilityStates.memberUuid, memberUuid)
      )
    )
    .limit(1);

  // 1. Compute base eligibility from member standing + subscription status
  let computedEligibility: 'PERMITTED' | 'RESTRICTED' = 'RESTRICTED';
  let basisParts: string[] = [`Standing: ${member.standing}`];

  if (member.standing !== 'ACTIVE') {
    computedEligibility = 'RESTRICTED';
    basisParts.push('Restricted because member standing is not ACTIVE');
  } else if (!currentSub) {
    computedEligibility = 'RESTRICTED';
    basisParts.push('No active subscription assigned');
  } else {
    basisParts.push(`Subscription: ${currentSub.status}`);
    const map = cfg?.accessPolicy?.stateAccessMap;
    const mapped = map ? map[currentSub.status] : undefined;
    if (mapped === 'USE_PRIOR') {
      // ACC-011: Payment initiation / pending payment never grants or alters prior eligibility
      computedEligibility = priorState?.computedEligibility === 'PERMITTED' ? 'PERMITTED' : 'RESTRICTED';
      basisParts.push('Pending payment keeps prior eligibility unchanged');
    } else if (mapped) {
      computedEligibility = mapped;
    } else {
      computedEligibility = ['ACTIVE', 'EXPIRING_SOON', 'GRACE_PERIOD', 'EXEMPTED'].includes(
        currentSub.status
      )
        ? 'PERMITTED'
        : 'RESTRICTED';
    }
  }

  // 2. Check active non-expired, non-revoked manual override
  const now = new Date();
  const [activeOverride] = await tx
    .select()
    .from(accessOverrides)
    .where(
      and(
        eq(accessOverrides.tenantId, tenantId),
        eq(accessOverrides.memberUuid, memberUuid),
        isNull(accessOverrides.revokedAt),
        lte(accessOverrides.effectiveFrom, now),
        gt(accessOverrides.expiresAt, now)
      )
    )
    .orderBy(desc(accessOverrides.createdAt))
    .limit(1);

  let effectiveEligibility = computedEligibility as string;
  if (activeOverride) {
    effectiveEligibility =
      activeOverride.overrideEffect === 'PERMITTED' ? 'OVERRIDE_PERMITTED' : 'OVERRIDE_RESTRICTED';
    basisParts = [...basisParts, `Override: ${activeOverride.overrideEffect} (${activeOverride.reason})`];
  }

  const targetBinary = effectiveEligibility.includes('PERMITTED') ? 'PERMITTED' : 'RESTRICTED';

  // 3. Look up mapped physical credential
  const [credential] = await tx
    .select()
    .from(accessCredentials)
    .where(
      and(
        eq(accessCredentials.tenantId, tenantId),
        eq(accessCredentials.memberUuid, memberUuid),
        eq(accessCredentials.isActive, true)
      )
    )
    .limit(1);

  let syncState = credential ? 'PENDING_SYNC' : 'NOT_MAPPED';
  let providerReportedState = priorState?.providerReportedState ?? null;
  let lastSyncedAt = priorState?.lastSyncedAt ?? null;

  if (credential) {
    const adapter = getAccessAdapter(cfg?.accessPolicy);
    const syncRes = await adapter.pushEligibility({
      memberId: member.memberId,
      credentialUid: credential.credentialUid,
      targetEligibility: targetBinary,
    });

    if (syncRes.success) {
      syncState = syncRes.manualFallback ? 'MANUAL_FALLBACK' : 'SYNCED';
      providerReportedState = targetBinary;
      lastSyncedAt = now;
      await tx.insert(accessSyncEvents).values({
        tenantId,
        memberUuid,
        credentialId: credential.id,
        previousEligibility: priorState?.effectiveEligibility ?? null,
        targetEligibility: effectiveEligibility,
        triggerReason,
        providerName: adapter.name,
        status: syncRes.manualFallback ? 'MANUAL_FALLBACK' : 'SYNCED',
        attemptCount: 1,
        maxAttempts: 3,
        providerRequestId: syncRes.providerRequestId ?? null,
        providerResponseSummary: syncRes.responseSummary ?? null,
        actorUserId: actor.userId,
      });
    } else {
      syncState = 'SYNC_FAILED';
      const [failedEvent] = await tx
        .insert(accessSyncEvents)
        .values({
          tenantId,
          memberUuid,
          credentialId: credential.id,
          previousEligibility: priorState?.effectiveEligibility ?? null,
          targetEligibility: effectiveEligibility,
          triggerReason,
          providerName: adapter.name,
          status: 'FAILED',
          attemptCount: 1,
          maxAttempts: 3,
          nextRetryAt: new Date(now.getTime() + 5 * 60_000),
          errorMessage: syncRes.errorMessage ?? 'Access provider sync failed',
          actorUserId: actor.userId,
        })
        .returning();

      await dispatchNotification(tx, {
        tenantId,
        memberUuid,
        eventCode: 'ACCESS_SYNC_FAILED',
        channels: ['IN_APP'],
        title: `Access Sync Failed: ${member.memberId}`,
        body: `Could not sync ${effectiveEligibility} to ${credential.credentialUid}: ${syncRes.errorMessage}`,
        entityType: 'ACCESS_SYNC_EVENT',
        entityId: failedEvent.id,
      });
    }
  }

  const basisSummary = basisParts.join(' · ');

  let savedState;
  if (priorState) {
    const [updated] = await tx
      .update(accessEligibilityStates)
      .set({
        computedEligibility,
        effectiveEligibility,
        basisSummary,
        syncState,
        providerReportedState,
        lastSyncedAt,
        activeOverrideId: activeOverride?.id ?? null,
        updatedAt: now,
      })
      .where(eq(accessEligibilityStates.id, priorState.id))
      .returning();
    savedState = updated;
  } else {
    const [inserted] = await tx
      .insert(accessEligibilityStates)
      .values({
        tenantId,
        memberUuid,
        computedEligibility,
        effectiveEligibility,
        basisSummary,
        syncState,
        providerReportedState,
        lastSyncedAt,
        activeOverrideId: activeOverride?.id ?? null,
      })
      .returning();
    savedState = inserted;
  }

  return savedState;
}

export async function listAccessOverview(tenantId: string, handleOverride?: DbClientHandle) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const allMembers = await tx.select().from(members).where(eq(members.tenantId, tenantId));
      const states = await tx
        .select()
        .from(accessEligibilityStates)
        .where(eq(accessEligibilityStates.tenantId, tenantId));
      const credentials = await tx
        .select()
        .from(accessCredentials)
        .where(eq(accessCredentials.tenantId, tenantId));
      const overrides = await tx
        .select()
        .from(accessOverrides)
        .where(eq(accessOverrides.tenantId, tenantId))
        .orderBy(desc(accessOverrides.createdAt));
      const syncEvents = await tx
        .select()
        .from(accessSyncEvents)
        .where(eq(accessSyncEvents.tenantId, tenantId))
        .orderBy(desc(accessSyncEvents.createdAt))
        .limit(80);
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);

      const stateByMember = new Map(states.map((s) => [s.memberUuid, s]));
      const credByMember = new Map(credentials.filter((c) => c.isActive).map((c) => [c.memberUuid, c]));
      const memberMap = new Map(allMembers.map((m) => [m.id, m]));

      return {
        policy: cfg?.accessPolicy ?? null,
        entries: allMembers.map((m) => ({
          memberUuid: m.id,
          memberId: m.memberId,
          fullName: `${m.firstName} ${m.lastName}`,
          standing: m.standing,
          credential: credByMember.get(m.id) ?? null,
          eligibility: stateByMember.get(m.id) ?? {
            computedEligibility: 'RESTRICTED',
            effectiveEligibility: 'RESTRICTED',
            basisSummary: 'Pending calculation',
            syncState: 'NOT_MAPPED',
          },
        })),
        overrides: overrides.map((o) => ({
          ...o,
          memberId: memberMap.get(o.memberUuid)?.memberId ?? '',
          memberName: memberMap.get(o.memberUuid)
            ? `${memberMap.get(o.memberUuid)!.firstName} ${memberMap.get(o.memberUuid)!.lastName}`
            : '',
        })),
        syncEvents: syncEvents.map((ev) => ({
          ...ev,
          memberId: memberMap.get(ev.memberUuid)?.memberId ?? '',
          memberName: memberMap.get(ev.memberUuid)
            ? `${memberMap.get(ev.memberUuid)!.firstName} ${memberMap.get(ev.memberUuid)!.lastName}`
            : '',
        })),
      };
    },
    handleOverride
  );
}

export async function assignAccessCredential(
  tenantId: string,
  actor: AuditActor,
  input: {
    memberUuid: string;
    credentialUid: string;
    credentialType?: string;
    providerName?: string;
  },
  handleOverride?: DbClientHandle
) {
  const uid = input.credentialUid.trim();
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberUuid)))
        .limit(1);
      if (!member) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [dup] = await tx
        .select()
        .from(accessCredentials)
        .where(and(eq(accessCredentials.tenantId, tenantId), eq(accessCredentials.credentialUid, uid)))
        .limit(1);
      if (dup && dup.memberUuid !== member.id) {
        throw new AppError(
          'DUPLICATE_CREDENTIAL',
          `Credential "${uid}" is already mapped to another member in this club`,
          409
        );
      }

      // Deactivate previous active credentials for this member
      await tx
        .update(accessCredentials)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(accessCredentials.tenantId, tenantId), eq(accessCredentials.memberUuid, member.id)));

      let cred;
      if (dup) {
        const [reactivated] = await tx
          .update(accessCredentials)
          .set({ isActive: true, updatedAt: new Date() })
          .where(eq(accessCredentials.id, dup.id))
          .returning();
        cred = reactivated;
      } else {
        const [inserted] = await tx
          .insert(accessCredentials)
          .values({
            tenantId,
            memberUuid: member.id,
            credentialUid: uid,
            credentialType: input.credentialType ?? 'RFID_CARD',
            providerName: input.providerName ?? 'SIMULATED',
            isActive: true,
          })
          .returning();
        cred = inserted;
      }

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'ACCESS',
        action: 'CREDENTIAL_ASSIGNED',
        targetType: 'MEMBER',
        targetId: member.id,
        targetLabel: `${member.memberId} -> ${uid}`,
        afterState: { credentialUid: uid, credentialType: cred.credentialType },
      });

      const state = await recalculateAccessEligibility(
        tx,
        tenantId,
        member.id,
        'Credential assigned',
        actor
      );
      return { credential: cred, state };
    },
    handleOverride
  );
}

export async function createAccessOverride(
  tenantId: string,
  actor: AuditActor,
  input: {
    memberUuid: string;
    overrideEffect: 'PERMITTED' | 'RESTRICTED';
    reason: string;
    expiresAt: Date;
  },
  handleOverride?: DbClientHandle
) {
  if (!input.reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required for a manual access override', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, input.memberUuid)))
        .limit(1);
      if (!member) throw new AppError('NOT_FOUND', 'Member not found', 404);

      const [override] = await tx
        .insert(accessOverrides)
        .values({
          tenantId,
          memberUuid: member.id,
          overrideEffect: input.overrideEffect,
          reason: input.reason.trim(),
          effectiveFrom: new Date(),
          expiresAt: input.expiresAt,
          createdByUserId: actor.userId,
        })
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'ACCESS',
        action: 'ACCESS_OVERRIDE_CREATED',
        targetType: 'MEMBER',
        targetId: member.id,
        targetLabel: member.memberId,
        reason: input.reason.trim(),
        afterState: {
          overrideEffect: input.overrideEffect,
          expiresAt: input.expiresAt.toISOString(),
        },
      });

      const state = await recalculateAccessEligibility(
        tx,
        tenantId,
        member.id,
        `Manual override (${input.overrideEffect})`,
        actor
      );
      return { override, state };
    },
    handleOverride
  );
}

export async function revokeAccessOverride(
  tenantId: string,
  actor: AuditActor,
  overrideId: string,
  reason: string,
  handleOverride?: DbClientHandle
) {
  if (!reason.trim()) {
    throw new AppError('REASON_REQUIRED', 'A reason is required to revoke an access override', 400);
  }
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [existing] = await tx
        .select()
        .from(accessOverrides)
        .where(and(eq(accessOverrides.tenantId, tenantId), eq(accessOverrides.id, overrideId)))
        .limit(1);
      if (!existing) throw new AppError('NOT_FOUND', 'Override not found', 404);

      const [revoked] = await tx
        .update(accessOverrides)
        .set({ revokedAt: new Date(), revokedByUserId: actor.userId })
        .where(eq(accessOverrides.id, existing.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'ACCESS',
        action: 'ACCESS_OVERRIDE_REVOKED',
        targetType: 'ACCESS_OVERRIDE',
        targetId: existing.id,
        reason,
      });

      const state = await recalculateAccessEligibility(
        tx,
        tenantId,
        existing.memberUuid,
        'Manual override revoked',
        actor
      );
      return { override: revoked, state };
    },
    handleOverride
  );
}

export async function retryAccessSyncEvent(
  tenantId: string,
  actor: AuditActor,
  eventId: string,
  handleOverride?: DbClientHandle
) {
  return withTenantContext(
    tenantId,
    async (tx) => {
      const [ev] = await tx
        .select()
        .from(accessSyncEvents)
        .where(and(eq(accessSyncEvents.tenantId, tenantId), eq(accessSyncEvents.id, eventId)))
        .limit(1);
      if (!ev) throw new AppError('NOT_FOUND', 'Sync event not found', 404);

      const [member] = await tx
        .select()
        .from(members)
        .where(and(eq(members.tenantId, tenantId), eq(members.id, ev.memberUuid)))
        .limit(1);
      const [cred] = ev.credentialId
        ? await tx.select().from(accessCredentials).where(eq(accessCredentials.id, ev.credentialId)).limit(1)
        : [];
      const [cfg] = await tx
        .select()
        .from(tenantConfigs)
        .where(eq(tenantConfigs.tenantId, tenantId))
        .limit(1);

      if (!member || !cred) {
        throw new AppError('MISSING_CREDENTIAL', 'Member or mapped credential no longer exists', 400);
      }

      const adapter = getAccessAdapter(cfg?.accessPolicy);
      const nextAttempts = ev.attemptCount + 1;
      const targetBinary = ev.targetEligibility.includes('PERMITTED') ? 'PERMITTED' : 'RESTRICTED';

      const syncRes = await adapter.pushEligibility({
        memberId: member.memberId,
        credentialUid: cred.credentialUid,
        targetEligibility: targetBinary,
      });

      const now = new Date();
      if (syncRes.success) {
        const [updatedEv] = await tx
          .update(accessSyncEvents)
          .set({
            status: syncRes.manualFallback ? 'MANUAL_FALLBACK' : 'SYNCED',
            attemptCount: nextAttempts,
            nextRetryAt: null,
            providerRequestId: syncRes.providerRequestId ?? null,
            providerResponseSummary: syncRes.responseSummary ?? null,
            errorMessage: null,
            updatedAt: now,
          })
          .where(eq(accessSyncEvents.id, ev.id))
          .returning();

        await tx
          .update(accessEligibilityStates)
          .set({
            syncState: syncRes.manualFallback ? 'MANUAL_FALLBACK' : 'SYNCED',
            providerReportedState: targetBinary,
            lastSyncedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(accessEligibilityStates.tenantId, tenantId),
              eq(accessEligibilityStates.memberUuid, member.id)
            )
          );

        await writeAuditLog(tx, {
          tenantId,
          actor,
          category: 'ACCESS',
          action: 'ACCESS_SYNC_RETRY_SUCCEEDED',
          targetType: 'ACCESS_SYNC_EVENT',
          targetId: ev.id,
          targetLabel: `${member.memberId} (${cred.credentialUid})`,
        });

        return updatedEv;
      }

      const exhausted = nextAttempts >= ev.maxAttempts;
      const [updatedEv] = await tx
        .update(accessSyncEvents)
        .set({
          status: exhausted ? 'EXHAUSTED' : 'FAILED',
          attemptCount: nextAttempts,
          nextRetryAt: exhausted ? null : new Date(now.getTime() + 5 * 60_000),
          errorMessage: syncRes.errorMessage ?? 'Retry failed',
          updatedAt: now,
        })
        .where(eq(accessSyncEvents.id, ev.id))
        .returning();

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'ACCESS',
        action: 'ACCESS_SYNC_RETRY_FAILED',
        targetType: 'ACCESS_SYNC_EVENT',
        targetId: ev.id,
        targetLabel: `${member.memberId} (attempt ${nextAttempts}/${ev.maxAttempts})`,
        reason: syncRes.errorMessage ?? 'Retry failed',
      });

      return updatedEv;
    },
    handleOverride
  );
}

export async function reconcileAccessWithVendor(
  tenantId: string,
  actor: AuditActor,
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
      const adapter = getAccessAdapter(cfg?.accessPolicy);
      const states = await tx
        .select()
        .from(accessEligibilityStates)
        .where(eq(accessEligibilityStates.tenantId, tenantId));
      const creds = await tx
        .select()
        .from(accessCredentials)
        .where(and(eq(accessCredentials.tenantId, tenantId), eq(accessCredentials.isActive, true)));

      const credMap = new Map(creds.map((c) => [c.memberUuid, c]));
      const discrepancies: Array<{
        memberUuid: string;
        expected: string;
        syncState: string;
        providerState: string;
      }> = [];

      for (const st of states) {
        const cred = credMap.get(st.memberUuid);
        if (!cred) continue;
        const queried = await adapter.queryCredentialState(cred.credentialUid);
        const expectedBinary = st.effectiveEligibility.includes('PERMITTED') ? 'PERMITTED' : 'RESTRICTED';
        if (st.syncState === 'SYNC_FAILED' || (st.providerReportedState && st.providerReportedState !== expectedBinary)) {
          discrepancies.push({
            memberUuid: st.memberUuid,
            expected: expectedBinary,
            syncState: st.syncState,
            providerState: queried.reportedState,
          });
        }
      }

      await writeAuditLog(tx, {
        tenantId,
        actor,
        category: 'ACCESS',
        action: 'ACCESS_RECONCILIATION_RUN',
        targetType: 'TENANT',
        targetId: tenantId,
        afterState: { checkedCount: states.length, discrepancyCount: discrepancies.length },
      });

      return {
        checkedCount: states.length,
        discrepancyCount: discrepancies.length,
        discrepancies,
      };
    },
    handleOverride
  );
}
