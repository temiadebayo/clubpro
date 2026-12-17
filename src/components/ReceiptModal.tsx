'use client';

import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { StatusBadge, apiFetch, formatDateTimeShort, formatNaira } from './ui';

export function ReceiptModal({
  receiptId,
  portalMode = false,
  onClose,
}: {
  receiptId: string | null;
  portalMode?: boolean;
  onClose: () => void;
}) {
  const [data, setData] = useState<{
    receipt: {
      receiptRef: string;
      obligationType: string;
      obligationSummary: string;
      amountMinor: number;
      currency: string;
      paymentMethod: string;
      issuedAt: string;
    };
    tenant: { displayName: string; legalName: string; currency: string } | null;
    member: { memberId: string; fullName: string; email: string | null } | null;
    payment: {
      paymentRef: string;
      verificationSource: string | null;
      providerReference: string | null;
    } | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!receiptId) return;
    setData(null);
    setError(null);
    const endpoint = portalMode
      ? `/api/portal/receipts/${receiptId}`
      : `/api/club/receipts/${receiptId}`;
    apiFetch<typeof data>(endpoint)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [receiptId, portalMode]);

  if (!receiptId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 animate-fadeIn">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-[#141414]">
        <div className="no-print flex items-center justify-between border-b border-neutral-100 px-5 py-3.5 dark:border-neutral-800">
          <h3 className="text-xs font-semibold text-neutral-950 dark:text-white">Receipt</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-800"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-6">
          {error && <p className="text-xs font-medium text-neutral-900 dark:text-white">{error}</p>}
          {!data && !error && (
            <div className="py-10 text-center text-xs text-neutral-500">Loading receipt...</div>
          )}
          {data && (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
                <div className="flex items-start gap-3">
                  <BrandLogo size="sm" surface="badge" />
                  <div>
                    <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                      {data.tenant?.displayName || 'Club Pro'}
                    </p>
                    <p className="mt-1 font-mono text-lg font-semibold text-neutral-950 dark:text-white">
                      {data.receipt.receiptRef}
                    </p>
                    <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                      {data.tenant?.legalName}
                    </p>
                  </div>
                </div>
                <StatusBadge status="VERIFIED" />
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-xs">
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Member</dt>
                  <dd className="mt-1 font-medium text-neutral-950 dark:text-white">
                    {data.member?.fullName}
                  </dd>
                  <dd className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    {data.member?.memberId}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Reference</dt>
                  <dd className="mt-1 font-mono text-neutral-950 dark:text-white">
                    {data.payment?.paymentRef}
                  </dd>
                  {data.payment?.providerReference && (
                    <dd className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      {data.payment.providerReference}
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Issued</dt>
                  <dd className="mt-1 text-neutral-800 dark:text-neutral-200">
                    {formatDateTimeShort(data.receipt.issuedAt)}
                  </dd>
                </div>
                <div>
                  <dt className="text-neutral-500 dark:text-neutral-400">Method</dt>
                  <dd className="mt-1 text-neutral-800 dark:text-neutral-200">
                    {data.receipt.paymentMethod.replace(/_/g, ' ').toLowerCase()}
                  </dd>
                </div>
              </dl>

              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-900">
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Summary</p>
                <p className="mt-1 text-xs font-medium text-neutral-950 dark:text-white">
                  {data.receipt.obligationSummary}
                </p>
                <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-neutral-300 pt-3 dark:border-neutral-700">
                  <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    Total paid
                  </span>
                  <span className="font-mono text-xl font-semibold text-neutral-950 tabular-nums dark:text-white">
                    {formatNaira(data.receipt.amountMinor, data.receipt.currency)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
