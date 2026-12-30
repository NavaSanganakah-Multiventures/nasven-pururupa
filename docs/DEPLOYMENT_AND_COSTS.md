# डिप्लॉयमेंट, कोटा और लागत नियंत्रण (Deployment & Costs)

> **अद्यतन प्रोजेक्ट मैप व लाइव कॉन्फ़िगरेशन (`b9f83bb`):** कृपया [`docs/PROJECT_MAP_AND_DECISIONS.md`](./PROJECT_MAP_AND_DECISIONS.md) और **टाइम-आधारित (Compute-Hour) AI बिलिंग** के लिए [`docs/COMPUTE_TIME_BILLING.md`](./COMPUTE_TIME_BILLING.md) देखें।

## 1. Firebase प्रोजेक्ट और होस्टिंग वास्तुकला
- **आधिकारिक मौजूदा Firebase प्रोजेक्ट (केवल दस्तावेज़ संदर्भ):** `nasven-pururupa` (कोई नया Firebase प्रोजेक्ट न बनाएँ; पोर्टेबल सोर्स कोड में कोई प्रोजेक्ट ID हार्ड-कोड न करें)।
- **Next.js SSR एवं API रूट्स:** **Firebase App Hosting** (`apphosting.yaml`) का उपयोग करें — classic static Firebase Hosting में Next.js सर्वर API रूट्स (`/api/ai/*`) नहीं चलते, इसलिए `firebase.json` से स्टैटिक `hosting` ब्लॉक हटा दिया गया है।
- **स्व-होस्टेड उपयोगकर्ता:** अपने किसी भी स्वतंत्र Firebase प्रोजेक्ट को `.firebaserc` और पूर्ण `NEXT_PUBLIC_FIREBASE_*` (all-or-none) पर्यावरण चरों के माध्यम से चुन सकते हैं।

## 2. महत्वपूर्ण बिलिंग चेतावनी व टाइम-आधारित AI मॉडल
- **Firebase App Hosting**, **Cloud Functions v2**, और बड़े पैमाने पर **Cloud Storage** के लिए **Blaze (pay-as-you-go)** बिलिंग योजना आवश्यक है।
- **टाइम-आधारित (Compute-Hour) मॉडल:** यूज़र बिलिंग टोकन के बजाय प्रति-मॉडल सक्रिय निष्पादन समय (**न्यूनतम 3 सेकंड (`3,000 ms`) + उसके बाद सटीक मिलीसेकंड (`ms`)**) और दोनों मुद्राओं (`USD` आधार + लाइव `USD→INR` FX स्नैपशॉट) में होगी। अभी केवल **Shadow Metering (`₹0 / $0` चार्ज)** की नींव लागू है।
- **बजट अलर्ट ≠ हार्ड स्पेंडिंग कैप:** Google Cloud Budget Alert केवल सूचना (email/PubSub alert) भेजता है; यह स्वतः खर्च को **नहीं** रोकता। वास्तविक लागत सुरक्षा के लिए `maxInstances`, `concurrency`, `minInstances: 0`, फ़ाइल आकार सीमा (50 MB), जॉब रेट लिमिट और अनुमोदन-गेट अनिवार्य हैं।
- **डायरेक्टर के स्पष्ट लिखित अनुमोदन के बिना** Blaze बिलिंग, सशुल्क AI प्रोवाइडर, लाइव डिप्लॉयमेंट, कस्टम डोमेन (`pururupa.nasven.com` DNS) या स्वचालित प्रोडक्शन रोलआउट चालू न करें।

## 3. आधिकारिक कोटा सत्यापन लिंक
- Firebase Pricing: `https://firebase.google.com/pricing`
- Firebase App Hosting Docs: `https://firebase.google.com/docs/app-hosting`
- Gemini API Pricing: `https://ai.google.dev/gemini-api/docs/pricing`

## 4. कॉन्फ़िगरेशन-आधारित BYOK और सीक्रेट प्रबंधन
- कोई भी API कुंजी फ़्रंटएंड UI, ब्राउज़र स्टोरेज, लॉग या Git में नहीं रखी जाती।
- अधिकृत AI प्रोवाइडर कुंजियाँ (जैसे `GEMINI_API_KEY`) केवल सर्वर-साइड Secret Manager / `.env.local` से `apphosting.yaml` संदर्भों द्वारा लोड होंगी।

## 5. PolyForm Noncommercial 1.0.0 व तृतीय-पक्ष अधिकार चेकलिस्ट
- **लाइसेंस प्रकार:** PolyForm Noncommercial 1.0.0 **source-available** लाइसेंस है (**OSI open-source नहीं**)। व्यावसायिक उपयोग केवल NavaSanganakah Multiventures से अलग लिखित लाइसेंस द्वारा।
- [ ] सार्वजनिक रिलीज़ से पहले `LICENSE` फ़ाइल का `https://polyformproject.org/licenses/noncommercial/1.0.0/` से अक्षरशः (byte-for-byte) कानूनी सत्यापन करें।
- [ ] `package.json` व लॉकफ़ाइल (`bun.lock`) की सभी तृतीय-पक्ष डिपेंडेंसी के लाइसेंस की समीक्षा करें।
- [ ] `public/assets/` में शामिल स्टार्टर सैंपल मीडिया के कॉपीराइट और AI-जनित प्रकटीकरण की पुष्टि करें।
- [ ] `NOTICE` में NASVEN / Pururupa ट्रेडमार्क अलगाव बरकरार रखें।

## 6. स्थानीय एम्युलेटर एवं नियम सत्यापन चरण
1. `.firebaserc.example` को `.firebaserc` कॉपी कर अपना `projectId` भरें।
2. स्थानीय एम्युलेटर चलाएँ:
   ```bash
   firebase emulators:start
   ```
3. सत्यापन के बाद अनुमोदन मिलने पर ही नियम लागू करें:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
