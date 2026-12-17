'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Info,
  KeyRound,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';

export function formatNaira(minor: number, currency = 'NGN'): string {
  const symbol = currency === 'NGN' ? '₦' : `${currency} `;
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor) / 100;
  return `${sign}${symbol}${abs.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateShort(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTimeShort(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type BadgeTier = 'positive' | 'pending' | 'critical' | 'neutral';

const POSITIVE_KEYS = new Set([
  'ACTIVE',
  'VERIFIED',
  'SETTLED',
  'PERMITTED',
  'SYNCED',
  'PAID',
  'COMMITTED',
  'VALID',
  'DELIVERED',
  'OPEN',
]);

const PENDING_KEYS = new Set([
  'ISSUED',
  'PARTIALLY_PAID',
  'PARTIALLY_ISSUED',
  'SUBMITTED',
  'PREVIEW',
  'EXPIRING_SOON',
  'GRACE_PERIOD',
  'PILOT_TRIAL',
  'PENDING',
  'PENDING_PAYMENT',
  'PAYMENT_VERIFICATION',
  'AWAITING_PAYMENT',
  'BILL_CLOSURE_REQUESTED',
  'WARNING',
  'PAST_DUE',
  'PENDING_SYNC',
  'MANUAL_FALLBACK',
  'EXEMPTED',
  'OVERRIDE_PERMITTED',
]);

const CRITICAL_KEYS = new Set([
  'EXPIRED',
  'SUSPENDED',
  'RESTRICTED',
  'FAILED',
  'SYNC_FAILED',
  'EXHAUSTED',
  'ERROR',
  'DUPLICATE',
  'REVERSED',
  'OVERRIDE_RESTRICTED',
]);

const TIER_STYLES: Record<BadgeTier, { pill: string; dot: string }> = {
  positive: {
    pill: 'bg-neutral-100 text-neutral-900 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-100 dark:border-neutral-700',
    dot: 'bg-neutral-950 dark:bg-white',
  },
  pending: {
    pill: 'bg-white text-neutral-700 border-neutral-300 dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-700',
    dot: 'border-[1.5px] border-neutral-900 dark:border-neutral-200 bg-transparent',
  },
  critical: {
    pill: 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950 dark:border-white',
    dot: 'bg-white dark:bg-neutral-950',
  },
  neutral: {
    pill: 'bg-neutral-50 text-neutral-500 border-neutral-200 dark:bg-neutral-900/60 dark:text-neutral-400 dark:border-neutral-800',
    dot: 'bg-neutral-400 dark:bg-neutral-500',
  },
};

function formatBadgeText(raw: string): string {
  const words = raw.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function StatusBadge({
  status,
  label,
}: {
  status: string | null | undefined;
  label?: string;
}) {
  const key = (status || 'UNKNOWN').toUpperCase();
  const tier: BadgeTier = POSITIVE_KEYS.has(key)
    ? 'positive'
    : PENDING_KEYS.has(key)
    ? 'pending'
    : CRITICAL_KEYS.has(key)
    ? 'critical'
    : 'neutral';
  const style = TIER_STYLES[tier];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${style.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
      {label ?? formatBadgeText(key)}
    </span>
  );
}

export function AvatarBadge({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const clean = (name || 'CP').trim();
  const parts = clean.split(/\s+/);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
      : clean.slice(0, 2).toUpperCase();
  const dims =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
      ? 'h-12 w-12 text-sm'
      : 'h-9 w-9 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 ${dims}`}
    >
      {initials}
    </span>
  );
}

export function StateDimensionStrip({
  standing,
  subscriptionStatus,
  accessEligibility,
  accessSyncState,
  outstandingMinor = 0,
}: {
  standing?: string | null;
  subscriptionStatus?: string | null;
  accessEligibility?: string | null;
  accessSyncState?: string | null;
  outstandingMinor?: number;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-neutral-400" />
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Standing
          </span>
        </div>
        <StatusBadge status={standing || 'UNKNOWN'} />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="flex items-center gap-2">
          <CreditCard className="h-3.5 w-3.5 text-neutral-400" />
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Subscription
          </span>
        </div>
        <StatusBadge status={subscriptionStatus || 'NONE'} />
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="flex items-center gap-2">
          <KeyRound className="h-3.5 w-3.5 text-neutral-400" />
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Access
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <StatusBadge status={accessEligibility || 'RESTRICTED'} />
          {accessSyncState && <StatusBadge status={accessSyncState} />}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-200 bg-neutral-50/70 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/70">
        <div className="flex items-center gap-2">
          <Wallet className="h-3.5 w-3.5 text-neutral-400" />
          <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            Deferred
          </span>
        </div>
        <span
          className={`font-mono text-xs tabular-nums ${
            outstandingMinor > 0
              ? 'font-semibold text-neutral-950 dark:text-white'
              : 'font-medium text-neutral-500 dark:text-neutral-400'
          }`}
        >
          {formatNaira(outstandingMinor)}
        </span>
      </div>
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-white shadow-card dark:border-neutral-800 dark:bg-[#141414] ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 px-5 py-4 dark:border-neutral-800/80">
          <div>
            {title && (
              <h2 className="text-sm font-semibold tracking-tight text-neutral-950 dark:text-white">
                {title}
              </h2>
            )}
            {subtitle && (
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  progress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: string;
  icon?: React.ReactNode;
  progress?: number;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-card dark:border-neutral-800 dark:bg-[#141414]">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">{label}</p>
        {icon && <div className="shrink-0 text-neutral-400 dark:text-neutral-500">{icon}</div>}
      </div>
      <p className="mt-2.5 text-2xl font-semibold tracking-tight text-neutral-950 tabular-nums dark:text-white">
        {value}
      </p>
      {typeof progress === 'number' && (
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-neutral-800">
          <div
            className="h-full rounded-full bg-neutral-900 transition-all dark:bg-white"
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      )}
      {hint && <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Array<{ id: T; label: string; count?: number }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-100 p-1 dark:border-neutral-800 dark:bg-neutral-900">
      {tabs.map((t) => {
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              active
                ? 'bg-white text-neutral-950 shadow-sm dark:bg-neutral-800 dark:text-white'
                : 'text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            <span>{t.label}</span>
            {typeof t.count === 'number' && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                  active
                    ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-700 dark:text-neutral-100'
                    : 'bg-neutral-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  size = 'lg',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const widthCls =
    size === 'md' ? 'max-w-md' : size === 'xl' ? 'max-w-3xl' : 'max-w-xl';

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px] animate-fadeIn">
      <div className="flex-1" onClick={onClose} />
      <div
        className={`relative flex h-full w-full ${widthCls} flex-col border-l border-neutral-200 bg-white shadow-2xl animate-slideInRight dark:border-neutral-800 dark:bg-[#141414]`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-neutral-100 px-6 py-4 dark:border-neutral-800">
          <div>
            <h3 className="text-base font-semibold tracking-tight text-neutral-950 dark:text-white">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50/50 px-6 py-10 text-center dark:border-neutral-800 dark:bg-neutral-900/30">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
        {icon}
      </div>
      <h3 className="mt-3 text-sm font-medium text-neutral-900 dark:text-neutral-100">{title}</h3>
      {description && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function AlertBanner({
  type = 'info',
  message,
  onDismiss,
}: {
  type?: 'info' | 'success' | 'error' | 'warning';
  message: string;
  onDismiss?: () => void;
}) {
  const isStrong = type === 'error' || type === 'warning';
  const Icon =
    type === 'success'
      ? CheckCircle2
      : type === 'error' || type === 'warning'
      ? AlertTriangle
      : Info;

  return (
    <div
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
        isStrong
          ? 'border-neutral-900 bg-neutral-50 text-neutral-950 dark:border-neutral-300 dark:bg-neutral-900 dark:text-white'
          : 'border-neutral-200 bg-neutral-50 text-neutral-800 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-neutral-700 dark:text-neutral-300" />
        <span className="leading-relaxed">{message}</span>
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-200/60 dark:hover:bg-neutral-800"
          aria-label="Dismiss"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  reasonRequired = false,
  reasonLabel = 'Reason',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  reasonRequired?: boolean;
  reasonLabel?: string;
  loading?: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = React.useState('');
  React.useEffect(() => {
    if (!open) setReason('');
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4 animate-fadeIn">
      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl dark:border-neutral-800 dark:bg-[#141414]">
        <h3 className="text-base font-semibold tracking-tight text-neutral-950 dark:text-white">
          {title}
        </h3>
        <p className="mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">
          {description}
        </p>
        {reasonRequired && (
          <div className="mt-4">
            <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
              {reasonLabel} *
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="Reason..."
              className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 focus:border-neutral-900 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:focus:border-neutral-300"
            />
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-neutral-200 bg-white px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:bg-neutral-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || (reasonRequired && reason.trim().length < 3)}
            onClick={() => onConfirm(reason.trim())}
            className={`rounded-lg px-4 py-2 text-xs font-medium disabled:opacity-40 ${
              danger
                ? 'border border-neutral-950 bg-neutral-950 text-white hover:bg-neutral-800 dark:border-white dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
                : 'bg-neutral-950 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = data?.error;
    const err = new Error(errObj?.message || `Request failed (${res.status})`) as Error & {
      code?: string;
      details?: unknown;
      status?: number;
    };
    err.code = errObj?.code;
    err.details = errObj?.details;
    err.status = res.status;
    throw err;
  }
  return data as T;
}
