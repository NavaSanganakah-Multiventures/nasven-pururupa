# Phase 1 स्वीकृति मानदंड और स्थिति (Acceptance Criteria)

## 1. Phase 1 के स्वीकृति मानदंड
- [x] `RULES/PROJECT_RULES.md`, `LICENSE` (PolyForm Noncommercial 1.0.0 संदर्भ — source-available, OSI open-source नहीं), `NOTICE` (ब्रांड नोटिस) और संपूर्ण `docs/` दस्तावेज़।
- [x] हार्ड-कोडेड सीक्रेट/प्रोजेक्ट ID के बिना सेल्फ-होस्टेड Firebase कॉन्फ़िगरेशन (`apphosting.yaml`, `firebase.json`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `firebase-blueprint.json`, `.env.example`, `functions/` टेम्पलेट)।
- [x] हिंदी / English भाषा टॉगल (`lib/i18n.ts`), Light / Dark थीम (`@custom-variant dark`), रिस्पॉन्सिव मोबाइल व डेस्कटॉप PWA इंटरफ़ेस (`manifest.ts`, PNG आइकन 192/512/maskable/apple-touch-icon, इन-ऐप इंस्टॉल बटन और ऑफ़लाइन संकेतक)।
- [x] वास्तविक ब्राउज़र-आधारित मीडिया वर्कफ़्लो: अपलोड (MIME/आकार जाँच) + IndexedDB बाइनरी पर्सिस्टेंस + सुरक्षित object URL cleanup, लाइब्रेरी, लाइव Canvas प्रीव्यू, क्रॉप/रीसाइज़/फ़िल्टर, Undo/Redo (`Ctrl/Cmd+Z`), डिबाउंस्ड ऑटोसेव, टाइमलाइन ट्रिम, Web Audio API वॉल्यूम व बेसिक क्लीनअप, सबटाइटल एडिटर (SRT/VTT आयात व निर्यात) और PNG/SRT/VTT/JSON डाउनलोड निर्यात।
- [x] डैशबोर्ड पर लाइव खोज, 4 टेम्पलेट, स्पष्ट डेमो लेबल (`isDemo`), और खाली प्रोजेक्ट सूची को स्वतः डेमो से न बदलने की सुरक्षा।
- [x] एसिंक जॉब कतार स्टेट मशीन (`queued` / `running` / `completed` / `failed` / `cancelled`, रीट्राई सीमा, रद्द करना, idempotency कुंजी) और 10 यूनिट टेस्ट (`npm test`)।
- [x] वास्तविक सर्वर-साइड AI रूट (`/api/ai/assist`, `/api/ai/tts`, `/api/ai/transcribe`) सीक्रेट रिडैक्शन व टाइप्ड त्रुटि कोड सहित तथा Paid-tier सुविधाओं (`/api/ai/image`, `/api/ai/video`) का ईमानदार "अनुमोदन आवश्यक (Phase 2)" अलगाव।
- [x] साइनअप/खाता प्राथमिकता में डिफ़ॉल्ट रूप से अनचेक मार्केटिंग सहमति, समय-मुद्रांक, संस्करण, सहमति वापसी, डेटा एक्सपोर्ट और डिलीट (IndexedDB सहित)।
- [x] कोई भी डायरेक्टर-अस्वीकृत बिलिंग परिवर्तन, `main` पुश या प्रोडक्शन डिप्लॉयमेंट नहीं किया गया।

## 2. वर्तमान सीमाएँ व लंबित चरण (Honest Limitations)
1. **टेक्स्ट-टू-इमेज व मूल वीडियो निर्माण (Phase 2):** `gemini-3.1-flash-lite-image` और `gemini-omni-1.2-flash` सशुल्क API कुंजी के अंतर्गत आते हैं, इसलिए डायरेक्टर अनुमोदन के बिना HTTP 503 (`APPROVAL_REQUIRED`) पर निष्क्रिय हैं।
2. **सर्वर-साइड मल्टी-ट्रैक MP4 रेंडरिंग (Phase 3):** ब्राउज़र में PNG छवि, SRT/VTT सबटाइटल, प्रोजेक्ट JSON और WAV वॉइसओवर डाउनलोड काम करते हैं। पूर्ण मल्टी-ट्रैक H.264 MP4 रेंडरिंग वर्कर व लागत स्वीकृति के बाद Phase 3 में जुड़ेगी।
3. **Firebase क्लाउड एडाप्टर व एम्युलेटर रन (Phase 2):** `LocalBrowserAdapter` सक्रिय है; लाइव `FirebaseCloudAdapter`, Firebase Auth/Storage नियम परीक्षण (`firebase emulators:start`) और App Hosting डिप्लॉयमेंट Blaze अनुमोदन के बाद सत्यापित होंगे।
4. **कानूनी लाइसेंस सत्यापन:** सार्वजनिक रिपॉज़िटरी पब्लिश करने से पहले `LICENSE` फ़ाइल को आधिकारिक `polyformproject.org` पाठ से अक्षरशः कानूनी टीम से सत्यापित कराएँ।
5. **NASVEN Account OIDC (Phase 2):** `lib/adapters/oidc-adapter.ts` सत्यापन सीमा तैयार है; लाइव OIDC एकीकरण डायरेक्टर द्वारा क्रेडेंशियल उपलब्ध कराने के बाद जुड़ेगा।
