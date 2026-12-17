'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Clock, Download, FileText, Plus, Receipt, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ReceiptModal } from '@/components/ReceiptModal';
import {
  AlertBanner,
  Card,
  ConfirmModal,
  Drawer,
  EmptyState,
  KpiCard,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatNaira,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubFinancePage() {
  const [tab, setTab] = useState<'queue' | 'all' | 'balances'>('queue');
  const [payments, setPayments] = useState<any[]>([]);
  const [balances, setBalances] = useState<any[]>([]);
  const [subs, setSubs] = useState<any[]>([]);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const [verifyTarget, setVerifyTarget] = useState<any | null>(null);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);

  const [recordOpen, setRecordOpen] = useState(false);
  const [recordForm, setRecordForm] = useState({
    obligationType: 'SUBSCRIPTION' as 'SUBSCRIPTION' | 'OUTSTANDING_BALANCE',
    obligationId: '',
    memberUuid: '',
    amountMajor: '',
    method: 'BANK_TRANSFER' as 'CASH' | 'POS_CARD' | 'BANK_TRANSFER',
    providerReference: '',
    notes: '',
  });

  const loadAll = useCallback(async () => {
    try {
      const [pRes, sRes, bRes] = await Promise.all([
        apiFetch<{ payments: any[] }>('/api/club/payments'),
        apiFetch<{ subscriptions: any[] }>('/api/club/subscriptions').catch(() => ({
          subscriptions: [],
        })),
        apiFetch<{ balances: any[] }>('/api/club/hospitality/balances').catch(() => ({
          balances: [],
        })),
      ]);
      setPayments(pRes.payments);
      setSubs(sRes.subscriptions);
      setBalances(bRes.balances);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleVerifyConfirm(note: string) {
    if (!verifyTarget) return;
    try {
      const res = await apiFetch<{ receipt: { receiptRef: string } }>(
        `/api/club/payments/${verifyTarget.id}/verify`,
        { method: 'POST', body: JSON.stringify({ notes: note }) }
      );
      setMsg({
        type: 'success',
        text: `Verified ${verifyTarget.paymentRef} · Receipt ${res.receipt.receiptRef}`,
      });
      setVerifyTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
      setVerifyTarget(null);
    }
  }

  async function handleRefundConfirm(reason: string) {
    if (!refundTarget) return;
    try {
      await apiFetch(`/api/club/payments/${refundTarget.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          adjustmentType: 'REFUND',
          amountMinor: refundTarget.amountMinor,
          reason,
        }),
      });
      setMsg({ type: 'success', text: `Refunded ${refundTarget.paymentRef}.` });
      setRefundTarget(null);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/club/payments', {
        method: 'POST',
        body: JSON.stringify({
          memberUuid: recordForm.memberUuid,
          obligationType: recordForm.obligationType,
          obligationId: recordForm.obligationId,
          amountMinor: Math.round(Number(recordForm.amountMajor) * 100),
          method: recordForm.method,
          providerReference: recordForm.providerReference || undefined,
          notes: recordForm.notes || undefined,
        }),
      });
      setMsg({ type: 'success', text: 'Recorded as pending verification.' });
      setRecordOpen(false);
      await loadAll();
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }

  const pendingList = payments.filter((p) => p.status === 'PENDING' || p.status === 'INITIATED');
  const verifiedTotal = payments
    .filter((p) => p.status === 'VERIFIED')
    .reduce((s, p) => s + Number(p.amountMinor), 0);
  const outstandingTotal = balances
    .filter((b) => b.status !== 'SETTLED')
    .reduce((s, b) => s + Number(b.remainingAmountMinor), 0);

  return (
    <AppShell
      title="Finance"
      headerAction={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.location.assign('/api/club/exports/reconciliation?format=csv')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            onClick={() => setRecordOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
          >
            <Plus className="h-3.5 w-3.5" /> Record payment
          </button>
        </div>
      }
    >
      {(auth) => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard
              label="Pending"
              value={pendingList.length}
              hint="Awaiting verification"
              icon={<Clock className="h-4 w-4" />}
            />
            <KpiCard
              label="Verified collections"
              value={formatNaira(verifiedTotal, auth.tenant?.currency)}
              hint="Settled member receipts"
              icon={<Receipt className="h-4 w-4" />}
            />
            <KpiCard
              label="Deferred tabs"
              value={formatNaira(outstandingTotal, auth.tenant?.currency)}
              hint={`${balances.filter((b) => b.status !== 'SETTLED').length} open`}
              icon={<Wallet className="h-4 w-4" />}
            />
          </div>

          <SegmentedTabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'queue', label: 'Pending', count: pendingList.length },
              { id: 'all', label: 'All', count: payments.length },
              ...(auth.tenant?.enabledModules.includes('hospitality')
                ? [
                    {
                      id: 'balances' as const,
                      label: 'Deferred',
                      count: balances.filter((b) => b.status !== 'SETTLED').length,
                    },
                  ]
                : []),
            ]}
          />

          {(tab === 'queue' || tab === 'all') && (
            <Card title={tab === 'queue' ? 'Pending verification' : 'Payments'} noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Reference</th>
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Method</th>
                      <th className="px-5 py-3">Amount</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {(tab === 'queue' ? pendingList : payments).map((p) => (
                      <tr key={p.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5 font-mono font-medium text-neutral-950 dark:text-white">
                          {p.paymentRef}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-neutral-950 dark:text-white">
                            {p.memberName}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">{p.memberId}</p>
                        </td>
                        <td className="px-5 py-3.5 text-neutral-700 dark:text-neutral-300">
                          {p.obligationType.replace(/_/g, ' ').toLowerCase()}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="text-neutral-800 dark:text-neutral-200">
                            {p.method.replace(/_/g, ' ').toLowerCase()}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-400">
                            {p.providerReference || '—'}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {formatNaira(p.amountMinor, p.currency)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {(p.status === 'PENDING' || p.status === 'INITIATED') && (
                              <button
                                onClick={() => setVerifyTarget(p)}
                                className="inline-flex items-center gap-1 rounded-lg bg-neutral-950 px-3 py-1 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                              </button>
                            )}
                            {p.receiptId && (
                              <button
                                onClick={() => setReceiptId(p.receiptId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
                              >
                                <FileText className="h-3.5 w-3.5" /> Receipt
                              </button>
                            )}
                            {p.status === 'VERIFIED' && (
                              <button
                                onClick={() => setRefundTarget(p)}
                                className="rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 dark:border-neutral-800 dark:text-neutral-300"
                              >
                                Refund
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(tab === 'queue' ? pendingList : payments).length === 0 && (
                  <div className="p-6">
                    <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="No payments" />
                  </div>
                )}
              </div>
            </Card>
          )}

          {tab === 'balances' && (
            <Card title="Deferred balances" noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      <th className="px-5 py-3">Member</th>
                      <th className="px-5 py-3">Docket / bill</th>
                      <th className="px-5 py-3">Original</th>
                      <th className="px-5 py-3">Paid</th>
                      <th className="px-5 py-3">Remaining</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {balances.map((b) => (
                      <tr key={b.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-neutral-950 dark:text-white">
                            {b.memberName}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500">{b.memberId}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-mono font-medium text-neutral-950 dark:text-white">
                            {b.docketRef} / {b.billRef}
                          </p>
                          <p className="mt-0.5 text-[11px] text-neutral-500">{b.deferralReason}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono tabular-nums">
                          {formatNaira(b.originalAmountMinor)}
                        </td>
                        <td className="px-5 py-3.5 font-mono tabular-nums">
                          {formatNaira(b.verifiedPaidMinor)}
                        </td>
                        <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                          {formatNaira(b.remainingAmountMinor)}
                        </td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={b.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          {b.status !== 'SETTLED' && (
                            <button
                              onClick={() => {
                                setRecordForm({
                                  obligationType: 'OUTSTANDING_BALANCE',
                                  obligationId: b.id,
                                  memberUuid: b.memberUuid,
                                  amountMajor: String(b.remainingAmountMinor / 100),
                                  method: 'BANK_TRANSFER',
                                  providerReference: '',
                                  notes: `Settlement for ${b.billRef}`,
                                });
                                setRecordOpen(true);
                              }}
                              className="rounded-lg border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-white"
                            >
                              Settle
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Drawer
            open={recordOpen}
            onClose={() => setRecordOpen(false)}
            title="Record offline payment"
            size="md"
          >
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Type
                </label>
                <select
                  value={recordForm.obligationType}
                  onChange={(e) =>
                    setRecordForm({
                      ...recordForm,
                      obligationType: e.target.value as 'SUBSCRIPTION' | 'OUTSTANDING_BALANCE',
                      obligationId: '',
                      memberUuid: '',
                    })
                  }
                  className={inputCls}
                >
                  <option value="SUBSCRIPTION">Subscription</option>
                  <option value="OUTSTANDING_BALANCE">Deferred tab</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Obligation
                </label>
                <select
                  required
                  value={recordForm.obligationId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (recordForm.obligationType === 'SUBSCRIPTION') {
                      const s = subs.find((x) => x.id === val);
                      setRecordForm({
                        ...recordForm,
                        obligationId: val,
                        memberUuid: s?.memberUuid || '',
                        amountMajor: s ? String(s.currentPlanFeeMinor / 100) : '',
                      });
                    } else {
                      const b = balances.find((x) => x.id === val);
                      setRecordForm({
                        ...recordForm,
                        obligationId: val,
                        memberUuid: b?.memberUuid || '',
                        amountMajor: b ? String(b.remainingAmountMinor / 100) : '',
                      });
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">Choose...</option>
                  {recordForm.obligationType === 'SUBSCRIPTION'
                    ? subs.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.memberId} — {s.memberName} ({s.planName})
                        </option>
                      ))
                    : balances
                        .filter((b) => b.status !== 'SETTLED')
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.memberId} — {b.billRef} ({formatNaira(b.remainingAmountMinor)})
                          </option>
                        ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Method
                  </label>
                  <select
                    value={recordForm.method}
                    onChange={(e) => setRecordForm({ ...recordForm, method: e.target.value as any })}
                    className={inputCls}
                  >
                    <option value="BANK_TRANSFER">Bank transfer</option>
                    <option value="POS_CARD">POS / Card</option>
                    <option value="CASH">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Amount (NGN)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={recordForm.amountMajor}
                    onChange={(e) => setRecordForm({ ...recordForm, amountMajor: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Reference
                </label>
                <input
                  value={recordForm.providerReference}
                  onChange={(e) =>
                    setRecordForm({ ...recordForm, providerReference: e.target.value })
                  }
                  className={`${inputCls} font-mono`}
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordOpen(false)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-neutral-950 px-5 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Submit
                </button>
              </div>
            </form>
          </Drawer>

          <ConfirmModal
            open={Boolean(verifyTarget)}
            title={`Verify ${verifyTarget?.paymentRef}?`}
            description={`Confirm ${verifyTarget ? formatNaira(verifyTarget.amountMinor) : ''} via ${verifyTarget?.method} and issue receipt.`}
            confirmLabel="Verify"
            onCancel={() => setVerifyTarget(null)}
            onConfirm={handleVerifyConfirm}
          />

          <ConfirmModal
            open={Boolean(refundTarget)}
            title={`Refund ${refundTarget?.paymentRef}?`}
            description="Marks payment refunded and records adjustment."
            danger
            reasonRequired
            onCancel={() => setRefundTarget(null)}
            onConfirm={handleRefundConfirm}
          />

          <ReceiptModal receiptId={receiptId} onClose={() => setReceiptId(null)} />
        </div>
      )}
    </AppShell>
  );
}
