# API वर्जनिंग, PR/AI रिव्यू, प्रदर्शन और लागत शासन नियम

यह दस्तावेज़ `RULES/PROJECT_RULES.md` और `RULES/SERVICE_AND_SECURITY_RULES.md` का विस्तार है। यह तय करता है कि **NASVEN Pururupa** में सर्वर, API, प्रदर्शन, लागत, नियम-परिवर्तन और दस्तावेज़ कैसे प्रबंधित होंगे।

---

## 1. सर्वर व मल्टी-प्रोजेक्ट उपयोग नीति (कौन-सा सर्वर किस काम के लिए)

| घटक | प्रोजेक्ट / सेवा | भूमिका और सीमा |
|---|---|---|
| **सीक्रेट्स व WIF हब** | `nasven` (`asia-southeast1`) | सिंगल-JSON Secret Manager (`pururupa-github-vars`, `PURURUPA_SECRETS_JSON`) और GitHub Workload Identity Federation। कोई स्टैटिक की नहीं। |
| **मुख्य वेब ऐप व API** | `nasven-pururupa` (Firebase App Hosting, `asia-southeast1`) | Next.js App Router (`https://pururupa.nasven.com`), `401` लॉगिन गेट, CSRF `Origin` सुरक्षा, सर्वर-साइड API रूट्स। |
| **सिंगल साइन-इन (SSO)** | `nasven-system` (`https://api.nasven.com`) | केवल OAuth 2.0 + PKCE (`S256`)। Pururupa इसके PostgreSQL को सीधे एक्सेस नहीं करता। |
| **CPU मीडिया वर्कर** | Cloud Run CPU (`us-central1`, निजी IAM) | एक्सट्रैक्शन व FFmpeg कार्य (`Request-based`, सैकड़ों समवर्ती यूज़र्स के लिए कम लागत)। |
| **GPU AI वर्कर (Phase 2)** | Cloud Run GPU (`us-central1`, केवल अनुमोदन के बाद) | `Instance-based` अनिवार्य (`--min-instances 0 --no-gpu-zonal-redundancy`), कोई फ्री टियर नहीं (`L4 ~$1.05/hr`, `RTX PRO 6000 96GB ~$3.19/hr`)। |
| **पेमेंट गेटवे** | **केवल Razorpay** (Secret Manager कुंजियाँ) | अन्य कोई गेटवे नहीं। असली कुंजियाँ न होने पर हमेशा `503 PAYMENT_NOT_CONFIGURED`। |

---

## 2. API वर्जनिंग व URL-फ्रेंडली नियम (Zero-Downtime)

1. **अनिवार्य वर्जन प्रीफ़िक्स:** सभी नए और ब्रेकिंग API बदलाव हमेशा `/api/v1/...`, `/api/v2/...`, `/api/v3/...` के तहत बनाए जाएँगे।
2. **URL-फ्रेंडली नाम:** पाथ केवल lowercase kebab-case हों (उदा. `/api/v1/billing/models`, `/api/v1/offers/active`, `/api/v1/wallet/summary`, `/api/v1/payments/razorpay/webhook`)। स्पेस, अंडरस्कोर या कैमलकेस न रखें।
3. **चलते सर्वर पर कोई ब्रेकिंग बदलाव नहीं:**
   - पहले से लाइव `/api/*` या `/api/v1/*` एंडपॉइंट के रिस्पॉन्स फ़ील्ड हटाएँ या प्रकार न बदलें।
   - ब्रेकिंग बदलाव के लिए हमेशा नया वर्जन (`/api/v2/...`) जोड़ें और पुराने को तब तक चालू रखें जब तक क्लाइंट माइग्रेट न हो जाएँ।
   - पुराने वर्जन को रिटायर करते समय पहले `Deprecation` और `Sunset` HTTP हेडर जोड़ें।
4. **रिस्पॉन्स वर्जन फ़ील्ड:** नए versioned API रिस्पॉन्स में `apiVersion: 'v1'` (या संबंधित वर्जन) शामिल हो।

---

## 3. PR, CI/CD, AI रिव्यू व नियम-बदलाव शासन (Governance)

- **`main` पर सीधा पुश पूरी तरह वर्जित है।**
- **`RULES/` फ़ोल्डर में किसी भी बदलाव के लिए भी PR खोलना अनिवार्य है।**
- किसी भी PR को मर्ज करने से पहले निम्न सभी शर्तें पूरी होना अनिवार्य है:
  1. स्थानीय व CI `typecheck`, `lint`, यूनिट टेस्ट और `next build` **PASS** हों।
  2. `CodeQL`, `Python Worker`, `Cloud Functions`, `Firestore Structure`, और `सीक्रेट पैटर्न, नियम व निर्भरता ऑडिट` **PASS** हों।
  3. AI रिव्यू (`kilo-code-bot`) का स्पष्ट निर्णय **`No Issues Found` / `No New Issues Found | Recommendation: Merge`** हो।
  4. `codeant-ai` या अन्य समीक्षक द्वारा चिह्नित वास्तविक सुरक्षा/एक्सेसिबिलिटी/लॉजिक बग्स मर्ज से पहले ठीक किए जाएँ।

---

## 4. सुरक्षा, गोपनीयता और सहमति नियम

- कोई भी API की, Razorpay secret, webhook secret या service-account JSON कभी भी Git, क्लाइंट कोड या लॉग में न जाए।
- हर संरक्षित API रूट पर `isAllowedRequestOrigin` (CSRF) और `requireAuthenticatedSessionAsync` (`401`) अनिवार्य हैं।
- वॉइसओवर (`/api/ai/tts`), ट्रांसक्रिप्शन (`/api/ai/transcribe`), और भविष्य की वॉइस क्लोनिंग के लिए डिफ़ॉल्ट अनचेक्ड अधिकार सहमति (`rightsConfirmed: true`) अनिवार्य है।
- वेबहूक सिग्नेचर हमेशा `crypto.timingSafeEqual` से HMAC-SHA256 सत्यापित करें।
- `firestore.rules` में कोई भी बदलाव केवल `firestore-rules-author` सबएजेंट के माध्यम से हो।

---

## 5. प्रदर्शन और लागत नियंत्रण नियम

- **UI प्रदर्शन:** भारी स्क्रॉलिंग सतहों पर `background-attachment: fixed` और अत्यधिक `backdrop-blur-xl` से बचें। मोबाइल कैनवास में `100dvh` का उपयोग करें। `prefers-reduced-motion` का सम्मान करें।
- **एक्सेसिबिलिटी:** टेक्स्ट व ब्रांड ग्रेडिएंट पर कम से कम WCAG `4.5:1` कंट्रास्ट रखें। इंटरैक्टिव बटनों पर `focus-visible:outline-2` अनिवार्य है।
- **कंप्यूट बिलिंग:** न्यूनतम बिल योग्य समय `3,000 ms` (3 सेकंड) और उसके बाद सटीक मिलीसेकंड (`ms`) गणना। जब तक डायरेक्टर अनुमोदन न दें, सभी कॉल `shadow` मोड (`₹0 / $0`) में रहें।
- **₹1 ऑफर व कूपन लॉक:** सीमित-समय वाला `₹1` स्टार्टर ऑफर (`15` बोनस मिनट = `900,000 ms`) और कूपन कोड **डिफ़ॉल्ट रूप से बंद (`enabled: false`)** रहते हैं। इन्हें केवल डायरेक्टर द्वारा मैन्युअल रूप से चालू किया जाएगा (`docs/MANUAL_OFFER_ACTIVATION.md`)।

---

## 6. दस्तावेज़ अद्यतन नियम (Docs Always Synced)

- हर PR के साथ [`docs/CHANGELOG_AGENT_LOG.md`](../docs/CHANGELOG_AGENT_LOG.md) में नई एंट्री जोड़ना और प्रभावित आर्किटेक्चर/API/कीमत दस्तावेज़ अपडेट करना अनिवार्य है।
- जो सुविधा अभी बंद, ड्राफ़्ट या Phase 2 में है, उसे कभी भी "Live" या "Active" न लिखें।
