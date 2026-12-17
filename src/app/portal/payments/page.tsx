'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, CreditCard, FileText, Receipt } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { ReceiptModal } from '@/components/ReceiptModal';
import {
  AlertBanner,
  Card,
  EmptyState,
  KpiCard,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
  formatNaira,
} from '@/components/ui';

export default function PortalPaymentsPage() {
  const [data, setData] = useState<any | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<any>('/api/portal/dashboard')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  const receiptByPayment = new Map<string, any>(
    (data?.receipts ?? []).map((r: any) => [r.paymentId, r])
  );

  return (
    <AppShell
      title="Payments"
      headerAction={
        <Link
          href="/portal/subscription"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
        >
          <CreditCard className="h-3.5 w-3.5" /> Renew
        </Link>
      }
    >
      {(auth) => {
        const payments = data?.payments ?? [];
        const verifiedPayments = payments.filter((p: any) => p.status === 'VERIFIED');
        const settledTotalMinor = verifiedPayments.reduce(
          (sum: number, p: any) => sum + Number(p.amountMinor || 0),
          0
        );

        return (
          <div className="space-y-6 animate-fade-in">
            {error && <AlertBanner type="error" message={error} />}

            {data && (
              <>
                <div className="grid gap-4 sm:grid-cols-3">
                  <KpiCard
                    label="Settled"
                    value={formatNaira(settledTotalMinor, auth.tenant?.currency)}
                    hint={`${verifiedPayments.length} verified`}
                    icon={<CheckCircle2 className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Receipts"
                    value={data.receipts?.length ?? 0}
                    hint="Issued"
                    icon={<Receipt className="h-4 w-4" />}
                  />
                  <KpiCard
                    label="Payments"
                    value={payments.length}
                    hint="Total"
                    icon={<CreditCard className="h-4 w-4" />}
                  />
                </div>

                <Card noPadding title={`History (${payments.length})`}>
                  {payments.length === 0 ? (
                    <div className="p-6">
                      <EmptyState icon={<Receipt className="h-5 w-5" />} title="No payments yet" />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                            <th className="px-5 py-3">Reference</th>
                            <th className="px-5 py-3">Type</th>
                            <th className="px-5 py-3">Method</th>
                            <th className="px-5 py-3">Amount</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3">Date</th>
                            <th className="px-5 py-3 text-right">Receipt</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                          {payments.map((p: any) => {
                            const rec = receiptByPayment.get(p.id);
                            return (
                              <tr
                                key={p.id}
                                className="transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900/60"
                              >
                                <td className="px-5 py-3.5 font-mono font-medium text-neutral-950 dark:text-white">
                                  {p.paymentRef}
                                </td>
                                <td className="px-5 py-3.5 text-neutral-700 dark:text-neutral-300">
                                  {p.obligationType.replace(/_/g, ' ').toLowerCase()}
                                </td>
                                <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                                  {p.method.replace(/_/g, ' ').toLowerCase()}
                                </td>
                                <td className="px-5 py-3.5 font-mono font-semibold tabular-nums text-neutral-950 dark:text-white">
                                  {formatNaira(p.amountMinor, p.currency)}
                                </td>
                                <td className="px-5 py-3.5">
                                  <StatusBadge status={p.status} />
                                </td>
                                <td className="px-5 py-3.5 text-neutral-500 dark:text-neutral-400">
                                  {formatDateTimeShort(p.createdAt)}
                                </td>
                                <td className="px-5 py-3.5 text-right">
                                  {rec ? (
                                    <button
                                      type="button"
                                      onClick={() => setReceiptId(rec.id)}
                                      className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white"
                                    >
                                      <FileText className="h-3.5 w-3.5" />
                                      {rec.receiptRef}
                                    </button>
                                  ) : (
                                    <span className="text-neutral-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>
              </>
            )}

            <ReceiptModal receiptId={receiptId} portalMode onClose={() => setReceiptId(null)} />
          </div>
        );
      }}
    </AppShell>
  );
}
