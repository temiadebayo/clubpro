'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Check, Mail, MessageSquare } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  Card,
  EmptyState,
  SegmentedTabs,
  StatusBadge,
  apiFetch,
  formatDateTimeShort,
} from '@/components/ui';

export default function PortalNotificationsPage() {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'READ'>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: any[] }>('/api/portal/dashboard');
      setNotifications(res.notifications ?? []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function markRead(id: string) {
    setBusyId(id);
    try {
      await apiFetch(`/api/portal/notifications/${id}/read`, { method: 'POST' });
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const unreadCount = notifications.filter((n) => !n.readAt).length;
  const readCount = notifications.length - unreadCount;
  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.readAt;
    if (filter === 'READ') return Boolean(n.readAt);
    return true;
  });

  function renderChannelIcon(channel: string) {
    if (channel === 'EMAIL') return <Mail className="h-4 w-4 text-neutral-500" />;
    if (channel === 'SMS') return <MessageSquare className="h-4 w-4 text-neutral-500" />;
    return <Bell className="h-4 w-4 text-neutral-500" />;
  }

  return (
    <AppShell title="Notifications">
      {() => (
        <div className="space-y-6 animate-fade-in">
          {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

          <SegmentedTabs
            value={filter}
            onChange={(v) => setFilter(v as 'ALL' | 'UNREAD' | 'READ')}
            tabs={[
              { id: 'ALL', label: 'All', count: notifications.length },
              { id: 'UNREAD', label: 'Unread', count: unreadCount },
              { id: 'READ', label: 'Read', count: readCount },
            ]}
          />

          <Card title={`Inbox (${filtered.length})`}>
            {filtered.length === 0 ? (
              <EmptyState icon={<Bell className="h-5 w-5" />} title="No notifications" />
            ) : (
              <div className="space-y-3">
                {filtered.map((n) => {
                  const isUnread = !n.readAt;
                  return (
                    <div
                      key={n.id}
                      className={`rounded-lg border p-4 transition ${
                        isUnread
                          ? 'border-neutral-300 border-l-2 border-l-neutral-950 bg-neutral-50/70 dark:border-neutral-700 dark:border-l-white dark:bg-neutral-900'
                          : 'border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#141414]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="flex items-start gap-3">
                          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-950">
                            {renderChannelIcon(n.channel)}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-xs font-semibold text-neutral-950 dark:text-white">
                                {n.title}
                              </h3>
                              <StatusBadge status={n.channel} />
                            </div>
                            <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
                              {n.body}
                            </p>
                            <p className="mt-1.5 text-[11px] text-neutral-400">
                              {formatDateTimeShort(n.createdAt)}
                              {n.readAt && ` · Read ${formatDateTimeShort(n.readAt)}`}
                            </p>
                          </div>
                        </div>

                        {isUnread && (
                          <button
                            type="button"
                            disabled={busyId === n.id}
                            onClick={() => markRead(n.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-200"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {busyId === n.id ? 'Updating...' : 'Mark read'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
