import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-950 dark:bg-[#0A0A0A] dark:text-neutral-50">
      <header className="border-b border-neutral-200 dark:border-neutral-800">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-neutral-950 font-mono text-[11px] font-semibold text-white dark:bg-white dark:text-neutral-950">
              CP
            </div>
            <span className="text-sm font-semibold tracking-tight">Club Pro</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/login"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-neutral-950 px-3.5 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              Sign in <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16 sm:py-24 space-y-16">
        <section className="max-w-2xl space-y-5">
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-neutral-950 sm:text-5xl dark:text-white">
            Private club operations, unified.
          </h1>
          <p className="text-sm leading-relaxed text-neutral-600 sm:text-base dark:text-neutral-400">
            Memberships, billing, access control, and hospitality in one workspace.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/login"
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-neutral-950 px-5 text-xs font-medium text-white transition hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              Sign in <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/login?role=member"
              className="inline-flex h-10 items-center rounded-lg border border-neutral-200 bg-white px-5 text-xs font-medium text-neutral-800 transition hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800"
            >
              Member portal
            </Link>
          </div>
        </section>

        {/* Minimal Workspace Preview */}
        <section className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-6 dark:border-neutral-800 dark:bg-[#141414]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-4 dark:border-neutral-800">
            <div>
              <p className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                IGC-00101 · Ikeja Golf Club
              </p>
              <p className="mt-0.5 text-base font-semibold tracking-tight text-neutral-950 dark:text-white">
                Chief Adewale Balogun
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-neutral-900 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100">
              <span className="h-1.5 w-1.5 rounded-full bg-neutral-950 dark:bg-white" />
              Active
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#0A0A0A]">
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Subscription</p>
              <p className="mt-1 text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                245 days left
              </p>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#0A0A0A]">
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Access</p>
              <p className="mt-1 text-sm font-semibold text-neutral-950 dark:text-white">Synced</p>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#0A0A0A]">
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Open tab</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                ₦8,500.00
              </p>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#0A0A0A]">
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Deferred</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-neutral-950 dark:text-white">
                ₦25,500.00
              </p>
            </div>
          </div>
        </section>

        {/* Minimal 4-Column Capability Strip */}
        <section className="grid gap-8 border-t border-neutral-200 pt-10 sm:grid-cols-2 lg:grid-cols-4 dark:border-neutral-800">
          {[
            { title: 'Members', desc: 'Directory, categories, and bulk import.' },
            { title: 'Billing', desc: 'Subscriptions, verification, and receipts.' },
            { title: 'Access', desc: 'Gate eligibility and hardware sync.' },
            { title: 'Hospitality', desc: 'Waiter orders, barman dockets, and EOD.' },
          ].map((item) => (
            <div key={item.title}>
              <h2 className="text-sm font-semibold text-neutral-950 dark:text-white">
                {item.title}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {item.desc}
              </p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t border-neutral-200 px-6 py-5 text-center text-xs text-neutral-500 dark:border-neutral-800">
        Club Pro · Movo Labs &amp; Afrizz International
      </footer>
    </div>
  );
}
