# वास्तुकला दस्तावेज़ (Architecture) — NASVEN Pururupa

> **अद्यतन प्रोजेक्ट मैप व निर्णय (`nasven`, `nasven-pururupa`, `nasven-system`, लाइव Cloud Run व सेंट्रल सीक्रेट्स):** कृपया [`docs/PROJECT_MAP_AND_DECISIONS.md`](./PROJECT_MAP_AND_DECISIONS.md) देखें।

## 1. सिद्धांत
- **स्वतंत्र उत्पाद:** NASVEN Pururupa (`pururupa.nasven.com`) का डेटाबेस, स्टोरेज, फ़ंक्शंस और रिपॉज़िटरी NASVEN System से पूर्णतः अलग हैं।
- **सीधा DB एक्सेस वर्जित:** आधिकारिक होस्टेड संस्करण NASVEN Account के PostgreSQL डेटाबेस को कभी सीधे एक्सेस नहीं करता। वह केवल प्रमाणीकरण API / OIDC (`verifiedUid`) का उपयोग करता है।
- **ब्राउज़र-प्रथम प्रोसेसिंग:** क्रॉप, रीसाइज़, फ़िल्टर, सबटाइटल पार्सिंग/निर्यात, ऑडियो गेन/हाई-पास क्लीनअप और प्रीव्यू जहाँ संभव हो सीधे ब्राउज़र (Canvas API / Web Audio API) में किए जाते हैं। इससे गोपनीयता बढ़ती है और क्लाउड लागत घटती है।
- **पोर्टेबल डेटा-एक्सेस एडाप्टर:** `lib/adapters/` के माध्यम से स्टोरेज और प्रमाणीकरण को अलग रखा गया है, ताकि भविष्य में बिना UI बदले अपने किसी भी क्लाउड या PostgreSQL/S3 इंफ़्रास्ट्रक्चर पर माइग्रेट किया जा सके।

## 2. प्रमाणीकरण मोड (Auth Adapters)
| मोड | विवरण | स्थिति |
| --- | --- | --- |
| `local` | ब्राउज़र-लोकल कार्यक्षेत्र (मेटाडेटा `localStorage` + बाइनरी मीडिया `IndexedDB`, सुरक्षित object URL lifecycle) | Phase 1 में सक्रिय |
| `self-hosted-firebase` | उपयोगकर्ता का अपना स्वतंत्र Firebase Auth + Firestore + Storage | ब्लूप्रिंट व नियम तैयार (क्लाउड एडाप्टर Phase 2) |
| `official-nasven-oidc` | आधिकारिक होस्टेड संस्करण के लिए NASVEN Account OIDC / API (`lib/adapters/oidc-adapter.ts` सीमा सत्यापन) | अनुबंध तैयार (लाइव एकीकरण Phase 2) |

## 3. Firebase App Hosting बनाम Hosting संगतता
- **Firebase Hosting (स्थिर):** केवल स्टैटिक एक्सपोर्ट (`output: "export"`) के लिए उपयुक्त; इसमें Next.js सर्वर API रूट (`/api/ai/*`) नहीं चलते। इसलिए `firebase.json` से स्टैटिक `hosting` ब्लॉक हटाया गया है।
- **Firebase App Hosting (`apphosting.yaml`, अनुशंसित जब Blaze स्वीकृत हो):** Next.js App Router, सर्वर कॉम्पोनेंट्स और API रूट (`/api/ai/*`) को Cloud Run पर सीधे चलाने की आधिकारिक संगतता प्रदान करता है। सीक्रेट्स Secret Manager संदर्भ से आते हैं (`minInstances: 0`, `maxInstances: 4`, `concurrency: 40`)। ध्यान दें: बजट अलर्ट केवल सूचना हैं, वे hard spending cap नहीं हैं।
- **वैकल्पिक स्व-होस्टिंग:** किसी भी Node.js / Docker / Cloud Run होस्ट पर `npm run build && npm run start` से सीधे चलाया जा सकता है।

## 4. AI प्रोवाइडर एडाप्टर एवं सुरक्षा (`lib/ai-providers.ts`, `lib/redact.ts`)
- सभी AI कॉल्स केवल सर्वर-साइड से होते हैं।
- प्रत्येक मॉडल एक एडाप्टर एंट्री के रूप में परिभाषित है जिसमें `availability` (`live` | `approval_required`), `provider`, `modelId`, और `costTier` दर्ज है।
- यदि `PURURUPA_ENABLE_PAID_AI_MODELS` `"true"` नहीं है, तो सशुल्क मॉडल API कॉल करने से पहले ही HTTP 503 (`APPROVAL_REQUIRED`) लौटाते हैं।
- सभी API त्रुटियाँ क्लाइंट को भेजने से पहले `redactSecrets()` से साफ़ की जाती हैं और टाइप्ड `code` (`CONFIG_MISSING` / `UPSTREAM_ERROR`) के साथ लौटती हैं।
