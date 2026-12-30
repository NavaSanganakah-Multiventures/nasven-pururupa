import type { Metadata } from 'next';
import Link from 'next/link';
import PublicPageShell from '@/components/PublicPageShell';

export const metadata: Metadata = {
  title: 'गोपनीयता नीति (Privacy) — NASVEN Pururupa',
  description: 'NASVEN Pururupa डेटा न्यूनतमकरण, OIDC सत्र कुकी, सहमति रिकॉर्ड और डेटा हटाने के अधिकार।',
};

const SECTIONS = [
  {
    title: '1. हम कौन-सा डेटा एकत्र करते हैं',
    body: 'केवल वही जानकारी जो सेवा चलाने के लिए आवश्यक है: NASVEN Account OIDC से प्राप्त मूल पहचान (subject ID, प्रदर्शन नाम, ईमेल सत्यापन स्थिति), आपके प्रोजेक्ट्स व जॉब्स का मेटाडेटा, और सहमति लॉग। कोई डेमो/नकली प्रोफ़ाइल डेटा नहीं बनाया जाता।',
  },
  {
    title: '2. कुकी व सत्र सुरक्षा',
    body: 'लॉगिन बनाए रखने के लिए केवल सुरक्षित HttpOnly सत्र कुकी का उपयोग किया जाता है। मोबाइल ऐप में टोकन सुरक्षित डिवाइस स्टोरेज (EncryptedSharedPreferences / iOS Keychain) के लिए डिज़ाइन किए गए हैं।',
  },
  {
    title: '3. मीडिया फ़ाइलें व डेटा अलगाव',
    body: 'हर यूज़र का डेटा Firestore और Cloud Storage में अलग owner-scoped पथ पर रहता है। बाइनरी फ़ाइलें Firestore में नहीं रखी जातीं। निजी मीडिया या उपयोगकर्ता सामग्री को सहमति के बिना सार्वजनिक नहीं किया जाता।',
  },
  {
    title: '4. त्रुटि लॉग व सीक्रेट सुरक्षा',
    body: 'सर्वर लॉग में कोई API कुंजी, टोकन या संवेदनशील पासवर्ड नहीं लिखा जाता; सभी त्रुटियाँ redactSecrets फ़िल्टर से होकर ही गुजरती हैं।',
  },
  {
    title: '5. सहमति, निर्यात व डेटा हटाने का अधिकार',
    body: 'वॉइस क्लोनिंग और मार्केटिंग सहमति डिफ़ॉल्ट रूप से अनचेक रहती हैं और कभी भी वापस ली जा सकती हैं। आप ऐप के अंदर से अपना प्रोजेक्ट/डेटा हटा सकते हैं और खाता डेटा निर्यात (JSON) कर सकते हैं।',
  },
  {
    title: '6. तृतीय-पक्ष सेवाएँ',
    body: 'सेवा संचालन के लिए Google Cloud / Firebase (App Hosting, Firestore, Cloud Storage, Cloud Run) और प्रमाणीकरण के लिए NASVEN Account (nasven-system) का उपयोग किया जाता है।',
  },
];

export default function PrivacyPage() {
  return (
    <PublicPageShell
      activePath="/privacy"
      title="गोपनीयता नीति (Privacy Policy)"
      subtitle="अंतिम अद्यतन: 30 दिसंबर 2026 · आपकी जानकारी न्यूनतम रखी जाती है, सुरक्षित रूप से संग्रहीत होती है और आपके नियंत्रण में रहती है।"
    >
      <div className="space-y-4">
        {SECTIONS.map((section) => (
          <article
            key={section.title}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-5 sm:p-6"
          >
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">{section.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {section.body}
            </p>
          </article>
        ))}
      </div>

      <p className="mt-8 text-xs text-slate-500 dark:text-slate-400">
        संबंधित दस्तावेज़:{' '}
        <Link
          href="/terms"
          className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
        >
          नियम व शर्तें
        </Link>{' '}
        ·{' '}
        <Link
          href="/pricing"
          className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
        >
          कीमतें
        </Link>{' '}
        ·{' '}
        <Link
          href="/docs"
          className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
        >
          डॉक्यूमेंटेशन
        </Link>
      </p>
    </PublicPageShell>
  );
}
