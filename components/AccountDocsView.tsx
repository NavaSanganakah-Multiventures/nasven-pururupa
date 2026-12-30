'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  FileText,
  Languages,
  Lock,
  LogIn,
  LogOut,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  CONSENT_VERSION,
  MARKETING_CONSENT_TEXT,
} from '@/lib/consent';
import type { Locale, ThemeMode, UserPreferences } from '@/lib/types';
import type { NasvenAuthUser } from './NasvenAuthProvider';

interface AccountDocsViewProps {
  preferences: UserPreferences;
  nasvenUser: NasvenAuthUser | null;
  nasvenAuthReady: boolean;
  nasvenConfigured: boolean;
  nasvenConfigError: string | null;
  nasvenIssuerHost: string | null;
  nasvenRedirectUri: string | null;
  nasvenAuthError: string | null;
  nasvenSigningIn: boolean;
  onSignInNasven: () => void;
  onSignOutNasven: () => void;
  onUpdateDisplayName: (name: string) => void;
  onToggleLocale: (locale: Locale) => void;
  onToggleTheme: (theme: ThemeMode) => void;
  onToggleMarketingConsent: (granted: boolean, source: string) => void;
  onExportAccountData: () => void;
  onResetWorkspace: () => void;
  dbStatus: {
    configured: boolean;
    mode: 'service_account' | 'adc' | 'unconfigured';
    databaseId: string | null;
    reason: string | null;
    syncReady: boolean;
  } | null;
  dbSyncing: boolean;
  dbError: string | null;
  lastDbSyncAt: string | null;
  onPushToCloud: () => void;
  onPullFromCloud: () => void;
}

export function AccountDocsView({
  preferences,
  nasvenUser,
  nasvenAuthReady,
  nasvenConfigured,
  nasvenConfigError,
  nasvenIssuerHost,
  nasvenRedirectUri,
  nasvenAuthError,
  nasvenSigningIn,
  onSignInNasven,
  onSignOutNasven,
  onUpdateDisplayName,
  onToggleLocale,
  onToggleTheme,
  onToggleMarketingConsent,
  onExportAccountData,
  onResetWorkspace,
  dbStatus,
  dbSyncing,
  dbError,
  lastDbSyncAt,
  onPushToCloud,
  onPullFromCloud,
}: AccountDocsViewProps) {
  const [subTab, setSubTab] = useState<'account' | 'docs'>('account');
  const [nameInput, setNameInput] = useState(preferences.displayName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [copiedCb, setCopiedCb] = useState(false);

  const clientCallbackUrl =
    nasvenRedirectUri ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '');

  const handleCopyCallback = async () => {
    if (!clientCallbackUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(clientCallbackUrl);
      setCopiedCb(true);
      window.setTimeout(() => setCopiedCb(false), 2000);
    } catch {
      // Ignore clipboard denials silently
    }
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed) onUpdateDisplayName(trimmed);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-6 space-y-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-slate-50">
            खाता, गोपनीयता, नियम व लाइसेंस
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            NASVEN Pururupa के प्रमाणीकरण मोड, सहमति इतिहास, डेटा नियंत्रण और लाइसेंस नियम।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('account')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'account'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            खाता और गोपनीयता
          </button>
          <button
            type="button"
            onClick={() => setSubTab('docs')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'docs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            नियम, आर्किटेक्चर व लाइसेंस
          </button>
        </div>
      </div>

      {subTab === 'account' ? (
        <div className="space-y-8">
          {/* NASVEN Account OIDC SSO (Exclusive Auth Provider) */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-4">
              <div className="flex items-start gap-3 flex-1 min-w-0">
                <ShieldCheck
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    nasvenUser
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#1e3a5f] dark:text-sky-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    NASVEN Account साइन-इन (OIDC + PKCE S256)
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {nasvenUser
                      ? `NASVEN Account से प्रमाणित (${nasvenUser.name}${nasvenUser.email ? ` · ${nasvenUser.email}` : ''})। प्रमाणीकरण केवल nasven-system के OIDC SSO API से होता है — उसके PostgreSQL डेटाबेस को सीधे कभी एक्सेस नहीं किया जाता।`
                      : 'इस ऐप का उपयोग करने के लिए NASVEN Account (nasven-system OIDC SSO + PKCE S256) से साइन इन करना अनिवार्य है।'}
                  </p>
                </div>
              </div>
              <span className="pl-8 sm:pl-0 sm:pt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 shrink-0">
                {nasvenIssuerHost || 'account.nasven.com'}
              </span>
            </div>

            {nasvenAuthError && (
              <p
                role="alert"
                className="text-xs text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {nasvenAuthError}
              </p>
            )}

            {nasvenAuthReady && !nasvenConfigured && (
              <div className="rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2 text-xs text-amber-950 dark:text-amber-200">
                <p className="font-medium">
                  लाइव साइन-इन के लिए सर्वर कॉन्फ़िगरेशन आवश्यक है
                </p>
                <p className="leading-relaxed">
                  {nasvenConfigError ||
                    'कृपया सर्वर के सीक्रेट कॉन्फ़िगरेशन में NASVEN_OIDC_ISSUER और NASVEN_OIDC_CLIENT_ID सेट करें।'}
                </p>
                {clientCallbackUrl && (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <span className="text-amber-900/80 dark:text-amber-300">Callback URL:</span>
                    <code className="font-mono text-[11px] bg-white/80 dark:bg-slate-900 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded break-all">
                      {clientCallbackUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyCallback()}
                      className="inline-flex items-center gap-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-medium hover:bg-amber-100/60 dark:hover:bg-amber-900/40 whitespace-nowrap shrink-0"
                    >
                      {copiedCb ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          कॉपी हो गया
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          कॉपी करें
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {!nasvenAuthReady ? (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  NASVEN Account सत्र की जाँच हो रही है…
                </span>
              ) : nasvenUser ? (
                <>
                  <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                    सत्र सक्रिय · ID: <span className="font-mono">{nasvenUser.sub}</span>
                    {nasvenUser.emailVerified ? ' · ईमेल सत्यापित' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={onSignOutNasven}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    साइन आउट करें
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onSignInNasven}
                  disabled={nasvenSigningIn || !nasvenConfigured}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-xs font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  {nasvenSigningIn ? 'NASVEN Account खुल रहा है…' : 'NASVEN Account से साइन इन करें'}
                </button>
              )}
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Database
                    className={`h-4 w-4 shrink-0 mt-0.5 ${
                      dbError
                        ? 'text-red-700 dark:text-red-400'
                        : dbStatus?.syncReady
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Firestore क्लाउड डेटाबेस सिंक{' '}
                      <span className="font-normal text-slate-500 dark:text-slate-400">
                        ({dbStatus?.syncReady ? 'ऑटो-सिंक सक्रिय' : dbStatus?.configured ? 'सर्वर ब्रिज तैयार' : 'कॉन्फ़िगरेशन प्रतीक्षित'})
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {dbStatus?.syncReady
                        ? `लॉगिन के बाद सभी प्रोजेक्ट, कार्य कतार और सहमति रिकॉर्ड सीधे Firestore (${dbStatus.databaseId || 'default'}) से स्वतः लोड व सहेजे जाते हैं। कोई डेमो डेटा नहीं दिखाया जाता।${lastDbSyncAt ? ` अंतिम सिंक: ${new Date(lastDbSyncAt).toLocaleTimeString('hi-IN')}` : ''}`
                        : dbStatus?.reason ||
                          'Firestore सर्वर ब्रिज कॉन्फ़िगर न होने के कारण अभी स्थानीय कैश का उपयोग हो रहा है। कोई डेमो डेटा स्वतः नहीं जोड़ा जाता।'}
                    </p>
                    {dbError && (
                      <p role="alert" className="mt-1.5 text-xs text-red-700 dark:text-red-400">
                        {dbError}
                      </p>
                    )}
                  </div>
                </div>
                <span className="pl-6 sm:pl-0 font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                  database/firestore.structure.json
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:pl-6">
                <button
                  type="button"
                  onClick={onPushToCloud}
                  disabled={!dbStatus?.syncReady || dbSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-left text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-normal sm:whitespace-nowrap"
                >
                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${dbSyncing ? 'motion-safe:animate-spin' : ''}`} aria-hidden="true" />
                  {dbSyncing ? 'सिंक हो रहा है…' : 'पूरा कार्यक्षेत्र Firestore में सिंक करें'}
                </button>
                <button
                  type="button"
                  onClick={onPullFromCloud}
                  disabled={!dbStatus?.syncReady || dbSyncing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-normal sm:whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Firestore से ताज़ा लाएँ
                </button>
              </div>
            </div>
          </section>

          {/* Edition & Auth Mode */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <Lock className="h-5 w-5 text-[#1e3a5f] dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  प्रमाणीकरण एवं संस्करण मोड
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  वर्तमान सक्रिय मोड:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {dbStatus?.syncReady
                      ? 'NASVEN Account OIDC + लाइव Firestore डेटाबेस'
                      : 'NASVEN Account OIDC सत्यापित (स्थानीय कैश फ़ॉलबैक)'}
                  </strong>
                  । आधिकारिक होस्टेड संस्करण केवल NASVEN Account की OIDC / प्रमाणीकरण API का उपयोग करता है — उसके PostgreSQL डेटाबेस को सीधे कभी एक्सेस नहीं करता।
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveName} className="pt-2 flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-[220px]">
                <label
                  htmlFor="display-name-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  प्रदर्शन नाम
                </label>
                <input
                  id="display-name-input"
                  type="text"
                  maxLength={100}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#1e3a5f] dark:focus-visible:outline-sky-400"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#1e3a5f] dark:bg-sky-500 px-4 py-2 text-sm font-medium text-white dark:text-slate-950 hover:bg-[#162c49] dark:hover:bg-sky-400 transition-colors whitespace-nowrap shrink-0"
              >
                नाम सहेजें
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onToggleLocale(preferences.locale === 'hi' ? 'en' : 'hi')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Languages className="h-3.5 w-3.5" aria-hidden="true" />
                भाषा: {preferences.locale === 'hi' ? 'हिंदी → English' : 'English → हिंदी'}
              </button>
              <button
                type="button"
                onClick={() => onToggleTheme(preferences.theme === 'dark' ? 'light' : 'dark')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {preferences.theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                    थीम: लाइट मोड चालू करें
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                    थीम: डार्क मोड चालू करें
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Optional unchecked marketing email consent */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-[#1e3a5f] dark:text-sky-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  वैकल्पिक मार्केटिंग ईमेल सहमति
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  संस्करण: {CONSENT_VERSION} · बिना सहमति के भी ऐप की सभी सुविधाएँ सामान्य रूप से चलती हैं।
                </p>
              </div>
            </div>

            <label
              htmlFor="marketing-consent-checkbox"
              className="flex items-start gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 cursor-pointer"
            >
              <input
                id="marketing-consent-checkbox"
                type="checkbox"
                checked={preferences.marketingConsent}
                onChange={(e) =>
                  onToggleMarketingConsent(
                    e.target.checked,
                    e.target.checked ? 'account_opt_in' : 'account_withdraw'
                  )
                }
                className="mt-1 h-4 w-4 accent-[#1e3a5f] dark:accent-sky-500 shrink-0"
              />
              <span className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                {MARKETING_CONSENT_TEXT}
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400 pt-1">
              <span className="tabular-nums">
                वर्तमान स्थिति:{' '}
                <strong
                  className={
                    preferences.marketingConsent
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-800 dark:text-slate-200'
                  }
                >
                  {preferences.marketingConsent ? 'सहमति दी गई' : 'सहमति नहीं दी गई (अनचेक)'}
                </strong>
                {preferences.consentUpdatedAt
                  ? ` · अद्यतन: ${new Date(preferences.consentUpdatedAt).toLocaleString('hi-IN')}`
                  : ''}
              </span>

              {preferences.marketingConsent && (
                <button
                  type="button"
                  onClick={() => onToggleMarketingConsent(false, 'unsubscribe_button')}
                  className="font-medium text-red-700 dark:text-red-400 hover:underline whitespace-nowrap shrink-0"
                >
                  सहमति वापस लें (Unsubscribe)
                </button>
              )}
            </div>

            {preferences.consentHistory.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  सहमति ऑडिट इतिहास (अपरिवर्तनीय रिकॉर्ड)
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                  {preferences.consentHistory.slice(0, 6).map((evt) => (
                    <li key={evt.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {evt.granted ? 'सहमति प्रदान की' : 'सहमति वापस ली'} · {evt.consentVersion} · {evt.source}
                      </span>
                      <span className="font-mono text-slate-500 dark:text-slate-400">
                        {new Date(evt.createdAt).toLocaleString('hi-IN')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Data Export & Deletion */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              डेटा निर्यात और खाता रीसेट
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              अपनी सभी परियोजनाएँ, जॉब इतिहास और सहमति रिकॉर्ड JSON फ़ाइल के रूप में डाउनलोड करें या इस ब्राउज़र से स्थानीय डेटा व IndexedDB मीडिया स्थायी रूप से हटाएँ।
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onExportAccountData}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                मेरा डेटा निर्यात करें (JSON)
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-950 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  स्थानीय डेटा मिटाएँ
                </button>
              ) : (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetWorkspace();
                      setConfirmReset(false);
                    }}
                    className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 transition-colors"
                  >
                    हाँ, सब मिटाएँ
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    रद्द करें
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#1e3a5f] dark:text-sky-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                लाइसेंस और ब्रांड नोटिस (PolyForm Noncommercial 1.0.0)
              </h2>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              यह परियोजना <strong>PolyForm Noncommercial License 1.0.0</strong> (रिपॉज़िटरी में <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">LICENSE</code> फ़ाइल) के अंतर्गत <strong>source-available</strong> है — यह OSI-मान्यता प्राप्त open-source लाइसेंस नहीं है। व्यावसायिक (commercial) सॉफ्टवेयर उपयोग के लिए NavaSanganakah Multiventures से अलग लिखित लाइसेंस आवश्यक है।
            </p>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <strong>ब्रांड नोटिस:</strong> सोर्स कोड तक पहुँच से <strong>NASVEN</strong>, <strong>Pururupa</strong>, <strong>पुरुरूपा</strong> नाम, लोगो अथवा डोमेन (<code className="font-mono text-xs">pururupa.nasven.com</code>) के उपयोग का अधिकार स्वतः नहीं मिलता। प्रस्तावित रिपॉज़िटरी: <code className="font-mono text-xs">NavaSanganakah-Multiventures/nasven-pururupa</code>।
            </p>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              लागत, Blaze बिलिंग और अनुमोदन नियम (RULES/PROJECT_RULES.md)
            </h2>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-disc list-inside leading-relaxed">
              <li>Next.js App Router व API रूट के लिए क्लासिक स्टैटिक Hosting के बजाय <strong>Firebase App Hosting</strong> (<code className="font-mono text-xs">apphosting.yaml</code>) कॉन्फ़िगरेशन रखा गया है; इसे और Cloud Functions को डिप्लॉय करने के लिए <strong>Blaze बिलिंग</strong> आवश्यक होती है।</li>
              <li><strong>महत्वपूर्ण चेतावनी:</strong> क्लाउड बजट अलर्ट केवल सूचना (notification) भेजते हैं — वे अपने आप बिलिंग रोककर hard spending cap नहीं लगाते।</li>
              <li>डायरेक्टर के स्पष्ट अनुमोदन के बिना कोई भी सशुल्क AI सेवा, बिलिंग परिवर्तन, <code className="font-mono text-xs">main</code> पुश, प्रोडक्शन डिप्लॉय या DNS अपडेट नहीं किया जाएगा।</li>
              <li>आधिकारिक प्रस्तावित Firebase प्रोजेक्ट ID (<code className="font-mono text-xs">nasven-pururupa</code>) केवल दस्तावेज़ संदर्भ में है; पोर्टेबल सोर्स कोड में कोई प्रोजेक्ट ID या सीक्रेट हार्ड-कोड नहीं है।</li>
              <li>सभी API कुंजियाँ (BYOK सहित) केवल सर्वर-साइड पर्यावरण चरों / Secret Manager में रहती हैं — ब्राउज़र UI में कोई कुंजी इनपुट फ़ील्ड नहीं है।</li>
            </ul>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Phase 1 की ईमानदार सीमाएँ
            </h2>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-disc list-inside leading-relaxed">
              <li>टेक्स्ट-टू-इमेज (<code className="font-mono text-xs">gemini-3.1-flash-lite-image</code>) और मूल वीडियो निर्माण (<code className="font-mono text-xs">gemini-omni-1.2-flash</code>) सशुल्क API श्रेणी के कारण अभी बंद हैं।</li>
              <li>ब्राउज़र में PNG छवि, SRT/VTT सबटाइटल, JSON प्रोजेक्ट और WAV वॉइसओवर डाउनलोड काम करते हैं; अपलोड की गई फ़ाइलें IndexedDB में सहेजी जाती हैं। सर्वर-साइड मल्टी-ट्रैक MP4 रेंडरिंग Phase 3 में वर्कर व लागत स्वीकृति के बाद जुड़ेगी।</li>
              <li>सार्वजनिक रिलीज़ से पहले <code className="font-mono text-xs">LICENSE</code> फ़ाइल को आधिकारिक स्रोत से कानूनी रूप से अक्षरशः सत्यापित करना अनिवार्य है।</li>
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
