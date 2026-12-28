# NASVEN Pururupa (नस्वेन पुरुरूपा)

> *"रूपं रूपं प्रतिरूपो बभूव"* — ऋग्वेद 6.47.18 (*पुरुरूपः*, अनेक रूप) से प्रेरित।

**NASVEN Pururupa** आम लोगों के लिए एक सरल, आधुनिक **AI मीडिया निर्माण एवं संपादन वेब / PWA एप्लिकेशन** है। यह **NASVEN System** से पूर्णतः स्वतंत्र उत्पाद है।

- **प्रस्तावित सार्वजनिक रिपॉज़िटरी:** `NavaSanganakah-Multiventures/nasven-pururupa`
- **प्रस्तावित डोमेन:** `pururupa.nasven.com`
- **वर्तमान स्थिति:** Phase 1 (ब्राउज़र-लोकल मीडिया संपादन + वास्तविक सर्वर-साइड Gemini वॉइसओवर/ट्रांसक्रिप्शन/सहायता + सेल्फ-होस्टेड Firebase ब्लूप्रिंट)

---

## लाइसेंस और ब्रांड नोटिस

- **सॉफ्टवेयर लाइसेंस:** यह प्रोजेक्ट **PolyForm Noncommercial 1.0.0** ([`LICENSE`](./LICENSE)) के अंतर्गत **source-available** है (यह OSI-मान्यता प्राप्त open-source लाइसेंस नहीं है)। व्यावसायिक उपयोग (commercial software use) के लिए कंपनी से अलग लिखित लाइसेंस आवश्यक है। सार्वजनिक रिलीज़ से पहले `LICENSE` फ़ाइल को आधिकारिक स्रोत (`https://polyformproject.org/licenses/noncommercial/1.0.0/`) से अक्षरशः (byte-for-byte) कानूनी समीक्षा द्वारा सत्यापित करें।
- **ब्रांड नोटिस (अलग नियम):** [`NOTICE`](./NOTICE) देखें। सोर्स कोड लाइसेंस से **NASVEN**, **Pururupa** या **पुरुरूपा** नाम/लोगो इस्तेमाल करने का अधिकार स्वतः नहीं मिलता।

---

## Phase 1 में क्या वास्तव में काम करता है?

| सुविधा | स्थिति | विवरण |
| --- | --- | --- |
| डैशबोर्ड व प्रोजेक्ट प्रबंधन | वास्तविक (Local Adapter) | प्रोजेक्ट बनाना, लाइव खोज, 4 टेम्पलेट, स्पष्ट डेमो लेबल, JSON निर्यात और खाली सूची की सुरक्षा |
| मीडिया अपलोड व IndexedDB पर्सिस्टेंस | वास्तविक (ब्राउज़र-लोकल) | इमेज, वीडियो और ऑडियो अपलोड (MIME/आकार सत्यापन सहित) IndexedDB में सहेजे जाते हैं ताकि रीलोड पर डेटा न खोए; object URLs का सुरक्षित lifecycle cleanup |
| प्रीव्यू, क्रॉप, रीसाइज़ व फ़िल्टर | वास्तविक (Canvas API) | लाइव रेंडर, ब्राइटनेस/कंट्रास्ट/सैचुरेशन, 16:9 / 9:16 / 1:1 / 4:3 अनुपात, Undo/Redo (`Ctrl/Cmd+Z`), PNG डाउनलोड |
| टाइमलाइन, ट्रिम व सबटाइटल | वास्तविक (ब्राउज़र-लोकल) | इन/आउट ट्रिम, क्लिप अवधि, सबटाइटल क्यू एडिटर, SRT और VTT आयात/निर्यात, डिबाउंस्ड ऑटोसेव |
| भाषा एवं थीम | वास्तविक (i18n + CSS) | हिंदी / English भाषा टॉगल और Light / Dark थीम स्विच (`prefers` व खाता प्राथमिकता में सहेजा जाता है) |
| ऑडियो वॉल्यूम व बेसिक क्लीनअप | वास्तविक (Web Audio API) | लाइव गेन, हाई-पास फ़िल्टर (बेस रंबल कट), वॉयस क्लेरिटी बूस्ट और म्यूट/प्रीव्यू |
| एसिंक जॉब कतार | वास्तविक (State Machine) | `queued`, `running`, `completed`, `failed`, `cancelled`, रीट्राई और idempotency कुंजी |
| AI संपादन सहायता | वास्तविक (`/api/ai/assist`) | सर्वर-साइड `@google/genai` (`gemini-helium`) — सीक्रेट रिडैक्शन और टाइप्ड एरर कोड सहित |
| AI वॉइसओवर (TTS) | वास्तविक (`/api/ai/tts`) | सर्वर-साइड `gemini-3.8-flash-lite-tts` (WAV ऑडियो आउटपुट, सीधे टाइमलाइन पर लोड) |
| AI कैप्शन / ट्रांसक्रिप्शन | वास्तविक (`/api/ai/transcribe`) | सर्वर-साइड `gemini-3.5-transcribe` (ऑडियो से सबटाइटल टेक्स्ट व SRT/VTT) |
| AI टेक्स्ट-टू-इमेज | अनुमोदन आवश्यक (Phase 2) | Paid-tier मॉडल (`gemini-3.1-flash-lite-image`) — डायरेक्टर अनुमोदन बिना HTTP 503 पर बंद |
| AI मूल वीडियो निर्माण | अनुमोदन आवश्यक (Phase 2) | Paid-tier मॉडल (`gemini-omni-1.2-flash`) — डायरेक्टर अनुमोदन बिना HTTP 503 पर बंद |
| सर्वर-साइड MP4 रेंडरिंग | लंबित (Phase 3) | वर्कर एवं लागत अनुमोदन के बाद ही जोड़ा जाएगा |
| क्लाउड सिंक / App Hosting / Functions | ब्लूप्रिंट तैयार | `apphosting.yaml`, `firebase.json`, नियम व `functions/` टेम्पलेट तैयार; Blaze बिलिंग अनुमोदन के बिना डिप्लॉय नहीं |

---

## स्थानीय विकास (Quick Start)

1. रिपॉज़िटरी डिपेंडेंसी स्थापित करें:
   ```bash
   npm install
   ```
2. पर्यावरण चर सेट करें (सीक्रेट्स Git में न जोड़ें):
   ```bash
   cp .env.example .env.local
   ```
   `.env.local` में केवल सर्वर-साइड `GEMINI_API_KEY` और अपने Firebase/OIDC वेरिएबल दर्ज करें। (BYOK भी केवल सर्वर-साइड सीक्रेट में रखा जाता है; UI में API कुंजी इनपुट नहीं है।)
3. डेव सर्वर चलाएँ:
   ```bash
   npm run dev
   ```
4. यूनिट टेस्ट, टाइप-चेक, लिंट और बिल्ड सत्यापन:
   ```bash
   npm test
   npm run typecheck
   npm run lint
   npm run build
   ```

---

## सेल्फ-होस्टेड Firebase सेटअप और एम्युलेटर

कोई भी उपयोगकर्ता अपने स्वतंत्र Firebase प्रोजेक्ट पर इसे कॉन्फ़िगर कर सकता है। **कोई भी प्रोजेक्ट ID या सीक्रेट पोर्टेबल सोर्स कोड में हार्ड-कोड नहीं किया गया है।** (आधिकारिक प्रस्तावित प्रोजेक्ट संदर्भ `nasven-pururupa` केवल दस्तावेज़ों में है।)

1. `.firebaserc.example` को `.firebaserc` में कॉपी करें और अपनी `YOUR_FIREBASE_PROJECT_ID` भरें।
2. स्थानीय एम्युलेटर सूट चलाएँ:
   ```bash
   firebase emulators:start
   ```
3. Next.js SSR और `/api/ai/*` रूट के लिए क्लासिक स्टैटिक Hosting के बजाय **Firebase App Hosting** (`apphosting.yaml`) उपयोग करें। ध्यान दें कि बजट अलर्ट केवल सूचना भेजते हैं, वे hard spending cap नहीं हैं। विस्तृत जानकारी के लिए [`docs/DEPLOYMENT_AND_COSTS.md`](./docs/DEPLOYMENT_AND_COSTS.md) देखें।

---

## दस्तावेज़ संरचना
- [`RULES/PROJECT_RULES.md`](./RULES/PROJECT_RULES.md) — अनिवार्य नियम
- [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) — सिस्टम वास्तुकला व एडाप्टर डिज़ाइन
- [`docs/API_AND_SCHEMA.md`](./docs/API_AND_SCHEMA.md) — API और डेटा स्कीमा
- [`docs/SECURITY_AND_PRIVACY.md`](./docs/SECURITY_AND_PRIVACY.md) — सुरक्षा, सहमति व गोपनीयता
- [`docs/DEPLOYMENT_AND_COSTS.md`](./docs/DEPLOYMENT_AND_COSTS.md) — डिप्लॉयमेंट, कोटा व Blaze लागत सुरक्षा
- [`docs/PHASE1_ACCEPTANCE.md`](./docs/PHASE1_ACCEPTANCE.md) — Phase 1 स्वीकृति मानदंड व सीमाएँ
