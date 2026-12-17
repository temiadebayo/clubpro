'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { AlertBanner, Card, StatusBadge, apiFetch } from '@/components/ui';

const inputCls =
  'mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300';

export default function ClubSettingsPage() {
  const [config, setConfig] = useState<any | null>(null);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      const res = await apiFetch<{ config: any }>('/api/club/settings');
      setConfig(res.config);
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function saveSection(payload: Record<string, unknown>, label: string) {
    setSaving(true);
    try {
      const res = await apiFetch<{ config: any }>('/api/club/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setConfig(res.config);
      setMsg({ type: 'success', text: `${label} saved.` });
    } catch (err) {
      setMsg({ type: 'error', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="Settings">
      {() => (
        <div className="space-y-6">
          {msg && <AlertBanner type={msg.type} message={msg.text} onDismiss={() => setMsg(null)} />}

          {config && (
            <div className="grid gap-5 lg:grid-cols-2">
              <Card
                title="Reminders & grace"
                action={
                  <StatusBadge
                    status={config.reminderPolicy.approved ? 'ACTIVE' : 'PENDING'}
                    label={config.reminderPolicy.approved ? 'Approved' : 'Pending'}
                  />
                }
              >
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Initial (days)
                      </label>
                      <input
                        type="number"
                        value={config.reminderPolicy.initialDaysBefore}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            reminderPolicy: {
                              ...config.reminderPolicy,
                              initialDaysBefore: Number(e.target.value),
                            },
                          })
                        }
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Weekly (days)
                      </label>
                      <input
                        type="number"
                        value={config.reminderPolicy.weeklyStartDaysBefore}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            reminderPolicy: {
                              ...config.reminderPolicy,
                              weeklyStartDaysBefore: Number(e.target.value),
                            },
                          })
                        }
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Daily (days)
                      </label>
                      <input
                        type="number"
                        value={config.reminderPolicy.dailyStartDaysBefore}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            reminderPolicy: {
                              ...config.reminderPolicy,
                              dailyStartDaysBefore: Number(e.target.value),
                            },
                          })
                        }
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-xs font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={config.reminderPolicy.approved}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          reminderPolicy: { ...config.reminderPolicy, approved: e.target.checked },
                        })
                      }
                    />
                    Reminder cadence approved
                  </label>

                  <div className="grid grid-cols-2 items-end gap-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Grace period (hours)
                      </label>
                      <input
                        type="number"
                        value={config.gracePolicy.durationHours}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            gracePolicy: {
                              ...config.gracePolicy,
                              durationHours: Number(e.target.value),
                            },
                          })
                        }
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <label className="flex h-10 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3 text-xs font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                      <input
                        type="checkbox"
                        checked={config.gracePolicy.approved}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            gracePolicy: { ...config.gracePolicy, approved: e.target.checked },
                          })
                        }
                      />
                      Grace approved
                    </label>
                  </div>

                  <button
                    disabled={saving}
                    onClick={() =>
                      saveSection(
                        {
                          reminderPolicy: config.reminderPolicy,
                          gracePolicy: config.gracePolicy,
                        },
                        'Subscription policy'
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save
                  </button>
                </div>
              </Card>

              <Card
                title="Hospitality & EOD"
                action={
                  <StatusBadge
                    status={config.hospitalityPolicy.approved ? 'ACTIVE' : 'PENDING'}
                    label={config.hospitalityPolicy.approved ? 'Approved' : 'Draft'}
                  />
                }
              >
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Default credit limit (NGN)
                    </label>
                    <input
                      type="number"
                      value={config.hospitalityPolicy.defaultCreditThresholdMinor / 100}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          hospitalityPolicy: {
                            ...config.hospitalityPolicy,
                            defaultCreditThresholdMinor: Math.round(Number(e.target.value) * 100),
                          },
                        })
                      }
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Day close time
                      </label>
                      <input
                        value={config.hospitalityPolicy.eodCloseTime}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            hospitalityPolicy: {
                              ...config.hospitalityPolicy,
                              eodCloseTime: e.target.value,
                            },
                          })
                        }
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Open tab policy
                      </label>
                      <select
                        value={config.hospitalityPolicy.eodOpenTabPolicy}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            hospitalityPolicy: {
                              ...config.hospitalityPolicy,
                              eodOpenTabPolicy: e.target.value,
                            },
                          })
                        }
                        className={inputCls}
                      >
                        <option value="SUPERVISOR_REVIEW">Supervisor review</option>
                        <option value="CARRY_FORWARD">Carry forward</option>
                        <option value="REQUIRE_BILL_OR_DEFER">Require bill or defer</option>
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-xs font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={config.hospitalityPolicy.requireDualControlPaymentVerification}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          hospitalityPolicy: {
                            ...config.hospitalityPolicy,
                            requireDualControlPaymentVerification: e.target.checked,
                          },
                        })
                      }
                    />
                    Require separate verifier for hospitality payments
                  </label>
                  <button
                    disabled={saving}
                    onClick={() =>
                      saveSection(
                        { hospitalityPolicy: config.hospitalityPolicy },
                        'Hospitality policy'
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save
                  </button>
                </div>
              </Card>

              <Card title="Access adapter">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Provider
                    </label>
                    <select
                      value={config.accessPolicy.providerType}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          accessPolicy: { ...config.accessPolicy, providerType: e.target.value },
                        })
                      }
                      className={inputCls}
                    >
                      <option value="SIMULATED">Simulated controller</option>
                      <option value="MANUAL_FALLBACK">Manual fallback</option>
                      <option value="WEBHOOK_REST">REST webhook</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 text-xs font-medium text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={config.accessPolicy.simulateFailure}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          accessPolicy: {
                            ...config.accessPolicy,
                            simulateFailure: e.target.checked,
                          },
                        })
                      }
                    />
                    Simulate controller outage
                  </label>
                  <button
                    disabled={saving}
                    onClick={() =>
                      saveSection({ accessPolicy: config.accessPolicy }, 'Access settings')
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save
                  </button>
                </div>
              </Card>

              <Card title="Club profile">
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                      Display title
                    </label>
                    <input
                      value={config.branding.logoText}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          branding: { ...config.branding, logoText: e.target.value },
                        })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Support email
                      </label>
                      <input
                        value={config.branding.supportEmail}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            branding: { ...config.branding, supportEmail: e.target.value },
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400">
                        Accent swatch
                      </label>
                      <input
                        type="color"
                        value={config.branding.primaryColor}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            branding: { ...config.branding, primaryColor: e.target.value },
                          })
                        }
                        className="mt-1.5 h-10 w-full rounded-lg border border-neutral-200 bg-white p-1 dark:border-neutral-800 dark:bg-neutral-950"
                      />
                    </div>
                  </div>
                  <button
                    disabled={saving}
                    onClick={() => saveSection({ branding: config.branding }, 'Profile')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-950 px-4 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Save
                  </button>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
