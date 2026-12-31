# AI एजेंट चेंजलॉग व निर्णय रिकॉर्ड (Agent Handover Log) — NASVEN Pururupa

> यह फ़ाइल **हर बड़े बदलाव, मर्ज किए गए PR, लाइव डिप्लॉय और सीखे गए सबक़ (gotchas)** का सटीक रिकॉर्ड रखती है, ताकि कोई भी भविष्य का AI एजेंट या डेवलपर बिना किसी भ्रम या गलती के काम आगे बढ़ा सके।

---

## 1. लाइव प्रोडक्शन स्थिति (30 दिसंबर 2026)
- **वेब ऐप (Firebase App Hosting, `asia-southeast1`):** `https://pururupa.nasven.com` (backend: `nasven-pururupa`, `minInstances: 0`, `maxInstances: 2`, `concurrency: 40`)
- **Cloud Run Python Worker (`us-central1`, Tier 1):** `https://nasven-pururupa-worker-686708020154.us-central1.run.app` (`--no-allow-unauthenticated`, IAM `roles/run.invoker` केवल `firebase-app-hosting-compute` को, `--min-instances 0`, `--max-instances 2`, `--concurrency 4`, `1 vCPU`, `1Gi`)
- **Named Firestore:** `ai-studio-remixnasvenpurur-109016d9-913a-4bf5-bd39-f3322edc8b35` (TTL `fieldOverrides` पर `expiresAt`)
- **Cloud Storage:** `gs://nasven-pururupa.firebasestorage.app`
- **सेंट्रल हब प्रोजेक्ट:** `nasven` (`616252122713`) — WIF (`github-pool` / `github-provider`), डिप्लॉय SA (`github-firebase-deploy@nasven.iam.gserviceaccount.com`), और `pururupa-github-vars` (version `1`)। *(पुराना डुप्लिकेट `nasven-pururupa` से हटाया जा चुका है।)*
- **SSO:** `nasven-system` (`https://api.nasven.com`, `nasven_pururupa_web` → `https://pururupa.nasven.com/auth/callback`)। `nasven_pururupa_mobile` अभी पंजीकृत नहीं है।

---

## 2. हाल के मर्ज किए गए PR का सारांश

| PR | Commit | मुख्य कार्य | मुख्य सत्यापन |
| --- | --- | --- | --- |
| **#20** | `7a7f03c` | Wave 1 5-agent Swarm हार्डनिंग (CSRF `Origin`, `scrypt` pre-check, `toSafeFirestoreId` collision fix, strict `email_verified === true`, transactional sync, `redactSecrets` विस्तार, `uid`-namespaced IndexedDB, FFmpeg whitelist, ZIP/PDF guards, TTL indexes, strict `security.yml`) | लाइव App Hosting + Worker डिप्लॉय व Browser सत्यापन |
| **#21** | `21fcfad` | Wave 2 परिपक्वता: जॉब retry cap `3 → 5`, `upsert_project` `revision <= curRev` CAS (`409`), paginated `media` subcollection delete, logout चेतावनी, TTS WAV डाउनलोड | CI/CodeQL/Security/Kilo **PASS** |
| **#22** | `93333db` | Flutter Android प्रोजेक्ट (`com.nasven.pururupa`, `minSdk 24`, OAuth deep link), Material 3 UI पॉलिश, `subosito/flutter-action` SHA-pin (`CodeQL`), 7/7 Flutter टेस्ट, और GitHub Actions APK बिल्ड वर्कफ़्लो (`.github/workflows/flutter-android-apk.yml`) | APK artifact `21.45 MB` बिल्ड व अपलोड **PASS** |
| **#23** | `b9f83bb` | All-or-none `NEXT_PUBLIC_FIREBASE_*` env override (`lib/firebase-config.ts`), `/api/ai/transcribe` Content-Length `413` pre-check (`MAX_TRANSCRIBE_BYTES + 64 KiB`), 40/40 टेस्ट | CI/CodeQL/Security/Kilo **PASS** व लाइव डिप्लॉय |
| **#24** | `301d354` | टाइम-आधारित (Compute-Hour) AI बिलिंग कोर (`lib/compute-billing.ts` — **3s न्यूनतम + सटीक मिलीसेकंड `ms`**, **USD+INR लाइव FX स्नैपशॉट** ढाँचा, **Shadow Metering ₹0/\$0**), `/api/billing/models`, `/api/billing/usage` (`recentTotals`, `hasMore`, `mixed/shadow`), और डॉक्स अपडेट | CI/CodeQL/Security **PASS** · Kilo: **"No Issues Found"** |
| **#25** | `0ec06f1` | पब्लिक UI पेज (`/docs`, `/pricing`, `/terms`, `/privacy`), साझा `PublicPageShell.tsx`, `LoginGateView` फ़ूटर लिंक, डार्क-मोड पैरिटी, `aria-current="page"`, और कीबोर्ड-सुलभ तालिका | `24/24` बिल्ड, CI/CodeQL/Security **PASS** · CodeAnt `Low Risk` · Kilo: **"No Issues Found"** |
| **#26** | `4d7fed5` | लाइव कैश्ड `USD → INR` FX फ़ेचर (`lib/fx-rate.ts`), `recordShadowUsageSession` (`lib/usage-recorder.ts`), `/api/worker/extract` पर स्वतः shadow रिकॉर्डिंग हुक, `/api/billing/models` में `fxSnapshot`, `docs/CHANGELOG_AGENT_LOG.md`, व `docs/MOBILE_PHASE2_INTEGRATION.md` | CI/CodeQL/Security **PASS** · Kilo: **"No Issues Found"** व लाइव डिप्लॉय |
| **#27** | `0e9650b` | नया रंग-बिरंगा Indigo-Violet-Cyan frosted-glass **Chat-First + Skills Studio** (`components/ChatWorkspace.tsx`, `lib/skills.ts`), `/` स्लैश कमांड पॉपओवर, Timeline-in-Chat सीन कार्ड्स, consent गेट, `ms` shadow मीटर, `LoginGateView`/`PublicPageShell` रिफ्रेश, और CodeAnt के सभी contrast/a11y/routing सुधार | `52/52` टेस्ट, `24/24` बिल्ड, CI/CodeQL/Security **PASS** · Kilo: **"No New Issues Found"** |
| **#28 (जारी)** | `feat/rules-wallet-offers-v1-api` | `RULES/API_VERSIONING_AND_PR_GOVERNANCE.md` (URL-फ्रेंडली `/api/v1`–`v3`, PR/AI रिव्यू/नियम-बदलाव शासन, प्रदर्शन व लागत), `lib/wallet-offers.ts` (₹1 ऑफर व कूपन **डिफ़ॉल्ट बंद**), `docs/MANUAL_OFFER_ACTIVATION.md`, `video-gen-l4-v1`/`video-gen-rtx6000-v1` रेट टियर विभाजन, और `/api/v1/billing/models`, `/api/v1/offers/active`, `/api/v1/wallet/summary` | PR समीक्षा के अधीन |

---

## 3. अनिवार्य सावधानियाँ (AI एजेंट्स के लिए Gotchas)
1. **App Hosting अस्थायी `apphosting.ignore`:** कभी bare `"worker"` न लिखें — हमेशा **`"worker/**"`** लिखें, वरना Next.js का `app/api/worker/extract` रूट लाइव पर **`404`** देने लगेगा!
2. **सेंट्रल हब बनाम ऐप प्रोजेक्ट:** `google-github-actions/auth` में `project_id` व `CLOUDSDK_CORE_PROJECT` हमेशा `FIREBASE_PROJECT_ID` (`nasven-pururupa`) रखें ताकि बिल्ड `nasven` हब में न जाए।
3. **सशुल्क / GPU मॉडल लॉक:** `PURURUPA_ENABLE_PAID_AI_MODELS` व `PURURUPA_ENABLE_PAID_WORKER_MODELS` दोनों डायरेक्टर की लिखित मंज़ूरी के बिना `"false"` रहेंगे।
4. **AI रिव्यू का सख़्त मर्ज नियम:** PR केवल तभी मर्ज करें जब सभी वास्तविक CI/CD + `CodeQL` + `Security` **PASS** हों और AI रिव्यू (`Kilo` / `CodeAnt`) में कोई वास्तविक ब्लॉक या `No Issues Found` हो।
5. **Firebase Config All-or-None:** या तो सभी 7 `NEXT_PUBLIC_FIREBASE_*` वेरिएबल्स एक साथ सेट करें या कोई भी नहीं — आंशिक सेटिंग क्रॉस-प्रोजेक्ट मिश्रण रोकने के लिए जानबूझकर त्रुटि फेंकती है।
