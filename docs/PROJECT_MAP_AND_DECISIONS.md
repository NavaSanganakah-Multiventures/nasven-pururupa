# प्रोजेक्ट मैप व आर्किटेक्चर निर्णय (Single Source of Truth) — NASVEN Pururupa

> **अंतिम सत्यापित स्थिति:** `main` HEAD `0ec06f1` (30 दिसंबर 2026 — PR #20–#25 मर्ज; पूर्ण इतिहास [`docs/CHANGELOG_AGENT_LOG.md`](./CHANGELOG_AGENT_LOG.md) व मोबाइल एकीकरण [`docs/MOBILE_PHASE2_INTEGRATION.md`](./MOBILE_PHASE2_INTEGRATION.md) देखें)  
> यह दस्तावेज़ तय करता है कि **कौन-सा प्रोजेक्ट किस काम के लिए है**, **हम क्या कर रहे हैं**, और **हम क्या नहीं कर रहे हैं** — ताकि भविष्य में हर सेटअप, डिप्लॉय और सीक्रेट प्रबंधन हमेशा एक जैसा और सुरक्षित रहे।

---

## 1. प्रोजेक्ट मैप (कौन-सा प्रोजेक्ट क्या है?)

| प्रोजेक्ट / सेवा | ID / URL / रीज़न | मुख्य ज़िम्मेदारी |
| --- | --- | --- |
| **Central Hub (`nasven`)** | Project ID: `nasven` (`616252122713`) | सेंट्रल **Workload Identity Federation** (`github-pool` / `github-provider`), डिप्लॉय Service Account (`github-firebase-deploy@nasven.iam.gserviceaccount.com`), और सेंट्रल **Secret Manager** (`pururupa-github-vars` आदि) |
| **App Project (`nasven-pururupa`)** | Project ID: `nasven-pururupa` (`686708020154`) | लाइव **Firebase App Hosting** (`asia-southeast1`), **Firestore** (`ai-studio-remixnasvenpurur-109016d9-913a-4bf5-bd39-f3322edc8b35`), **Cloud Storage** (`gs://nasven-pururupa.firebasestorage.app`), **Artifact Registry** (`cloud-run-source-deploy`, `us-central1`) और **Cloud Run Python Worker** |
| **लाइव वेब ऐप** | `https://pururupa.nasven.com` | Next.js 15 App Hosting (`minInstances: 0`, `maxInstances: 2`, `concurrency: 40`, अनिवार्य NASVEN OIDC लॉगिन, असली Firestore ऑटो-सिंक, शून्य डेमो डेटा) |
| **मोबाइल ऐप (Flutter)** | `mobile/flutter/` (`com.nasven.pururupa`, Android APK CI तैयार) | Material 3 Android/iOS ऐप (GitHub Actions `.github/workflows/flutter-android-apk.yml` से APK artifact बिल्ड) |
| **Cloud Run Python Worker** | `https://nasven-pururupa-worker-686708020154.us-central1.run.app` (`us-central1`, Tier 1) | प्राइवेट (`--no-allow-unauthenticated`, IAM `roles/run.invoker`), `--min-instances 0`, `--max-instances 2`, `--concurrency 4`, `1 vCPU`, `1Gi`, `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` |
| **NASVEN System (SSO / Core)** | Repo: `NavaSanganakah-Multiventures/nasven-system` + **Neon PostgreSQL** + `https://api.nasven.com` | केवल **Single Sign-On (OIDC / PKCE)** (`nasven_pururupa_web` → `https://pururupa.nasven.com/auth/callback`, `0109_pururupa_oidc_client.sql`)। `nasven-pururupa` अभी **पूरी तरह अलग** है |
| **Edge / भविष्य की मीडिया डिलीवरी** | Cloudflare (DNS / WAF, भविष्य में **R2**) | `nasven.com` एज सुरक्षा; बड़े वीडियो/ऑडियो आउटपुट के लिए भविष्य में **Zero Egress** R2 स्टोरेज अडैप्टर |
| **AI बिलिंग मॉडल** | **Time-Based (Compute-Hour)** — [`docs/COMPUTE_TIME_BILLING.md`](./COMPUTE_TIME_BILLING.md) | टोकन-आधारित के बजाय प्रति-मॉडल सक्रिय कंप्यूट सेकंड बिलिंग (अभी **Shadow Metering**, `₹0 / $0` चार्ज) |

---

## 2. हम क्या कर रहे हैं (DOs)
1. **सिंगल साइन-ऑन (SSO) अनिवार्य:** बिना NASVEN Account लॉगिन के ऐप और सभी API रूट्स (`401 UNAUTHORIZED`) बंद रहते हैं।
2. **असली Firestore, शून्य डेमो डेटा:** `LocalBrowserAdapter` कभी डेमो प्रोजेक्ट auto-seed नहीं करता; लॉगिन के बाद `/api/db/status` → `/api/db/sync` (Admin SDK) से असली डेटा चलता है।
3. **सेंट्रल सिंगल-JSON सीक्रेट्स (`nasven` हब):**
   - `pururupa-github-vars` (केवल गैर-गोपनीय कॉन्फ़िग, `ALLOWED_KEYS` allowlist द्वारा GitHub `production` Environment में सिंक)।
   - `PURURUPA_SECRETS_JSON` (असली गुप्त API कुंजियाँ, `lib/server-secrets.ts` → `getServerSecret(key)` केवल एक माँगी गई कुंजी पढ़ता है)।
   - नया version जोड़ते ही पुराना version `destroy` करें।
4. **GitHub Actions (WIF — शून्य स्थिर GCP कुंजियाँ):**
   - `.github/workflows/sync-github-vars.yml` → `nasven` Secret Manager से GitHub `production` Environment में सिंक।
   - `.github/workflows/worker-deploy.yml` → `us-central1` पर Cloud Run Python वर्कर डिप्लॉय (`project_id` व `CLOUDSDK_CORE_PROJECT` स्पष्ट रूप से `FIREBASE_PROJECT_ID` पर सीमित)।
   - `.github/workflows/firebase-deploy.yml` → Firestore/Storage नियम व इंडेक्स डिप्लॉय।
   - तीनों वर्कफ़्लो `workflow_dispatch` + `environment: production` (required reviewer) से सुरक्षित हैं।
5. **App Hosting → Cloud Run IAM सुरक्षा:**
   - `apphosting.yaml` में `PURURUPA_WORKER_URL` और `PURURUPA_WORKER_USE_IAM_TOKEN: "true"` सेट है।
   - `firebase-app-hosting-compute@nasven-pururupa.iam.gserviceaccount.com` को वर्कर पर केवल `roles/run.invoker` मिला है।
6. **Clean Detached Worktree से App Hosting डिप्लॉय:** हमेशा स्वच्छ `git worktree` से डिप्लॉय करें और अस्थायी `apphosting.ignore` में **कदापि bare `"worker"` न लिखें** (`worker/**` उपयोग करें ताकि `app/api/worker/extract` बाहर न छूट जाए)।

---

## 3. हम क्या **नहीं** कर रहे हैं (DON'Ts)
1. **सीधे `nasven-system` में मर्जर नहीं:** जब तक `nasven-pururupa` परिपक्व न हो जाए और यूज़र आधार न बढ़े, इसे `nasven-system` के प्रोडक्शन कोड/डेटाबेस में नहीं मिलाया जाएगा।
2. **`nasven-pururupa` से Neon DB का सीधा कनेक्शन नहीं:** अभी `nasven-system` से केवल OIDC API (`https://api.nasven.com`) के ज़रिए संवाद होता है।
3. **हर वेरिएबल के लिए अलग Secret Manager सीक्रेट नहीं:** केवल सिंगल-JSON सीक्रेट्स रखें; कोई असली API कुंजी GitHub Variables, `.env`, लॉग या कोड में न रखें।
4. **Free Tier बढ़ाने के लिए अलग-अलग बिलिंग अकाउंट नहीं:** एक ही बिलिंग अकाउंट + अलग-अलग प्रोजेक्ट्स (IAM/सुरक्षा अलगाव) और बजट अलर्ट रखें।
5. **सशुल्क AI / वीडियो / वॉइस क्लोनिंग मॉडल बिना मंज़ूरी नहीं:** `PURURUPA_ENABLE_PAID_AI_MODELS` और `PURURUPA_ENABLE_PAID_WORKER_MODELS` दोनों `"false"` हैं; वॉइस क्लोनिंग बिना स्पष्ट वक्ता सहमति के अवरुद्ध रहेगी।
6. **Public Cloud Run नहीं:** Python वर्कर कभी `--allow-unauthenticated` पर नहीं चलेगा (बिना IAM टोकन `/health` → `HTTP 403`)।
7. **अनावश्यक Multi-Cloud जटिलता नहीं:** AWS अभी नहीं जोड़ा जा रहा (केवल एंटरप्राइज़ आवश्यकता पर); Oracle ARM व Cloudflare R2 केवल ज़रूरत/स्केलिंग के समय जोड़े जाएँगे।
8. **CSRF `Origin` जाँच कमज़ोर नहीं की जाएगी:** `POST /api/db/sync` पर `isAllowedRequestOrigin` (`APP_URL = https://pururupa.nasven.com`) हमेशा सक्रिय रहेगा।

---

## 4. GitHub Repository Settings (Bootstrap संदर्भ)
*(केवल नाम व गैर-गोपनीय मान — कोई गुप्त टोकन नहीं)*

- **Repository Variables (बिना Environment — सभी वर्कफ़्लो साझा करते हैं):**
  - `FIREBASE_PROJECT_ID` = `nasven-pururupa`
  - `GCP_SECRETS_PROJECT_ID` = `nasven`
  - `GCP_WORKLOAD_IDENTITY_PROVIDER` = `projects/616252122713/locations/global/workloadIdentityPools/github-pool/providers/github-provider`
  - `GCP_SERVICE_ACCOUNT` = `github-firebase-deploy@nasven.iam.gserviceaccount.com`
- **Repository Secret:**
  - `VARIABLES_SYNC_TOKEN` (Fine-grained PAT: `Variables: Read and write` + `Environments: Read and write`)
- **Environment `production` (required reviewer सहित):**
  - `sync-github-vars.yml` द्वारा `nasven/pururupa-github-vars` से स्वतः सिंक किए गए **9 ऐप वेरिएबल्स**: `APP_URL`, `FIREBASE_PROJECT_ID`, `FIRESTORE_DATABASE_ID`, `GCP_SECRETS_PROJECT_ID`, `NASVEN_OIDC_CLIENT_ID`, `NASVEN_OIDC_ISSUER`, `PURURUPA_EDITION_MODE`, `PURURUPA_ENABLE_PAID_AI_MODELS`, `PURURUPA_MAX_UPLOAD_MB`।

---

## 5. सामान्य गलतियाँ व बचाव (Runbook)
| समस्या | कारण | सही समाधान |
| --- | --- | --- |
| लाइव `/api/worker/extract` से `404` | अस्थायी `apphosting.ignore` में bare `"worker"` होना | हमेशा `"worker/**"` उपयोग करें ताकि `app/api/worker` शामिल रहे |
| `worker-deploy.yml` में `nasven` पर Cloud Build त्रुटि | `google-github-actions/auth` का डिफ़ॉल्ट प्रोजेक्ट हब `nasven` बन जाना | `auth` स्टेप में `project_id` और `CLOUDSDK_CORE_PROJECT` = `FIREBASE_PROJECT_ID` सेट रखें |
| `artifactregistry.repositories.create` denied | नई रीज़न में `cloud-run-source-deploy` रिपॉज़िटरी का न होना | `us-central1` में `cloud-run-source-deploy` पहले से बन चुकी है; नई रीज़न के लिए एक बार बनाएँ |
| `sync-github-vars.yml` में `403` | `VARIABLES_SYNC_TOKEN` पर `Environments: Read and write` न होना | Fine-grained PAT में `Environments` + `Variables` (`Read and write`) रखें |
| `npm audit` में `next@15` के अंदर `postcss` high | नेस्टेड `postcss@8.4.31` | `package.json` में `"postcss": "^8.5.35"` + `"overrides": { "postcss": "$postcss" }` से साफ़ (`--omit=dev` = `0 vulnerabilities`) |

---

## 6. Welcome Credits, GPU और महत्वपूर्ण सुधार (30 दिसंबर 2026 सत्यापित)
- **Google Cloud \$300 Welcome Credit (आधिकारिक `free-cloud-features`, 22 दिसंबर 2026):**
  - **Vertex AI (Gemini platform):** 16 नवंबर 2026 या उसके बाद साइन-अप/अपग्रेड करने वाले खातों पर **क्रेडिट लागू नहीं**।
  - **Gemini API (AI Studio), Partner MaaS और Antigravity:** **क्रेडिट लागू नहीं** (AI Studio Free Tier या Prepay उपयोग करें)।
  - **Cloud Run GPU (`L4 24 GB`, `RTX PRO 6000 96 GB`):** Non-billable Free Trial में GPU ब्लॉक रहते हैं; Paid/Blaze अपग्रेड पर अनलॉक होते हैं और बहिष्कृत सूची में नहीं हैं — फिर भी भारी उपयोग से पहले **5–10 मिनट का टेस्ट रन** करके **Billing → Reports** में पुष्टि करें।
- **अनुमानित Cloud Run GPU लागत (`us-central1`, non-zonal, `--min-instances 0`):**
  - **NVIDIA L4 (`24 GB VRAM`, `4 vCPU / 16 GiB`):** `~\$0.90–\$1.10/घंटा` (GPU भाग `\$0.0001867/sec`)। 1 महीने में 6 घंटे/दिन × 3 दिन/सप्ताह (`~72–78 घंटे`) ≈ `\$65–\$86` (₹5,600–₹7,400)।
  - **RTX PRO 6000 Blackwell (`96 GB VRAM`):** GPU भाग `\$0.00036522/sec` (`~\$1.70+/घंटा` कुल)।
- **आज के मुख्य सुधार जो आगे हमेशा याद रखें:**
  1. `nasven` (`616252122713`) केवल **सेंट्रल WIF + Secret Manager हब** है; सभी ऐप डिप्लॉय/बिल्ड `nasven-pururupa` (`686708020154`) में ही चलें (`CLOUDSDK_CORE_PROJECT` / `project_id` हमेशा सेट रखें)।
  2. `VARIABLES_SYNC_TOKEN` पर `Variables: Read and write` **और `Environments: Read and write`** दोनों अनुमतियाँ आवश्यक हैं।
  3. नई रीज़न में पहली बार Cloud Run source deploy करने से पहले `cloud-run-source-deploy` Artifact Registry रिपॉज़िटरी बनानी होती है (`us-central1` में बन चुकी है)।
  4. `nasven-pururupa` का पुराना डुप्लिकेट `pururupa-github-vars` नष्ट हो चुका है — असली अब केवल **`nasven`** में है।

