'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, CreditCard, Lock, XCircle } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  EmptyState,
  StatusBadge,
  apiFetch,
  formatDateShort,
  formatNaira,
} from '@/components/ui';

export default function PortalSubscriptionPage() {
  const [data, setData] = useState<any | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState<{
    paymentRef: string;
    amountMinor: number;
    planName: string;
  } | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/portal/dashboard');
      setData(res);
      if (!selectedPlanId && res.currentSubscription?.planId) {
        setSelectedPlanId(res.currentSubscription.planId);
      } else if (!selectedPlanId && res.availablePlans?.[0]) {
        setSelectedPlanId(res.availablePlans[0].id);
      }
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, [selectedPlanId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleInitiateRenewal() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch<{
        payment: { paymentRef: string; amountMinor: number };
        plan: { name: string };
      }>('/api/portal/subscription/renew', {
        method: 'POST',
        body: JSON.stringify({ planId: selectedPlanId, method: 'ONLINE_GATEWAY' }),
      });
      setPendingCheckout({
        paymentRef: res.payment.paymentRef,
        amountMinor: res.payment.amountMinor,
        planName: res.plan.name,
      });
      setMsg({
        type: 'info',
        text: `Reference ${res.payment.paymentRef} initiated. Complete payment below to extend expiry.`,
      });
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSandboxPay(outcome: 'success' | 'failed') {
    if (!pendingCheckout) return;
    setBusy(true);
    try {
      await apiFetch('/api/webhooks/sandbox-pay', {
        method: 'POST',
        body: JSON.stringify({ paymentRef: pendingCheckout.paymentRef, outcome }),
      });
      setMsg({
        type: outcome === 'success' ? 'success' : 'error',
        text:
          outcome === 'success'
            ? `Payment ${pendingCheckout.paymentRef} verified.`
            : `Payment ${pendingCheckout.paymentRef} failed.`,
      });
      setPendingCheckout(null);
      await loadData();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Subscription">
      {(auth) => {
        const sub = data?.currentSubscription;
        const daysRemaining = sub
          ? Math.ceil((new Date(sub.expiryDate).getTime() - Date.now()) / 86_400_000)
          : 0;
        const totalPlanDays = sub
          ? Math.max(
              1,
              Math.ceil(
                (new Date(sub.expiryDate).getTime() - new Date(sub.startDate).getTime()) /
                  86_400_000
              )
            )
          : 365;
        const validityPct = sub
          ? Math.max(0, Math.min(100, Math.round((daysRemaining / totalPlanDays) * 100)))
          : 0;

        return (
          <div className="space-y-6 animate-fade-in">
            {msg && (
              <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />
            )}

            {data && (
              <>
                <div className="grid gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <Card title="Current plan">
                      {sub ? (
                        <div className="space-y-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-[11px] text-neutral-500">Plan</p>
                              <p className="mt-0.5 text-base font-semibold text-neutral-950 dark:text-white">
                                {data.subscriptions?.find((s: any) => s.isCurrent)?.planName ||
                                  'Active plan'}
                              </p>
                            </div>
                            <StatusBadge status={sub.status} />
                          </div>

                          <div className="space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/50">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-neutral-500">Remaining</span>
                              <span className="font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {daysRemaining >= 0
                                  ? `${daysRemaining}d left`
                                  : `${Math.abs(daysRemaining)}d overdue`}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                              <div
                                className="h-full rounded-full bg-neutral-950 dark:bg-white"
                                style={{ width: `${validityPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                              <span className="text-neutral-500">Started</span>
                              <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                                {formatDateShort(sub.startDate)}
                              </p>
                            </div>
                            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                              <span className="text-neutral-500">Expires</span>
                              <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                                {formatDateShort(sub.expiryDate)}
                              </p>
                            </div>
                            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                              <span className="text-neutral-500">Fee</span>
                              <p className="mt-1 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {formatNaira(sub.feeSnapshotMinor, auth.tenant?.currency)}
                              </p>
                            </div>
                            <div className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800">
                              <span className="text-neutral-500">Access</span>
                              <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                                {(data.accessState?.effectiveEligibility || '—')
                                  .replace(/_/g, ' ')
                                  .toLowerCase()}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <EmptyState icon={<Calendar className="h-5 w-5" />} title="No active plan" />
                      )}
                    </Card>
                  </div>

                  <div className="lg:col-span-7">
                    <Card title="Renew">
                      <div className="space-y-4">
                        {(data.availablePlans ?? []).length === 0 ? (
                          <p className="text-xs text-neutral-500">No plans available.</p>
                        ) : (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {(data.availablePlans ?? []).map((p: any) => {
                              const selected = selectedPlanId === p.id;
                              return (
                                <button
                                  type="button"
                                  key={p.id}
                                  onClick={() => setSelectedPlanId(p.id)}
                                  className={`flex flex-col justify-between rounded-lg border p-4 text-left transition ${
                                    selected
                                      ? 'border-neutral-950 bg-neutral-50 dark:border-white dark:bg-neutral-900'
                                      : 'border-neutral-200 bg-white hover:border-neutral-300 dark:border-neutral-800 dark:bg-[#141414]'
                                  }`}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <span className="font-mono text-[11px] text-neutral-500">
                                        {p.code}
                                      </span>
                                      <p className="mt-0.5 text-sm font-semibold text-neutral-950 dark:text-white">
                                        {p.name}
                                      </p>
                                    </div>
                                    <span
                                      className={`mt-0.5 flex h-4 w-4 items-center justify-center rounded-full border ${
                                        selected
                                          ? 'border-neutral-950 dark:border-white'
                                          : 'border-neutral-300 dark:border-neutral-700'
                                      }`}
                                    >
                                      {selected && (
                                        <span className="h-2 w-2 rounded-full bg-neutral-950 dark:bg-white" />
                                      )}
                                    </span>
                                  </div>
                                  <div className="mt-4 flex items-baseline justify-between border-t border-neutral-100 pt-3 dark:border-neutral-800">
                                    <span className="font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                                      {formatNaira(p.feeMinor, auth.tenant?.currency)}
                                    </span>
                                    <span className="text-xs text-neutral-500">
                                      {p.durationDays}d
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={busy || !selectedPlanId}
                          onClick={handleInitiateRenewal}
                          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-neutral-950 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                        >
                          <CreditCard className="h-4 w-4" />
                          {busy ? 'Creating payment...' : 'Renew online'}
                        </button>

                        {pendingCheckout && (
                          <div className="space-y-4 rounded-xl border border-neutral-950 bg-neutral-50 p-5 dark:border-white dark:bg-neutral-900">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-950 dark:text-white">
                                <Lock className="h-3.5 w-3.5" />
                                Sandbox checkout
                              </span>
                              <span className="font-mono text-neutral-500">
                                {pendingCheckout.paymentRef}
                              </span>
                            </div>

                            <div className="flex items-center justify-between border-y border-neutral-200 py-3 dark:border-neutral-800">
                              <span className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
                                {pendingCheckout.planName}
                              </span>
                              <span className="font-mono text-lg font-semibold tabular-nums text-neutral-950 dark:text-white">
                                {formatNaira(pendingCheckout.amountMinor, auth.tenant?.currency)}
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSandboxPay('success')}
                                className="flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Complete payment
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleSandboxPay('failed')}
                                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-4 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Simulate failure
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </Card>
                  </div>
                </div>

                {(data.subscriptions ?? []).length > 0 && (
                  <Card noPadding title="History">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                            <th className="px-5 py-3">Plan</th>
                            <th className="px-5 py-3">Start</th>
                            <th className="px-5 py-3">Expiry</th>
                            <th className="px-5 py-3">Fee</th>
                            <th className="px-5 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                          {(data.subscriptions ?? []).map((s: any) => (
                            <tr key={s.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                              <td className="px-5 py-3.5 font-medium text-neutral-950 dark:text-white">
                                {s.planName}
                                {s.isCurrent && (
                                  <span className="ml-2 rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[10px] text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                                    Current
                                  </span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-neutral-500">
                                {formatDateShort(s.startDate)}
                              </td>
                              <td className="px-5 py-3.5 text-neutral-800 dark:text-neutral-200">
                                {formatDateShort(s.expiryDate)}
                              </td>
                              <td className="px-5 py-3.5 font-mono font-semibold tabular-nums">
                                {formatNaira(s.feeSnapshotMinor, auth.tenant?.currency)}
                              </td>
                              <td className="px-5 py-3.5">
                                <StatusBadge status={s.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                )}
              </>
            )}
          </div>
        );
      }}
    </AppShell>
  );
}
