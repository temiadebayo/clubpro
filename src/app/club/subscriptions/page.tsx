'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  AvatarBadge,
  Card,
  Drawer,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatNaira,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubSubscriptionsPage() {
  const [tab, setTab] = useState<'subscriptions' | 'plans'>('subscriptions');
  const [subs, setSubs] = useState<any[]>([]);
  const [plans, setPlans] = useState<any[]>([]);
  const [members, setMembers] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [assignDrawerOpen, setAssignDrawerOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    memberUuid: '',
    planId: '',
    discountMajor: '0',
    reason: '',
  });

  const [planDrawerOpen, setPlanDrawerOpen] = useState(false);
  const [planForm, setPlanForm] = useState({
    code: '',
    name: '',
    billingPeriod: 'ANNUAL',
    durationDays: '365',
    feeMajor: '250000',
  });

  const [adjustTarget, setAdjustTarget] = useState<any | null>(null);
  const [adjustType, setAdjustType] = useState<
    'EXTEND' | 'WAIVE' | 'EXEMPT' | 'SUSPEND' | 'REACTIVATE'
  >('EXTEND');
  const [adjustDays, setAdjustDays] = useState('30');
  const [adjustReason, setAdjustReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const [sRes, pRes, mRes] = await Promise.all([
        apiFetch<{ subscriptions: any[] }>(`/api/club/subscriptions${qs}`),
        apiFetch<{ plans: any[] }>('/api/club/subscriptions/plans'),
        apiFetch<{ members: any[] }>('/api/club/members'),
      ]);
      setSubs(sRes.subscriptions);
      setPlans(pRes.plans);
      setMembers(mRes.members);
      if (mRes.members.length && !assignForm.memberUuid) {
        setAssignForm((f) => ({
          ...f,
          memberUuid: mRes.members[0].id,
          planId: pRes.plans[0]?.id || '',
        }));
      }
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, [statusFilter, assignForm.memberUuid]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleRunSweep() {
    try {
      const res = await apiFetch<any>('/api/club/subscriptions', {
        method: 'POST',
        body: JSON.stringify({ action: 'sweep' }),
      });
      setMsg({
        type: 'success',
        text: `Evaluated ${res.evaluated}, updated ${res.updatedStatuses}, sent ${res.remindersSent} reminder(s).`,
      });
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/subscriptions', {
        method: 'POST',
        body: JSON.stringify({
          memberUuid: assignForm.memberUuid,
          planId: assignForm.planId,
          discountOrOverrideMinor: Math.round(Number(assignForm.discountMajor || 0) * 100),
          overrideReason: assignForm.reason || undefined,
        }),
      });
      setMsg({ type: 'success', text: 'Plan assigned.' });
      setAssignDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/subscriptions/plans', {
        method: 'POST',
        body: JSON.stringify({
          code: planForm.code,
          name: planForm.name,
          billingPeriod: planForm.billingPeriod,
          durationDays: Number(planForm.durationDays),
          feeMinor: Math.round(Number(planForm.feeMajor) * 100),
        }),
      });
      setMsg({ type: 'success', text: `Created plan ${planForm.code.toUpperCase()}.` });
      setPlanForm({
        code: '',
        name: '',
        billingPeriod: 'ANNUAL',
        durationDays: '365',
        feeMajor: '250000',
      });
      setPlanDrawerOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    try {
      await apiFetch(`/api/club/subscriptions/${adjustTarget.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          adjustmentType: adjustType,
          reason: adjustReason,
          extendDays: adjustType === 'EXTEND' ? Number(adjustDays) : undefined,
        }),
      });
      setMsg({ type: 'success', text: `Applied ${adjustType.toLowerCase()} to ${adjustTarget.memberId}.` });
      setAdjustTarget(null);
      setAdjustReason('');
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  return (
    <AppShell
      title="Subscriptions"
      headerAction={
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleRunSweep}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Run sweep
          </button>
          {tab === 'plans' ? (
            <button
              onClick={() => setPlanDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
            >
              <Plus className="h-3.5 w-3.5" /> New plan
            </button>
          ) : (
            <button
              onClick={() => setAssignDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
            >
              <Plus className="h-3.5 w-3.5" /> Assign plan
            </button>
          )}
        </div>
      }
    >
      {(auth) => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'subscriptions', label: 'Subscriptions', count: subs.length },
              { id: 'plans', label: 'Plans', count: plans.length },
            ]}
          />

          {tab === 'subscriptions' && (
            <Card
              title="Member subscriptions"
              noPadding
              action={
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-8 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200"
                >
                  <option value="">All statuses</option>
                  <option value="ACTIVE">Active</option>
                  <option value="EXPIRING_SOON">Expiring soon</option>
                  <option value="GRACE_PERIOD">Grace period</option>
                  <option value="EXPIRED">Expired</option>
                  <option value="PENDING_PAYMENT">Pending payment</option>
                  <option value="EXEMPTED">Exempted</option>
                  <option value="SUSPENDED">Suspended</option>
                </select>
              }
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Plan</th>
                      <th className="px-5 py-3">Fee</th>
                      <th className="px-5 py-3">Expiry</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {subs.map((s) => (
                      <tr key={s.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <AvatarBadge name={s.memberName} size="sm" />
                            <div>
                              <p className="font-medium text-neutral-950 dark:text-white">
                                {s.memberName}
                              </p>
                              <p className="font-mono text-[11px] text-neutral-500">{s.memberId}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-neutral-700 dark:text-neutral-300">
                          {s.planName}
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums">
                          {formatNaira(s.feeSnapshotMinor, auth.tenant?.currency)}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-neutral-950 dark:text-white">
                            {formatDateShort(s.expiryDate)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-500">
                            {s.daysRemaining >= 0
                              ? `${s.daysRemaining}d left`
                              : `${Math.abs(s.daysRemaining)}d overdue`}
                          </p>
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <button
                            onClick={() => setAdjustTarget(s)}
                            className="rounded-lg border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                          >
                            Adjust
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'plans' && (
            <Card title="Plans" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Code</th>
                      <th className="px-5 py-3">Name</th>
                      <th className="px-5 py-3">Cycle</th>
                      <th className="px-5 py-3">Fee</th>
                      <th className="px-5 py-3">Renewal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {plans.map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5 font-mono font-semibold text-neutral-950 dark:text-white">
                          {p.code}
                        </td>
                        <td className="px-5 py-3.5 font-medium text-neutral-950 dark:text-white">
                          {p.name}
                        </td>
                        <td className="px-5 py-3.5 text-neutral-500">
                          {p.billingPeriod} ({p.durationDays}d)
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums">
                          {formatNaira(p.feeMinor, p.currency)}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-neutral-500">{p.renewalRule}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Drawer
            open={assignDrawerOpen}
            onClose={() => setAssignDrawerOpen(false)}
            title="Assign plan"
            size="md"
          >
            <form onSubmit={handleAssign} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Member
                </label>
                <select
                  value={assignForm.memberUuid}
                  onChange={(e) => setAssignForm({ ...assignForm, memberUuid: e.target.value })}
                  className={inputCls}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.memberId} — {m.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Plan
                </label>
                <select
                  value={assignForm.planId}
                  onChange={(e) => setAssignForm({ ...assignForm, planId: e.target.value })}
                  className={inputCls}
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({formatNaira(p.feeMinor)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Discount (NGN)
                </label>
                <input
                  type="number"
                  value={assignForm.discountMajor}
                  onChange={(e) => setAssignForm({ ...assignForm, discountMajor: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Note
                </label>
                <input
                  value={assignForm.reason}
                  onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignDrawerOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Assign
                </button>
              </div>
            </form>
          </Drawer>

          <Drawer
            open={planDrawerOpen}
            onClose={() => setPlanDrawerOpen(false)}
            title="New plan"
            size="md"
          >
            <form onSubmit={handleCreatePlan} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Code *
                </label>
                <input
                  required
                  value={planForm.code}
                  onChange={(e) => setPlanForm({ ...planForm, code: e.target.value.toUpperCase() })}
                  placeholder="QTR-FULL"
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Name *
                </label>
                <input
                  required
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  placeholder="Quarterly Full Membership"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Billing period
                </label>
                <select
                  value={planForm.billingPeriod}
                  onChange={(e) => setPlanForm({ ...planForm, billingPeriod: e.target.value })}
                  className={inputCls}
                >
                  <option value="ANNUAL">Annual</option>
                  <option value="SEMI_ANNUAL">Semi-annual</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Duration (days)
                </label>
                <input
                  type="number"
                  required
                  value={planForm.durationDays}
                  onChange={(e) => setPlanForm({ ...planForm, durationDays: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Fee (NGN)
                </label>
                <input
                  type="number"
                  required
                  value={planForm.feeMajor}
                  onChange={(e) => setPlanForm({ ...planForm, feeMajor: e.target.value })}
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanDrawerOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Create
                </button>
              </div>
            </form>
          </Drawer>

          {adjustTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4">
              <form
                onSubmit={handleAdjustment}
                className="w-full max-w-md space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]"
              >
                <h3 className="text-base font-semibold text-neutral-950 dark:text-white">
                  Adjust · {adjustTarget.memberName} ({adjustTarget.memberId})
                </h3>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Type
                  </label>
                  <select
                    value={adjustType}
                    onChange={(e) => setAdjustType(e.target.value as any)}
                    className={inputCls}
                  >
                    <option value="EXTEND">Extend validity</option>
                    <option value="EXEMPT">Mark exempted</option>
                    <option value="WAIVE">Waive fee</option>
                    <option value="SUSPEND">Suspend</option>
                    <option value="REACTIVATE">Reactivate</option>
                  </select>
                </div>
                {adjustType === 'EXTEND' && (
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Days
                    </label>
                    <input
                      type="number"
                      value={adjustDays}
                      onChange={(e) => setAdjustDays(e.target.value)}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Reason *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAdjustTarget(null)}
                    className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                  >
                    Apply
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
