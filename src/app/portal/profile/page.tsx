'use client';

import React, { useEffect, useState } from 'react';
import { Lock, Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AlertBanner,
  AvatarBadge,
  Card,
  StatusBadge,
  apiFetch,
  formatDateShort,
} from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function PortalProfilePage() {
  const [data, setData] = useState<any | null>(null);
  const [form, setForm] = useState({
    email: '',
    phone: '',
    address: '',
    emergencyContact: '',
    notifyEmail: true,
    notifySms: false,
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    apiFetch<any>('/api/portal/dashboard')
      .then((res) => {
        setData(res);
        setForm({
          email: res.member.email || '',
          phone: res.member.phone || '',
          address: res.member.address || '',
          emergencyContact: res.member.emergencyContact || '',
          notifyEmail: res.member.notificationPreferences?.email ?? true,
          notifySms: res.member.notificationPreferences?.sms ?? false,
        });
      })
      .catch((e) => setMsg({ type: 'error', text: e.message }));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      await apiFetch('/api/portal/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          email: form.email,
          phone: form.phone,
          address: form.address,
          emergencyContact: form.emergencyContact,
          notificationPreferences: {
            inApp: true,
            email: form.notifyEmail,
            sms: form.notifySms,
          },
        }),
      });
      setMsg({ type: 'success', text: 'Profile updated.' });
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="Profile">
      {() => (
        <div className="space-y-6 animate-fade-in">
          {msg && (
            <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />
          )}

          {data && (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="lg:col-span-4">
                <Card title="Membership details">
                  <div className="space-y-5">
                    <div className="flex items-center gap-3.5">
                      <AvatarBadge name={data.member.fullName} size="lg" />
                      <div>
                        <h2 className="text-base font-semibold text-neutral-950 dark:text-white">
                          {data.member.fullName}
                        </h2>
                        <div className="mt-1">
                          <StatusBadge status={data.member.standing} />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-neutral-100 pt-4 text-xs dark:border-neutral-800">
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500">
                          <span className="text-[11px]">Member ID</span>
                          <Lock className="h-3 w-3" />
                        </div>
                        <p className="mt-1 font-mono font-semibold text-neutral-950 dark:text-white">
                          {data.member.memberId}
                        </p>
                      </div>

                      <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900">
                        <div className="flex items-center justify-between text-neutral-500">
                          <span className="text-[11px]">Category</span>
                          <Lock className="h-3 w-3" />
                        </div>
                        <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                          {data.category?.name || 'Member'}
                        </p>
                      </div>

                      <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 dark:border-neutral-800 dark:bg-neutral-900">
                        <span className="text-[11px] text-neutral-500">Joined</span>
                        <p className="mt-1 font-medium text-neutral-950 dark:text-white">
                          {formatDateShort(data.member.dateJoined)}
                        </p>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>

              <div className="lg:col-span-8">
                <Card title="Contact & notifications">
                  <form onSubmit={handleSave} className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          Email
                        </label>
                        <input
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          Phone
                        </label>
                        <input
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          className={`${inputCls} font-mono`}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          Address
                        </label>
                        <input
                          value={form.address}
                          onChange={(e) => setForm({ ...form, address: e.target.value })}
                          className={inputCls}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                          Emergency contact
                        </label>
                        <input
                          value={form.emergencyContact}
                          onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                      <label className="flex cursor-pointer items-center justify-between rounded-lg border border-neutral-200 p-3.5 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900">
                        <div>
                          <p className="text-xs font-medium text-neutral-950 dark:text-white">
                            Email receipts &amp; reminders
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={form.notifyEmail}
                          onChange={(e) => setForm({ ...form, notifyEmail: e.target.checked })}
                          className="h-4 w-4 rounded border-neutral-300"
                        />
                      </label>

                      <label className="flex cursor-pointer items-center justify-between rounded-lg border border-neutral-200 p-3.5 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900">
                        <div>
                          <p className="text-xs font-medium text-neutral-950 dark:text-white">
                            SMS alerts
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={form.notifySms}
                          onChange={(e) => setForm({ ...form, notifySms: e.target.checked })}
                          className="h-4 w-4 rounded border-neutral-300"
                        />
                      </label>
                    </div>

                    <div className="flex justify-end border-t border-neutral-100 pt-4 dark:border-neutral-800">
                      <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40 dark:bg-white dark:text-neutral-950"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {saving ? 'Saving...' : 'Save'}
                      </button>
                    </div>
                  </form>
                </Card>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
