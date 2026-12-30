import type { Metadata } from 'next';
import Link from 'next/link';
import PublicPageShell from '@/components/PublicPageShell';
import { AI_MODEL_RATE_CARD, DEFAULT_MIN_BILLABLE_MS } from '@/lib/compute-billing';

export const metadata: Metadata = {
  title: 'कीमतें (Compute-Hour) — NASVEN Pururupa',
  description: 'टोकन-आधारित नहीं, समय-आधारित (3 सेकंड न्यूनतम + सटीक मिलीसेकंड) AI कीमतें। USD और INR दोनों मुद्राएँ।',
};

const UPSTREAM_LABELS = {
  cloud_run_cpu: 'Cloud Run CPU',
  cloud_run_gpu: 'Cloud Run GPU',
  external_api: 'External API',
} as const;

export default function PricingPage() {
  return (
    <PublicPageShell
      activePath="/pricing"
      title="टाइम-आधारित (Compute-Hour) AI कीमतें"
      subtitle="जटिल टोकन गिनती नहीं — केवल उतने सक्रिय समय का शुल्क जितनी देर मॉडल ने काम किया। न्यूनतम 3 सेकंड (3,000 ms) और उसके बाद हर सटीक मिलीसेकंड (ms) की गणना।"
    >
      <div className="mb-6 rounded-2xl border border-sky-200 bg-sky-50 p-5 text-sm text-sky-950">
        <p className="font-semibold">वर्तमान स्थिति: Shadow Metering नींव तैयार (₹0 / $0 शुल्क)</p>
        <p className="mt-1 leading-relaxed">
          अभी किसी भी यूज़र से कोई शुल्क नहीं लिया जा रहा है। सभी सशुल्क व GPU मॉडल डायरेक्टर के लिखित अनुमोदन तक
          निष्क्रिय (<code>enabled: false</code>) हैं। नीचे दी गई सशुल्क दरें केवल ड्राफ़्ट अनुमान हैं और लाइव होने पर
          प्रत्येक जॉब में <strong>USD आधार दर + लाइव USD→INR एक्सचेंज रेट स्नैपशॉट</strong> लॉक होगा।
        </p>
      </div>

      <section className="mb-8 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-700">
            <tr>
              <th className="px-4 py-3 font-semibold">मॉडल</th>
              <th className="px-4 py-3 font-semibold">प्रकार</th>
              <th className="px-4 py-3 font-semibold">दर (USD/घंटा)</th>
              <th className="px-4 py-3 font-semibold">संदर्भ दर (INR/घंटा)*</th>
              <th className="px-4 py-3 font-semibold">न्यूनतम / अधिकतम</th>
              <th className="px-4 py-3 font-semibold">स्थिति</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {AI_MODEL_RATE_CARD.map((model) => (
              <tr key={model.modelId}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{model.displayNameHi}</div>
                  <div className="font-mono text-xs text-slate-500">{model.modelId}</div>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {UPSTREAM_LABELS[model.upstreamType]}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {model.hourlyRateUsd === 0 ? '$0' : `$${model.hourlyRateUsd.toFixed(2)}`}
                </td>
                <td className="px-4 py-3 font-medium text-slate-900">
                  {model.referenceHourlyRateInr === 0
                    ? '₹0'
                    : `₹${model.referenceHourlyRateInr}`}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  {(model.minBillableMs / 1000).toFixed(0)}s ({model.minBillableMs} ms) /{' '}
                  {Math.round(model.maxJobMs / 60_000)} मिनट
                </td>
                <td className="px-4 py-3">
                  {model.enabled ? (
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      सक्रिय (shadow)
                    </span>
                  ) : (
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      {model.requiresConsent ? 'सहमति + अनुमोदन' : 'अनुमोदन आवश्यक'}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="mb-8 text-xs text-slate-500">
        * लाइव बिलिंग शुरू होने पर INR राशि प्रत्येक जॉब के शुरू होते समय के लाइव USD→INR एक्सचेंज रेट स्नैपशॉट से तय होगी।
        डिफ़ॉल्ट न्यूनतम अवधि: {DEFAULT_MIN_BILLABLE_MS / 1000} सेकंड ({DEFAULT_MIN_BILLABLE_MS} ms)।
      </p>

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">कतार का ₹0 शुल्क</h2>
          <p className="mt-2 text-sm text-slate-600">
            जॉब कतार (queue) में इंतज़ार या ब्राउज़र खुले रहने का कोई पैसा नहीं कटता।
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">विफल जॉब पर 100% रिफ़ंड</h2>
          <p className="mt-2 text-sm text-slate-600">
            सर्वर त्रुटि (5xx), विफल या रद्द जॉब पर बिल योग्य समय शून्य (0 ms) रहता है।
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">पारदर्शी गणना</h2>
          <p className="mt-2 text-sm text-slate-600">
            कोई गुप्त टोकन गणित नहीं — हर सत्र में समय (`ms`), लॉक दर और FX स्नैपशॉट दिखता है।
          </p>
        </div>
      </section>

      <div className="mt-8 text-sm">
        <Link href="/terms" className="font-medium text-[#1e3a5f] hover:underline">
          बिलिंग व उपयोग नियम पढ़ें →
        </Link>
      </div>
    </PublicPageShell>
  );
}
