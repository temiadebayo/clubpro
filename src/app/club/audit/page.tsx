'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AlertBanner, Card, StatusBadge, apiFetch, formatDateTimeShort } from '@/components/ui';

export default function ClubAuditPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [category, setCategory] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    try {
      const qs = category ? `?category=${encodeURIComponent(category)}` : '';
      const res = await apiFetch<{ logs: any[] }>(`/api/club/audit${qs}`);
      setLogs(res.logs);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [category]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <AppShell title="Audit log">
      {() => (
        <div className="space-y-6">
          {error && <AlertBanner type="error" message={error} />}

          <Card
            title={`Events (${logs.length})`}
            action={
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-9 rounded-lg border border-neutral-200 bg-white px-3 text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200"
              >
                <option value="">All categories</option>
                <option value="IAM">IAM</option>
                <option value="MEMBERSHIP">Membership</option>
                <option value="SUBSCRIPTION">Subscription</option>
                <option value="PAYMENT">Payment</option>
                <option value="ACCESS">Access</option>
                <option value="HOSPITALITY">Hospitality</option>
                <option value="CONFIG">Config</option>
                <option value="EXPORT">Export</option>
              </select>
            }
          >
            <div className="relative space-y-3.5 before:absolute before:bottom-2 before:left-[13px] before:top-2 before:w-px before:bg-neutral-200 dark:before:bg-neutral-800">
              {logs.map((l) => (
                <div key={l.id} className="relative pl-9">
                  <div className="absolute left-0 top-1.5 flex h-7 w-7 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-600 dark:border-neutral-800 dark:bg-[#141414] dark:text-neutral-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </div>
                  <div className="rounded-lg border border-neutral-200 bg-neutral-50/50 p-3.5 text-xs dark:border-neutral-800 dark:bg-neutral-900/40">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={l.category} />
                        <span className="font-mono font-medium text-neutral-950 dark:text-white">
                          {l.action}
                        </span>
                        {l.targetLabel && (
                          <span className="text-neutral-500 dark:text-neutral-400">
                            · {l.targetLabel}
                          </span>
                        )}
                      </div>
                      <span className="text-neutral-400">{formatDateTimeShort(l.createdAt)}</span>
                    </div>
                    <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">
                      <strong className="font-medium text-neutral-950 dark:text-white">
                        {l.actorName}
                      </strong>{' '}
                      · {l.actorRole.replace(/_/g, ' ').toLowerCase()}
                      {l.supportSessionId && (
                        <span className="ml-2 rounded border border-neutral-900 px-1.5 py-0.5 text-[10px] font-medium text-neutral-900 dark:border-neutral-300 dark:text-white">
                          Support session
                        </span>
                      )}
                    </p>
                    {l.reason && (
                      <p className="mt-1 text-neutral-600 dark:text-neutral-400">{l.reason}</p>
                    )}
                    {(l.beforeState || l.afterState) && (
                      <div className="mt-2.5 grid gap-2 font-mono text-[11px] sm:grid-cols-2">
                        {l.beforeState && (
                          <div className="overflow-x-auto rounded-md border border-neutral-200 bg-white p-2 text-neutral-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                            <span className="font-semibold">Before: </span>
                            {JSON.stringify(l.beforeState)}
                          </div>
                        )}
                        {l.afterState && (
                          <div className="overflow-x-auto rounded-md border border-neutral-200 bg-white p-2 text-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100">
                            <span className="font-semibold">After: </span>
                            {JSON.stringify(l.afterState)}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
