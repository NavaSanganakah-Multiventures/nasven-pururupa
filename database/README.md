# Firestore डेटाबेस संरचना और संचालन मार्गदर्शिका (`database/`)

यह फ़ोल्डर **NASVEN Pururupa** के Cloud Firestore डेटाबेस का पूरा संरचनात्मक स्रोत (single source of truth) इस रिपॉज़िटरी में सहेजकर रखता है।

## 1. रिपॉज़िटरी में सहेजी गई फ़ाइलें
| फ़ाइल | उद्देश्य |
| --- | --- |
| `database/firestore.structure.json` | संग्रह पदानुक्रम, अनिवार्य फ़ील्ड, सीमाएँ, और कंपोज़िट इंडेक्स का मशीन-पठनीय मैनिफ़ेस्ट |
| `database/firestore.seed.example.json` | स्थानीय Firebase Emulator व डेवलपर्स के लिए सुरक्षित (non-PII) उदाहरण दस्तावेज़ |
| `firebase-blueprint.json` | क्लाइंट/सर्वर दोनों द्वारा साझा एंटिटी स्कीमा ब्लूप्रिंट |
| `firestore.rules` | प्रोडक्शन deny-by-default सुरक्षा नियम (Eight Pillars) |
| `firestore.indexes.json` | आवश्यक कंपोज़िट इंडेक्स परिभाषाएँ |
| `storage.rules` | 50 MB सीमा और MIME allowlist वाले Firebase Storage सुरक्षा नियम |
| `firebase.json` | Firestore, Storage, Functions और स्थानीय Emulator पोर्ट कॉन्फ़िगरेशन |

## 2. संग्रह पदानुक्रम (Collection Hierarchy)
बड़ी बाइनरी मीडिया फ़ाइलें (वीडियो/ऑडियो/इमेज ब्‍लॉब) Firestore में **कभी नहीं** रखी जातीं — वे स्थानीय `IndexedDB` या Firebase Storage में रहती हैं।

- `/users/{userId}` — उपयोगकर्ता प्राथमिकताएँ व मार्केटिंग सहमति स्थिति (डिफ़ॉल्ट अनचेक)
- `/users/{userId}/consentHistory/{eventId}` — सहमति देने/वापस लेने का अपरिवर्तनीय (immutable) ऑडिट लॉग
- `/users/{userId}/projects/{projectId}` — प्रोजेक्ट मेटाडेटा, एडिट/ऑडियो सेटिंग्स, सीमित सबटाइटल (≤200) और मीडिया मेटाडेटा (≤50)
- `/users/{userId}/projects/{projectId}/media/{mediaId}` — मीडिया एसेट मेटाडेटा (`users/{userId}/...` स्टोरेज पाथ सहित)
- `/users/{userId}/jobs/{jobId}` — आइडेम्पोटेंट प्रोसेसिंग जॉब कतार (अधिकतम 5 प्रयास, सख़्त स्टेट मशीन)

## 3. NASVEN Account OIDC → Firestore सुरक्षित कनेक्शन
चूँकि प्रमाणीकरण केवल **NASVEN Account (`nasven-system` OIDC + PKCE S256)** से होता है (Google साइन-इन हटा दिया गया है):
- क्लाइंट `firestore.rules` को कमज़ोर **नहीं** किया जाता — वे अनधिकृत सीधी क्लाइंट पहुँच को रोकते हैं।
- सर्वर रूट (`GET /api/db/status`, `GET /api/db/sync`, `POST /api/db/sync`) केवल सत्यापित `oauth_session` HttpOnly कुकी से `ownerId` निकालकर `firebase-admin` के माध्यम से नामित Firestore डेटाबेस से सुरक्षित सिंक करते हैं।
- जब सर्वर पर `FIREBASE_SERVICE_ACCOUNT_JSON` (या Cloud Run / App Hosting पर Application Default Credentials) सेट नहीं होता, तो `/api/db/status` ईमानदारी से `configured: false` लौटाता है और ऐप स्थानीय मोड (`localStorage` + `IndexedDB`) में चलता रहता है।

## 4. सर्वर पर्यावरण चर (Git में कभी न रखें)
- `FIREBASE_PROJECT_ID` — लक्ष्य Firebase प्रोजेक्ट ID
- `FIRESTORE_DATABASE_ID` — नामित Firestore डेटाबेस ID (या `(default)`)
- `FIREBASE_SERVICE_ACCOUNT_JSON` — केवल सर्वर/स्व-होस्टिंग के लिए; Cloud Run / App Hosting में Workload Identity या ADC को प्राथमिकता दें।

## 5. GitHub Actions द्वारा सत्यापन और डिप्लॉयमेंट
- **हर PR / पुश पर (`.github/workflows/ci.yml`):** टाइप-चेक, ESLint (`firestore.rules` सुरक्षा जाँच सहित), यूनिट टेस्ट (स्कीमा सिंक जाँच सहित), Next.js बिल्ड, और `functions/` बिल्ड।
- **मैनुअल अनुमोदन पर (`.github/workflows/firebase-deploy.yml`):** केवल `workflow_dispatch` और `production` पर्यावरण अनुमोदन के बाद ही Workload Identity Federation के ज़रिए नियम व इंडेक्स डिप्लॉय होते हैं।
