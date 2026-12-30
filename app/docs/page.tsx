import type { Metadata } from 'next';
import Link from 'next/link';
import PublicPageShell from '@/components/PublicPageShell';

export const metadata: Metadata = {
  title: 'डॉक्यूमेंटेशन — NASVEN Pururupa',
  description: 'NASVEN Pururupa की आर्किटेक्चर, API, सुरक्षा, मोबाइल ऐप और टाइम-आधारित AI बिलिंग डॉक्यूमेंटेशन।',
};

const ARCHITECTURE_CARDS = [
  {
    title: 'वेब ऐप व API गेटवे',
    badge: 'लाइव',
    body: 'Next.js 15 App Router — Firebase App Hosting (asia-southeast1) पर https://pururupa.nasven.com के रूप में लाइव। minInstances: 0, maxInstances: 2 और अनिवार्य NASVEN OIDC लॉगिन।',
  },
  {
    title: 'Python मीडिया वर्कर',
    badge: 'प्राइवेट (IAM)',
    body: 'Cloud Run (us-central1) पर कंटेनर वर्कर (--no-allow-unauthenticated, 1 vCPU, 1Gi, --min-instances 0)। FFmpeg, PDF, DOCX, इमेज और ऑडियो एक्सट्रैक्शन केवल App Hosting IAM टोकन से ही चलता है।',
  },
  {
    title: 'असली Firestore व Storage',
    badge: 'शून्य डेमो डेटा',
    body: 'Named Firestore डेटाबेस और Cloud Storage (deny-by-default नियम)। कोई नकली/डेमो प्रोजेक्ट ऑटो-सीड नहीं होता; सभी लिखने के काम revision CAS व Admin SDK लेनदेन से होते हैं।',
  },
  {
    title: 'Flutter Android / iOS ऐप',
    badge: 'APK CI तैयार',
    body: 'mobile/flutter/ में com.nasven.pururupa Android प्रोजेक्ट (minSdk 24, OAuth PKCE डीप-लिंक) और GitHub Actions वर्कफ़्लो (.github/workflows/flutter-android-apk.yml) तैयार है।',
  },
];

const API_GROUPS = [
  {
    path: '/api/auth/*',
    auth: 'पब्लिक / Session',
    desc: 'NASVEN Account (nasven-system) OAuth 2.0 + PKCE (S256) लॉगिन, स्थिति और सुरक्षित लॉगआउट।',
  },
  {
    path: '/api/db/status & /api/db/sync',
    auth: 'अनिवार्य लॉगिन + CSRF Origin',
    desc: 'owner-scoped Firestore सिंक (revision <= curRev CAS, paginated media डिलीट, और redacted unauth स्थिति)।',
  },
  {
    path: '/api/worker/extract',
    auth: 'अनिवार्य लॉगिन + CSRF Origin',
    desc: 'अधिकतम 30 MiB सीधा अपलोड (413 pre-check), SSRF ब्लॉकलिस्ट, और IAM-संरक्षित Cloud Run वर्कर प्रॉक्सी।',
  },
  {
    path: '/api/ai/*',
    auth: 'अनिवार्य लॉगिन + CSRF Origin',
    desc: 'assist, tts, transcribe (10 MiB / 413 pre-check), और अनुमोदन-गेट वाले image/video (503 APPROVAL_REQUIRED)।',
  },
  {
    path: '/api/billing/models & /api/billing/usage',
    auth: 'अनिवार्य लॉगिन',
    desc: 'टाइम-आधारित (Compute-Hour / exact ms, 3s न्यूनतम) रेट कार्ड और यूज़र के वास्तविक usage_sessions (recentTotals, hasMore)।',
  },
];

export default function DocsPage() {
  return (
    <PublicPageShell
      activePath="/docs"
      title="NASVEN Pururupa डॉक्यूमेंटेशन"
      subtitle="आर्किटेक्चर, सुरक्षित API रूट्स, प्राइवेट Python वर्कर, Flutter मोबाइल ऐप और टाइम-आधारित AI बिलिंग का संक्षिप्त और अद्यतन संदर्भ।"
    >
      <section className="mb-8">
        <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-slate-50">
          1. लाइव सिस्टम आर्किटेक्चर
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {ARCHITECTURE_CARDS.map((card) => (
            <article
              key={card.title}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 shadow-xs"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">{card.title}</h3>
                <span className="rounded-full bg-[#1e3a5f]/10 dark:bg-sky-500/15 px-2.5 py-0.5 text-xs font-medium text-[#1e3a5f] dark:text-sky-400">
                  {card.badge}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {card.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mb-8">
        <h2 className="mb-4 text-xl font-bold text-slate-900 dark:text-slate-50">
          2. प्रमुख सर्वर API रूट्स
        </h2>
        <div
          tabIndex={0}
          role="region"
          aria-label="प्रमुख सर्वर API रूट्स तालिका"
          className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1e3a5f] dark:focus-visible:ring-sky-400"
        >
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-200">
              <tr>
                <th className="px-4 py-3 font-semibold">एंडपॉइंट</th>
                <th className="px-4 py-3 font-semibold">सुरक्षा गेट</th>
                <th className="px-4 py-3 font-semibold">विवरण</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {API_GROUPS.map((row) => (
                <tr key={row.path}>
                  <td className="px-4 py-3 font-mono text-xs text-[#1e3a5f] dark:text-sky-400">
                    {row.path}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {row.auth}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">3. सुरक्षा सिद्धांत</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-400">
            <li>Zero static GCP keys — सभी डिप्लॉय Workload Identity Federation से होते हैं।</li>
            <li>सभी सीक्रेट्स सेंट्रल `nasven` Secret Manager में सिंगल-JSON के रूप में रहते हैं।</li>
            <li>हर सर्वर त्रुटि `redactSecrets` से साफ़ होकर ही लॉग या लौटाई जाती है।</li>
            <li>सशुल्क/GPU व वॉइस क्लोनिंग मॉडल बिना डायरेक्टर अनुमोदन व सहमति के अवरुद्ध हैं।</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">4. उपयोगी लिंक</h2>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <Link
              href="/pricing"
              className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
            >
              → टाइम-आधारित AI कीमतें (Compute-Hour / exact ms)
            </Link>
            <Link
              href="/terms"
              className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
            >
              → नियम व शर्तें (Terms & Conditions)
            </Link>
            <Link
              href="/privacy"
              className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
            >
              → गोपनीयता नीति (Privacy Policy)
            </Link>
          </div>
        </div>
      </section>
    </PublicPageShell>
  );
}
