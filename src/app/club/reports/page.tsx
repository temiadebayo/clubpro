'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Printer } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AlertBanner, Card, SegmentedTabs, apiFetch } from '@/components/ui';

const REPORTS = [
  { id: 'membership', label: 'Membership' },
  { id: 'subscriptions', label: 'Subscriptions' },
  { id: 'hospitality', label: 'Hospitality' },
  { id: 'outstanding', label: 'Outstanding' },
  { id: 'reconciliation', label: 'Reconciliation' },
] as const;

export default function ClubReportsPage() {
  const [reportType, setReportType] =
    useState<(typeof REPORTS)[number]['id']>('reconciliation');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<{ title: string; rows: Array<Record<string, unknown>> } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await apiFetch<any>(`/api/club/reports/${reportType}?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [reportType, from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const qsExport = new URLSearchParams();
  if (from) qsExport.set('from', from);
  if (to) qsExport.set('to', to);

  const columns = data?.rows?.[0] ? Object.keys(data.rows[0]) : [];

  return (
    <AppShell
      title="Reports"
      headerAction={
        <div className="no-print flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              window.location.assign(
                `/api/club/exports/${reportType}?format=csv&${qsExport.toString()}`
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              window.location.assign(
                `/api/club/exports/${reportType}?format=xlsx&${qsExport.toString()}`
              )
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
          >
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      }
    >
      {() => (
        <div className="space-y-6">
          {error && <AlertBanner type="error" message={error} />}

          <div className="no-print flex flex-wrap items-center justify-between gap-4">
            <SegmentedTabs
              value={reportType}
              onChange={setReportType}
              tabs={REPORTS.map((r) => ({ id: r.id, label: r.label }))}
            />

            <div className="flex items-center gap-2">
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200"
              />
              <span className="text-xs text-neutral-400">to</span>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200"
              />
            </div>
          </div>

          {data && (
            <Card title={data.title} subtitle={`${data.rows.length} rows`} noPadding>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-medium text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
                      {columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-5 py-3">
                          {col.replace(/([A-Z])/g, ' $1')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
                    {data.rows.map((row, i) => (
                      <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/60">
                        {columns.map((col) => (
                          <td
                            key={col}
                            className="whitespace-nowrap px-5 py-3 text-neutral-700 dark:text-neutral-300"
                          >
                            {String(row[col] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {data.rows.length === 0 && (
                      <tr>
                        <td className="px-6 py-10 text-center text-xs text-neutral-500">
                          No records found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}
    </AppShell>
  );
}
