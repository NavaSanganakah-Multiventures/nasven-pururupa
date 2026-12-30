# API और डेटा स्कीमा (API & Data Schema)

## 1. Firestore संग्रह संरचना (`firebase-blueprint.json` से संरेखित)
बड़ी बाइनरी फ़ाइलें Firestore में **नहीं** रखी जातीं; केवल मेटाडेटा सहेजा जाता है।

- `/users/{userId}` — उपयोगकर्ता प्राथमिकताएँ और मार्केटिंग सहमति स्थिति (`marketingConsent`, `consentVersion`, `consentUpdatedAt`, `locale`)।
- `/users/{userId}/consentHistory/{eventId}` — सहमति देने या वापस लेने का अपरिवर्तनीय (immutable) ऑडिट लॉग।
- `/users/{userId}/projects/{projectId}` — प्रोजेक्ट मेटाडेटा (`title`, `description`, `aspectRatio`, `durationSec`, `status`)।
- `/users/{userId}/projects/{projectId}/media/{mediaId}` — मीडिया मेटाडेटा (`name`, `kind`, `mimeType`, `sizeBytes`, `storagePath`)।
- `/users/{userId}/jobs/{jobId}` — एसिंक जॉब रिकॉर्ड (`kind`, `status`, `progress`, `idempotencyKey`, `attempts`, `errorMessage`)।

## 2. जॉब स्टेट मशीन (`lib/jobs.ts`)
अनुमत अवस्था परिवर्तन:
- `queued` → `running`, `cancelled`
- `running` → `completed`, `failed`, `cancelled`
- `failed` → `queued` (केवल अधिकतम 5 रीट्राई तक; `attempts < 5`)
- `completed` और `cancelled` टर्मिनल अवस्थाएँ हैं।

हर जॉब में एक अद्वितीय `idempotencyKey` होता है ताकि एक ही अनुरोध दोबारा सबमिट होने पर डुप्लिकेट प्रोसेसिंग या अतिरिक्त लागत न लगे।

## 3. सर्वर-साइड API रूट (`/api/ai/*` व `/api/billing/*`)
सभी अनुरोध-बॉडी (`POST`) रूट `zod` से इनपुट सत्यापित करते हैं, रीड-ओनली `GET /api/billing/*` रूट `requireAuthenticatedSessionAsync` लागू करते हैं, और कोई भी रूट API कुंजी क्लाइंट को वापस नहीं भेजता।

- `GET /api/ai/capabilities` — वास्तविक उपलब्ध मॉडलों और अनुमोदन-आवश्यक मॉडलों की स्थिति लौटाता है।
- `POST /api/ai/assist` — `gemini-helium` द्वारा संपादन सहायता, स्क्रिप्ट/शीर्षक सुधार और सबटाइटल संपादन सुझाव।
- `POST /api/ai/tts` — `gemini-3.8-flash-lite-tts` द्वारा अधिकृत टेक्स्ट-टू-स्पीच वॉइसओवर (WAV ऑडियो बेस64 आउटपुट, सहमति पुष्टि अनिवार्य)।
- `POST /api/ai/transcribe` — `gemini-3.5-transcribe` द्वारा अपलोड किए गए ऑडियो से कैप्शन/ट्रांसक्रिप्शन (आकार सीमा 10 MiB; `413` pre-check सहित)।
- `POST /api/ai/image` — Phase 2 (वर्तमान में `503 APPROVAL_REQUIRED` लौटाता है जब तक डायरेक्टर सशुल्क मॉडल चालू न करें)।
- `POST /api/ai/video` — Phase 2 (वर्तमान में `503 APPROVAL_REQUIRED` लौटाता है)।
- `GET /api/billing/models` — लॉगिन किए यूज़र के लिए टाइम-आधारित (Compute-Hour) मॉडल रेट कार्ड (`billingMode: "shadow"`, `billingUnit: "compute_ms"`, `minBillableMs: 3000`, `USD`/`INR` लाइव FX स्नैपशॉट योजना)।
- `GET /api/billing/usage` — केवल वर्तमान लॉगिन किए यूज़र के अपने वास्तविक `users/{ownerId}/usage_sessions` रिकॉर्ड व `recentTotals` (`billableMs`, `hasMore: boolean`, `₹0 / $0` shadow मोड)।

## 4. प्रमाणीकरण व Firestore सर्वर ब्रिज रूट
- `GET /api/auth/url`, `GET /auth/callback`, `GET /api/auth/status`, `POST /api/auth/logout` — **NASVEN Account (`nasven-system`) OIDC + PKCE S256** प्रमाणीकरण प्रवाह।
- `GET /api/db/status` — सर्वर-साइड Firestore Admin ब्रिज की वास्तविक स्थिति (बिना किसी सीक्रेट या टोकन के)।
- `GET /api/db/sync`, `POST /api/db/sync` — केवल सत्यापित `oauth_session` HttpOnly कुकी के साथ `/users/{ownerId}/...` में सुरक्षित सिंक। `POST` पर सख़्त `Origin` सत्यापन, `revision <= curRev` CAS, paginated `media` डिलीट और `zod` + `lib/firebase-validation.ts` सैनिटाइज़ेशन लागू होता है।

## 5. रिपॉज़िटरी में सहेजी गई डेटाबेस संरचना व GitHub Actions
- `database/firestore.structure.json` — संग्रह पदानुक्रम, अनिवार्य फ़ील्ड, सीमाएँ और इंडेक्स मैनिफ़ेस्ट।
- `database/firestore.seed.example.json` — स्थानीय एम्युलेटर हेतु सुरक्षित (non-PII) उदाहरण दस्तावेज़।
- `database/README.md` — विस्तृत हिंदी संचालन मार्गदर्शिका।
- `.github/workflows/ci.yml` — टाइप-चेक, ESLint (`firestore.rules` सुरक्षा प्लगइन सहित), यूनिट टेस्ट (स्कीमा सिंक सहित), Next.js और `functions/` बिल्ड।
- `.github/workflows/flutter-android-apk.yml` — Flutter विश्लेषण, टेस्ट और Android APK artifact बिल्ड।
- `.github/workflows/firebase-deploy.yml` — केवल डायरेक्टर अनुमोदन व `workflow_dispatch` द्वारा Workload Identity Federation से नियम व इंडेक्स डिप्लॉयमेंट।
- `.github/workflows/security.yml` — निजी कुंजी/सीक्रेट स्कैन और निर्भरता ऑडिट।
