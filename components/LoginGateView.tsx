'use client';

import Link from 'next/link';
import {
  AlertCircle,
  FileAudio,
  Film,
  Languages,
  Loader2,
  Lock,
  LogIn,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { Locale, ThemeMode } from '@/lib/types';

interface LoginGateViewProps {
  locale: Locale;
  theme: ThemeMode;
  configured: boolean;
  configError: string | null;
  issuerHost: string | null;
  authError: string | null;
  signingIn: boolean;
  onSignIn: () => void;
  onToggleLocale: () => void;
  onToggleTheme: () => void;
}

export function LoginGateView({
  locale,
  theme,
  configured,
  configError,
  issuerHost,
  authError,
  signingIn,
  onSignIn,
  onToggleLocale,
  onToggleTheme,
}: LoginGateViewProps) {
  const isHi = locale === 'hi';

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] dark:bg-[#0f1218] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Minimal Top Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#131720]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={26} height={26} className="rounded-md shrink-0" />
            <span>{isHi ? 'नस्वेन पुरुरूपा' : 'NASVEN Pururupa'}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLocale}
              aria-label="Toggle language"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Languages className="h-3.5 w-3.5" aria-hidden="true" />
              {isHi ? 'English' : 'हिंदी'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light or dark theme"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {theme === 'dark'
                  ? isHi ? 'लाइट' : 'Light'
                  : isHi ? 'डार्क' : 'Dark'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Centered Gate */}
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-4xl grid gap-8 lg:grid-cols-12 items-center">
          {/* Brand & Capabilities Summary */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] px-3 py-1 text-xs font-medium text-[#1e3a5f] dark:text-sky-400">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {isHi ? 'सुरक्षित खाता-आधारित स्टूडियो' : 'Authenticated Studio Access'}
            </div>

            <div className="space-y-3">
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-tight">
                {isHi
                  ? 'सरल, आधुनिक AI मीडिया निर्माण स्टूडियो'
                  : 'Simple, modern AI media creation studio'}
              </h1>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                {isHi
                  ? '“रूपं रूपं प्रतिरूपो बभूव” — वीडियो/ऑडियो संपादन, AI वॉइसओवर, ट्रांसक्रिप्शन और क्लाउड सिंक का उपयोग करने के लिए अपने NASVEN Account से साइन इन करें।'
                  : 'Sign in with your NASVEN Account to access video/audio editing, AI voiceover, transcription, and secure cloud sync.'}
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-1.5">
                <Film className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isHi ? 'मीडिया स्टूडियो' : 'Media Studio'}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  {isHi
                    ? 'क्रॉप, फ़िल्टर, ट्रिम और सबटाइटल संपादन'
                    : 'Crop, filters, trim, and subtitles'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-1.5">
                <FileAudio className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isHi ? 'AI सहायता व आवाज़' : 'AI Assist & Voice'}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  {isHi
                    ? 'स्क्रिप्ट, वॉइसओवर (TTS) व ट्रांसक्रिप्शन'
                    : 'Scripts, voiceover (TTS), and transcripts'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-4 space-y-1.5">
                <ShieldCheck className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isHi ? 'गोपनीय व सुरक्षित' : 'Private & Protected'}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                  {isHi
                    ? 'बिना लॉगिन कोई AI या डेटा API नहीं चलता'
                    : 'No AI or data API runs without login'}
                </p>
              </div>
            </div>
          </div>

          {/* Login Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 sm:p-7 shadow-sm space-y-5">
              <div className="space-y-1.5">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1e3a5f]/10 dark:bg-sky-500/15 text-[#1e3a5f] dark:text-sky-400">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50 pt-1">
                  {isHi ? 'शुरू करने के लिए साइन इन करें' : 'Sign in to continue'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {isHi
                    ? 'यह ऐप केवल प्रमाणित NASVEN Account उपयोगकर्ताओं के लिए उपलब्ध है।'
                    : 'This workspace is available exclusively to authenticated NASVEN Account users.'}
                </p>
              </div>

              {!configured && configError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-900 dark:text-amber-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{configError}</span>
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                onClick={onSignIn}
                disabled={signingIn || !configured}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1e3a5f] dark:bg-sky-500 px-4 py-3 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {signingIn ? (
                  <>
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                    {isHi ? 'साइन इन प्रक्रिया जारी है…' : 'Signing in…'}
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    {isHi ? 'NASVEN Account से साइन इन करें' : 'Sign in with NASVEN Account'}
                  </>
                )}
              </button>

              <div className="border-t border-slate-100 dark:border-slate-800 pt-3.5 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
                <p>
                  {isHi ? 'प्रमाणीकरण सेवा:' : 'Identity provider:'}{' '}
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {issuerHost || (isHi ? 'सेट नहीं है' : 'Not configured')}
                  </span>
                </p>
                <p>
                  {isHi
                    ? 'OAuth 2.0 + PKCE (S256) द्वारा सुरक्षित। कोई पासवर्ड यहाँ संग्रहित नहीं होता।'
                    : 'Protected with OAuth 2.0 + PKCE (S256). No passwords are stored here.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720]">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 py-3 text-[11px] text-slate-500 dark:text-slate-400 sm:flex-row sm:px-6">
          <p>
            {isHi
              ? 'NASVEN Pururupa · बिना लॉगिन किसी भी सेवा या API तक पहुँच अवरुद्ध है।'
              : 'NASVEN Pururupa · All workspace and API features require sign-in.'}
          </p>
          <nav
            aria-label={isHi ? 'डॉक्स व कानूनी लिंक' : 'Docs and legal links'}
            className="flex flex-wrap items-center justify-center gap-3"
          >
            <Link href="/docs" className="hover:text-[#1e3a5f] dark:hover:text-sky-400 hover:underline">
              {isHi ? 'डॉक्स' : 'Docs'}
            </Link>
            <Link href="/pricing" className="hover:text-[#1e3a5f] dark:hover:text-sky-400 hover:underline">
              {isHi ? 'कीमतें' : 'Pricing'}
            </Link>
            <Link href="/terms" className="hover:text-[#1e3a5f] dark:hover:text-sky-400 hover:underline">
              {isHi ? 'शर्तें' : 'Terms'}
            </Link>
            <Link href="/privacy" className="hover:text-[#1e3a5f] dark:hover:text-sky-400 hover:underline">
              {isHi ? 'गोपनीयता' : 'Privacy'}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
