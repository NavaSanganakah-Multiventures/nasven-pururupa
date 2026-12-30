import Link from 'next/link';
import type { ReactNode } from 'react';

interface PublicPageShellProps {
  activePath: '/docs' | '/pricing' | '/terms' | '/privacy';
  title: string;
  subtitle: string;
  children: ReactNode;
}

const NAV_LINKS: Array<{ href: PublicPageShellProps['activePath']; label: string }> = [
  { href: '/docs', label: 'डॉक्स (Docs)' },
  { href: '/pricing', label: 'कीमतें (Pricing)' },
  { href: '/terms', label: 'शर्तें (Terms)' },
  { href: '/privacy', label: 'गोपनीयता (Privacy)' },
];

export default function PublicPageShell({
  activePath,
  title,
  subtitle,
  children,
}: PublicPageShellProps) {
  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] dark:bg-[#0f1218] text-slate-900 dark:text-slate-100 transition-colors">
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131720]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight text-[#1e3a5f] dark:text-sky-400"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1e3a5f] text-sm font-bold text-[#38bdf8]">
              पु
            </span>
            <span>NASVEN Pururupa</span>
          </Link>

          <nav
            aria-label="सार्वजनिक नेविगेशन"
            className="flex flex-wrap items-center gap-1 text-sm"
          >
            {NAV_LINKS.map((item) => {
              const active = item.href === activePath;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={
                    active
                      ? 'rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-3 py-1.5 font-medium text-white dark:text-slate-950'
                      : 'rounded-lg px-3 py-1.5 font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/"
              className="ml-1 rounded-lg border border-[#1e3a5f]/20 dark:border-sky-500/30 bg-[#1e3a5f]/5 dark:bg-sky-500/10 px-3 py-1.5 font-medium text-[#1e3a5f] dark:text-sky-400 transition-colors hover:bg-[#1e3a5f]/10 dark:hover:bg-sky-500/20"
            >
              ऐप खोलें →
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-8 rounded-2xl bg-gradient-to-br from-[#1e3a5f] to-[#0f2138] p-6 text-white sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base">
            {subtitle}
          </p>
        </div>
        {children}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720]">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-6 text-xs text-slate-600 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © 2026 NavaSanganakah Multiventures · PolyForm Noncommercial 1.0.0 (source-available)
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="hover:text-[#1e3a5f] dark:hover:text-sky-400 hover:underline"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
