# सेवा उपयोग व सख़्त सुरक्षा नियम (Service Routing & Security Rules)

यह दस्तावेज़ [`RULES/PROJECT_RULES.md`](./PROJECT_RULES.md) का विस्तार है। यह स्पष्ट रूप से निर्धारित करता है कि **किस काम के लिए कौन-सा प्रोजेक्ट/सेवा उपयोग होगी** और **हर परिवर्तन पर कौन-से सुरक्षा नियम अनिवार्य हैं**।

---

## 1. किस काम के लिए कौन-सी सेवा (Service Routing Matrix)

| कार्य / आवश्यकता | अनिवार्य प्रोजेक्ट / सेवा | नियम / सीमा |
| --- | --- | --- |
| **प्रमाणीकरण / सिंगल साइन-ऑन (SSO)** | `nasven-system` (`https://api.nasven.com`, OIDC + PKCE `nasven_pururupa_web`) | सीधा PostgreSQL/Neon कनेक्शन **वर्जित**; केवल सत्यापित सत्र कुकी (`HttpOnly`, `Secure`) |
| **सेंट्रल सीक्रेट्स व WIF हब** | **`nasven` (`616252122713`)** — Secret Manager + `github-pool` | सभी रिपॉज़िटरी के लिए सिंगल-JSON सीक्रेट्स (`pururupa-github-vars`, `PURURUPA_SECRETS_JSON`); पुराने versions तुरंत `destroy` करें |
| **वेब ऐप व सर्वर API रूट्स** | **`nasven-pururupa`** — Firebase App Hosting (`asia-southeast1`) → `https://pururupa.nasven.com` | `minInstances: 0`, `maxInstances: 2`, `concurrency: 40`; Next.js SSR + `/api/*` |
| **असली डेटाबेस (प्रोजेक्ट्स/जॉब्स/सहमति)** | **`nasven-pururupa`** — named Firestore (`ai-studio-remixnasvenpurur-109016d9-913a-4bf5-bd39-f3322edc8b35`) | केवल Admin SDK (`/api/db/sync`) व `deny-by-default` `firestore.rules`; **कोई डेमो/सैंपल डेटा auto-seed नहीं** |
| **मीडिया फ़ाइल स्टोरेज** | **`nasven-pururupa`** — `gs://nasven-pururupa.firebasestorage.app` (भविष्य में **Cloudflare R2** Zero Egress) | `deny-by-default` `storage.rules`; 50 MB सीमा; बाइनरी फ़ाइलें Firestore में कभी नहीं |
| **हल्का मीडिया/डॉक्यूमेंट एक्सट्रैक्शन व FFmpeg** | **`nasven-pururupa`** — Cloud Run CPU Worker (`us-central1`, `1 vCPU / 1Gi`, `--min-instances 0`) | **हमेशा प्राइवेट (`--no-allow-unauthenticated`)**; केवल `firebase-app-hosting-compute` को `roles/run.invoker` |
| **भारी AI मॉडल / STT `large-v3` / सहमति-आधारित वॉइस क्लोनिंग** | *(Phase 2 — अनुमोदन आवश्यक)* अलग **`nasven-pururupa-gpu-worker`** (`L4 24 GB`, `--min-instances 0`) या **Gemini API** | बड़े मॉडल Docker इमेज में नहीं, Cloud Storage से लोड हों; बिना स्पष्ट वक्ता सहमति वॉइस क्लोनिंग अवरुद्ध |
| **CI/CD व ऑटोमेटेड डिप्लॉय** | GitHub Actions (`sync-github-vars.yml`, `worker-deploy.yml`, `firebase-deploy.yml`) | केवल **Workload Identity Federation** (शून्य स्थिर JSON कुंजियाँ); सभी डिप्लॉय `workflow_dispatch` + `environment: production` गेट से |
| **एज सुरक्षा / DNS / WAF** | Cloudflare (`nasven.com`) | भविष्य के बड़े वीडियो आउटपुट के लिए R2 अडैप्टर |

---

## 2. सख़्त सुरक्षा नियम (Mandatory Security Controls)

### A. सीक्रेट्स और प्रमाणीकरण
1. **Zero Static Keys:** कभी भी service-account JSON कुंजी, API कुंजी, या PAT को Git, `.env.example`, लॉग, या फ़्रंटएंड बंडल में न रखें।
2. **एकल JSON एक्सेसर:** सभी सर्वर सीक्रेट्स केवल [`lib/server-secrets.ts`](../lib/server-secrets.ts) के `getServerSecret(key)` से पढ़े जाएँ (कभी पूरा JSON ऑब्जेक्ट रिटर्न या लॉग न करें)।
3. **Allowlist-only Sync:** `sync-github-vars.yml` केवल `ALLOWED_KEYS` के गैर-गोपनीय कॉन्फ़िग मान ही सिंक करेगा। असली टोकन या `*KEY*` / `*SECRET*` हमेशा ब्लॉक रहेंगे।
4. **अनिवार्य लॉगिन गेट:** हर `/api/ai/*`, `/api/db/sync` और `/api/worker/*` रूट `requireAuthenticatedSessionAsync` से सुरक्षित रहेगा (`401 UNAUTHORIZED`)।

### B. डेटा, नेटवर्क और कोड सुरक्षा
5. **CSRF Origin जाँच:** `POST /api/db/sync` पर `isAllowedRequestOrigin` (`APP_URL = https://pururupa.nasven.com`) कभी कमज़ोर न किया जाए।
6. **Error Redaction:** हर सर्वर त्रुटि और `firestore-errors.ts` लॉग `redactSecrets(...)` से साफ़ होकर निकलें।
7. **Safe Downloads / DOM:** उपयोगकर्ता डेटा से बने डाउनलोड में `TextEncoder` + `application/octet-stream` + सत्यापित `blob:` URL (`protocol === 'blob:'` और समान `origin`) अनिवार्य है।
8. **Private Cloud Run & SSRF Guard:** Cloud Run वर्कर कभी `--allow-unauthenticated` पर नहीं चलेगा; `app/api/worker/extract/route.ts` हमेशा metadata होस्ट्स (`169.254.169.254`, `metadata.google.internal`) को ब्लॉक रखेगा।
9. **Cross-Project Cloud Build Isolation:** `worker-deploy.yml` में `google-github-actions/auth` का `project_id` और `CLOUDSDK_CORE_PROJECT` हमेशा `FIREBASE_PROJECT_ID` (`nasven-pururupa`) पर सीमित रहेंगे — सेंट्रल `nasven` प्रोजेक्ट में बिल्ड नहीं चलेगा।
10. **Clean Deploy Ignore Rule:** App Hosting के अस्थायी `apphosting.ignore` में कभी bare `"worker"` न लिखें (`"worker/**"` उपयोग करें)।

### C. लागत, टाइम-आधारित बिलिंग और AI सुरक्षा
11. **सशुल्क मॉडल गेट:** `PURURUPA_ENABLE_PAID_AI_MODELS` और `PURURUPA_ENABLE_PAID_WORKER_MODELS` दोनों डायरेक्टर की लिखित मंज़ूरी के बिना `"false"` रहेंगे।
12. **Free Tier अनुपालन:** Free Tier कोटा बढ़ाने के लिए अलग-अलग बिलिंग अकाउंट न बनाएँ — एक बिलिंग अकाउंट + अलग प्रोजेक्ट्स + सिंगल-JSON सीक्रेट्स + `--min-instances 0` + बजट अलर्ट का उपयोग करें।
13. **टाइम-आधारित बिलिंग अखंडता (`docs/COMPUTE_TIME_BILLING.md`):** केवल सर्वर-साइड टाइमस्टैम्प मान्य होंगे (क्लाइंट `duration` नहीं)। सभी बैलेंस/क्रेडिट `Reserve → Settle / Refund` बदलाव केवल Firestore `runTransaction()` + `idempotencyKey` के साथ ही होंगे; कतार में इंतज़ार व विफल/रद्द जॉब का शुल्क हमेशा `0` रहेगा।

---

## 3. हर PR से पहले सुरक्षा चेकलिस्ट
- [ ] कोई `.env`, निजी कुंजी, `AIza...` टोकन या `service-account*.json` Git में नहीं है।
- [ ] सभी नए API रूट्स पर `requireAuthenticatedSessionAsync` और `redactSecrets` लागू हैं।
- [ ] `firestore.rules` या `storage.rules` में कोई भी `allow read, write: if true;` नहीं है।
- [ ] `npm run typecheck && npm run lint && npm test && npm run build` पास हैं।
- [ ] `npm audit --omit=dev` में कोई High/Critical कमज़ोरी नहीं है।
- [ ] GitHub पर `CodeQL` और `Security` जाँचें **PASS** हैं।
