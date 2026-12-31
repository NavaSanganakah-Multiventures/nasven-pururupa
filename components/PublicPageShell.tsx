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
    <div className="min-h-screen flex flex-col text-slate-900 dark:text-slate-100 transition-colors">
      <header className="sticky top-0 z-20 border-b border-white/60 dark:border-slate-800/80 bg-white/75 dark:bg-[#0f1422]/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold tracking-tight"
          >
            <span className="brand-gradient inline-flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold text-white shadow-sm">
              पु
            </span>
            <span className="brand-gradient-text">NASVEN Pururupa</span>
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
                      ? 'brand-gradient rounded-lg px-3 py-1.5 font-semibold text-white shadow-sm'
                      : 'rounded-lg px-3 py-1.5 font-medium text-slate-600 dark:text-slate-300 transition-colors hover:bg-white/70 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/"
              className="ml-1 rounded-lg border border-indigo-500/25 dark:border-cyan-400/30 bg-indigo-500/10 dark:bg-cyan-500/10 px-3 py-1.5 font-semibold text-indigo-700 dark:text-cyan-300 transition-colors hover:bg-indigo-500/15 dark:hover:bg-cyan-500/20"
            >
              ऐप खोलें →
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <div className="brand-gradient mb-8 rounded-3xl p-6 text-white shadow-xl shadow-indigo-500/15 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-white/90 sm:text-base">
            {subtitle}
          </p>
        </div>
        {children}
      </main>

      <footer className="border-t border-white/60 dark:border-slate-800/80 bg-white/70 dark:bg-[#0f1422]/75 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-6 text-xs text-slate-600 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>
            © 2026 NavaSanganakah Multiventures · PolyForm Noncommercial 1.0.0 (source-available)
          </p>
          <div className="flex flex-wrap items-center gap-4">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="underline underline-offset-2 hover:text-indigo-600 dark:hover:text-cyan-300"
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
