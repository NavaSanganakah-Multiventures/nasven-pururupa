import type { Metadata } from 'next';
import Link from 'next/link';
import PublicPageShell from '@/components/PublicPageShell';

export const metadata: Metadata = {
  title: 'नियम व शर्तें (Terms) — NASVEN Pururupa',
  description: 'NASVEN Pururupa के उपयोग की शर्तें, PolyForm Noncommercial लाइसेंस सूचना, वॉइस सहमति नियम व बिलिंग नीति।',
};

const SECTIONS = [
  {
    title: '1. लाइसेंस व उपयोग का दायरा',
    body: 'NASVEN Pururupa का सोर्स कोड PolyForm Noncommercial 1.0.0 (source-available) के अंतर्गत उपलब्ध है; यह OSI open-source लाइसेंस नहीं है। व्यावसायिक उपयोग के लिए NavaSanganakah Multiventures से अलग लिखित लाइसेंस आवश्यक है।',
  },
  {
    title: '2. अनिवार्य खाता व सुरक्षा जिम्मेदारियाँ',
    body: 'सेवा की सभी AI, एक्सट्रैक्शन व क्लाउड सिंक सुविधाएँ केवल सत्यापित NASVEN Account लॉगिन के बाद ही चलती हैं। आप अपने खाते से किए गए सभी अनुरोधों की सुरक्षा और गोपनीयता के लिए जिम्मेदार हैं।',
  },
  {
    title: '3. वॉइस क्लोनिंग व प्रतिरूपण-रोकथाम (Anti-Impersonation)',
    body: 'किसी भी व्यक्ति की स्पष्ट लिखित सहमति के बिना उसकी आवाज़ की नकल (voice cloning), धोखाधड़ी, मानहानि या भ्रामक सामग्री बनाना सख़्त वर्जित है। AI-जनित ऑडियो व वीडियो आउटपुट में स्पष्ट प्रकटीकरण (AI disclosure) अनिवार्य है।',
  },
  {
    title: '4. सामग्री अधिकार (User Content Rights)',
    body: 'आपके द्वारा अपलोड किए गए वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ों पर आपका अधिकार बना रहता है। आप पुष्टि करते हैं कि आपके पास उन फ़ाइलों को प्रोसेस करने का वैध अधिकार या अनुमति है।',
  },
  {
    title: '5. टाइम-आधारित AI बिलिंग नियम',
    body: 'वर्तमान में ऐप Shadow Metering (₹0 / $0 चार्ज) अवस्था में है। भविष्य में सशुल्क मॉडल केवल स्पष्ट अनुमोदन के बाद चालू होंगे और उनकी बिलिंग न्यूनतम 3 सेकंड (3,000 ms) व उसके बाद सटीक मिलीसेकंड (ms) के आधार पर होगी। कतार में इंतज़ार, विफल या रद्द जॉब का शुल्क ₹0 रहेगा।',
  },
  {
    title: '6. सेवा उपलब्धता व सीमाएँ',
    body: 'यह सेवा "जैसी है (AS IS)" उपलब्ध कराई जाती है। अनुचित दुरुपयोग, दर-सीमा उल्लंघन या सुरक्षा जोखिम पाए जाने पर किसी भी खाते या अनुरोध को अस्थायी रूप से रोका जा सकता है।',
  },
];

export default function TermsPage() {
  return (
    <PublicPageShell
      activePath="/terms"
      title="नियम व शर्तें (Terms & Conditions)"
      subtitle="अंतिम अद्यतन: 30 दिसंबर 2026 · NavaSanganakah Multiventures द्वारा संचालित NASVEN Pururupa सेवा के उपयोग नियम।"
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
        नोट: सार्वजनिक वाणिज्यिक लॉन्च से पहले इन शर्तों की अंतिम कानूनी समीक्षा योग्य अधिवक्ता द्वारा कराई जाएगी। कृपया{' '}
        <Link
          href="/privacy"
          className="font-medium text-[#1e3a5f] dark:text-sky-400 underline underline-offset-2"
        >
          गोपनीयता नीति
        </Link>{' '}
        भी पढ़ें।
      </p>
    </PublicPageShell>
  );
}
