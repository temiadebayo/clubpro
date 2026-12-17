import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  createTestDb,
  type DbClientHandle,
  withSystemContext,
  withTenantContext,
} from '@/db';
import { seedDatabase } from '@/db/seed-data';
import { members } from '@/db/schema/membership';
import { memberSubscriptions, subscriptionPlans } from '@/db/schema/subscriptions';
import { accessEligibilityStates, accessSyncEvents } from '@/db/schema/access';
import { tenantConfigs, users } from '@/db/schema';
import { signWebhookHmacSha512 } from '@/lib/crypto';
import { commitMemberImport, previewMemberImport } from '@/modules/membership/service';
import {
  initiateSubscriptionRenewal,
  runSubscriptionAndReminderSweep,
  updateSubscriptionPlan,
} from '@/modules/subscriptions/service';
import {
  getWebhookSecret,
  processWebhookEvent,
  triggerSignedSandboxWebhook,
} from '@/modules/payments/service';
import {
  assignAccessCredential,
  createAccessOverride,
  retryAccessSyncEvent,
  revokeAccessOverride,
} from '@/modules/access/service';

describe('Membership Import, Subscriptions, Webhook Idempotency & Access Control', () => {
  let handle: DbClientHandle;
  let igcId: string;
  let gmActor: { userId: string; name: string; role: string };

  beforeAll(async () => {
    handle = await createTestDb();
    const res = await seedDatabase(handle);
    igcId = res.igcId!;
    const [gm] = await withSystemContext(
      (tx) => tx.select().from(users).where(eq(users.email, 'gm@ikejagolf.ng')),
      handle
    );
    gmActor = { userId: gm.id, name: gm.fullName, role: gm.role };
  });

  afterAll(async () => {
    await handle.close();
  });

  it('previews CSV import errors/duplicates without committing, then commits valid rows with reconciliation (DAT-001..004)', async () => {
    const csv = [
      'member_id,first_name,last_name,category_code,email,phone,standing',
      'IGC-00901,Sola,Sobowale,FULL,sola@example.ng,+2348011112221,ACTIVE',
      'IGC-00902,Timi,Dakolo,LADIES,timi@example.ng,+2348011112222,ACTIVE',
      'IGC-00903,,NoFirstName,FULL,err@example.ng,+2348011112223,ACTIVE',
      'IGC-00101,Adewale,ExistingDup,FULL,dup@example.ng,+2348011112224,ACTIVE',
      'IGC-00901,Sola,InFileDup,FULL,dup2@example.ng,+2348011112225,ACTIVE',
    ].join('\n');

    const beforeMembers = await withTenantContext(igcId, (tx) => tx.select().from(members), handle);
    const preview = await previewMemberImport(
      igcId,
      gmActor,
      'ikeja-batch.csv',
      Buffer.from(csv, 'utf8'),
      handle
    );

    expect(preview.batch.status).toBe('PREVIEW');
    expect(preview.batch.totalRows).toBe(5);
    expect(preview.batch.validRows).toBe(2);
    expect(preview.batch.errorRows).toBe(1);
    expect(preview.batch.duplicateRows).toBe(2);

    // No production rows committed prior to confirmation
    const midMembers = await withTenantContext(igcId, (tx) => tx.select().from(members), handle);
    expect(midMembers.length).toBe(beforeMembers.length);

    const committed = await commitMemberImport(igcId, gmActor, preview.batch.id, handle);
    expect(committed.status).toBe('COMMITTED');
    expect(committed.importedCount).toBe(2);

    const afterMembers = await withTenantContext(igcId, (tx) => tx.select().from(members), handle);
    expect(afterMembers.length).toBe(beforeMembers.length + 2);
    const imported = afterMembers.filter((m) => m.importBatchId === preview.batch.id);
    expect(imported).toHaveLength(2);
  });

  it('preserves fee snapshots, rejects unverified extension, and handles signed webhooks idempotently (SUB-003, PAY-003, PAY-004, ACC-011)', async () => {
    // 1. Update plan fee — historical subscriptions must keep their original feeSnapshotMinor
    const [plan] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, 'SEMI-FULL')),
      handle
    );
    const [expiredMember] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'IGC-00105')),
      handle
    );
    const [subBefore] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(memberSubscriptions).where(eq(memberSubscriptions.memberUuid, expiredMember.id)),
      handle
    );
    const originalFee = subBefore.feeSnapshotMinor;

    await updateSubscriptionPlan(
      igcId,
      gmActor,
      plan.id,
      { feeMinor: 19_000_000, reason: 'Annual fee adjustment test' },
      handle
    );

    const [subAfterPriceChange] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(memberSubscriptions).where(eq(memberSubscriptions.id, subBefore.id)),
      handle
    );
    expect(subAfterPriceChange.feeSnapshotMinor).toBe(originalFee);

    // 2. Initiate renewal — must NOT extend expiryDate or restore access before verification!
    const init = await initiateSubscriptionRenewal(
      igcId,
      gmActor,
      expiredMember.id,
      { planId: plan.id, method: 'ONLINE_GATEWAY' },
      handle
    );
    expect(init.payment.status).toBe('INITIATED');

    const [subAfterInit] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(memberSubscriptions).where(eq(memberSubscriptions.id, subBefore.id)),
      handle
    );
    expect(subAfterInit.expiryDate.getTime()).toBe(subBefore.expiryDate.getTime());

    // 3. Invalid HMAC webhook signature must be rejected (401)
    const badBody = JSON.stringify({
      event: 'charge.success',
      id: 'evt-bad-sig',
      data: { reference: init.payment.paymentRef, status: 'success' },
    });
    await expect(
      processWebhookEvent('PAYSTACK', badBody, 'invalid-hex-sig', handle)
    ).rejects.toThrow(/signature/i);

    // 4. Valid signed webhook verifies payment, issues receipt, extends validity, updates access eligibility
    const validPayload = JSON.stringify({
      event: 'charge.success',
      id: `evt-valid-${init.payment.paymentRef}`,
      data: { reference: init.payment.paymentRef, status: 'success', id: 'psk-998877' },
    });
    const validSig = signWebhookHmacSha512(validPayload, getWebhookSecret());
    const firstProcess = await processWebhookEvent('PAYSTACK', validPayload, validSig, handle);
    expect(firstProcess.duplicate).toBe(false);
    expect((firstProcess as { status?: string }).status).toBe('VERIFIED');

    const [renewedSub] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(memberSubscriptions).where(eq(memberSubscriptions.memberUuid, expiredMember.id)),
      handle
    );
    // Find current active subscription
    const allMemberSubs = await withTenantContext(
      igcId,
      (tx) => tx.select().from(memberSubscriptions).where(eq(memberSubscriptions.memberUuid, expiredMember.id)),
      handle
    );
    const currentSub = allMemberSubs.find((s) => s.isCurrent)!;
    expect(currentSub.status).toBe('ACTIVE');
    expect(currentSub.expiryDate.getTime()).toBeGreaterThan(Date.now());
    expect(renewedSub).toBeDefined();

    // 5. Duplicate webhook delivery must be idempotent (PAY-004)
    const replay = await processWebhookEvent('PAYSTACK', validPayload, validSig, handle);
    expect(replay.duplicate).toBe(true);
    expect(replay.processedStatus).toBe('DUPLICATE_IGNORED');
  });

  it('handles access sync failure, bounded retry, and time-bounded manual overrides (ACC-006..009)', async () => {
    const [m8] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'IGC-00108')),
      handle
    );

    // Turn on simulated vendor failure
    await withSystemContext(async (tx) => {
      const [cfg] = await tx.select().from(tenantConfigs).where(eq(tenantConfigs.tenantId, igcId));
      await tx
        .update(tenantConfigs)
        .set({ accessPolicy: { ...cfg.accessPolicy, simulateFailure: true } })
        .where(eq(tenantConfigs.tenantId, igcId));
    }, handle);

    const mapped = await assignAccessCredential(
      igcId,
      gmActor,
      { memberUuid: m8.id, credentialUid: 'RFID-TEST-108' },
      handle
    );
    expect(mapped.state.syncState).toBe('SYNC_FAILED');

    const failedEvents = await withTenantContext(
      igcId,
      (tx) => tx.select().from(accessSyncEvents).where(eq(accessSyncEvents.memberUuid, m8.id)),
      handle
    );
    const failedEv = failedEvents.find((e) => e.status === 'FAILED')!;
    expect(failedEv).toBeDefined();

    // Turn off failure simulation and retry
    await withSystemContext(async (tx) => {
      const [cfg] = await tx.select().from(tenantConfigs).where(eq(tenantConfigs.tenantId, igcId));
      await tx
        .update(tenantConfigs)
        .set({ accessPolicy: { ...cfg.accessPolicy, simulateFailure: false } })
        .where(eq(tenantConfigs.tenantId, igcId));
    }, handle);

    const retried = await retryAccessSyncEvent(igcId, gmActor, failedEv.id, handle);
    expect(retried.status).toBe('SYNCED');

    // Time-bounded manual override & revocation
    const ov = await createAccessOverride(
      igcId,
      gmActor,
      {
        memberUuid: m8.id,
        overrideEffect: 'PERMITTED',
        reason: 'GM Courtesy Weekend Pass',
        expiresAt: new Date(Date.now() + 24 * 3_600_000),
      },
      handle
    );
    expect(ov.state.effectiveEligibility).toBe('OVERRIDE_PERMITTED');

    const revoked = await revokeAccessOverride(
      igcId,
      gmActor,
      ov.override.id,
      'Courtesy pass completed',
      handle
    );
    expect(revoked.state.effectiveEligibility).toBe('RESTRICTED');

    // Also test sandbox checkout helper
    const [m2] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(members).where(eq(members.memberId, 'IGC-00102')),
      handle
    );
    const [planLadies] = await withTenantContext(
      igcId,
      (tx) => tx.select().from(subscriptionPlans).where(eq(subscriptionPlans.code, 'ANNUAL-LADIES')),
      handle
    );
    const initM2 = await initiateSubscriptionRenewal(
      igcId,
      gmActor,
      m2.id,
      { planId: planLadies.id, method: 'ONLINE_GATEWAY' },
      handle
    );
    const sbx = await triggerSignedSandboxWebhook(initM2.payment.paymentRef, 'success', handle);
    expect((sbx as { status?: string }).status).toBe('VERIFIED');
  });

  it('deduplicates scheduled renewal reminders across job retries (NTF-004)', async () => {
    const fixedDate = new Date();
    const run1 = await runSubscriptionAndReminderSweep(igcId, gmActor, fixedDate, handle);
    const run2 = await runSubscriptionAndReminderSweep(igcId, gmActor, fixedDate, handle);
    expect(run2.remindersSent).toBe(0);
    if (run1.remindersSent > 0) {
      expect(run2.remindersDeduplicated).toBeGreaterThanOrEqual(run1.remindersSent);
    }
    const states = await withTenantContext(
      igcId,
      (tx) => tx.select().from(accessEligibilityStates),
      handle
    );
    expect(states.length).toBeGreaterThan(0);
  });
});
