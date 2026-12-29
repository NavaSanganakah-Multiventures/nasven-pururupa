# Firebase setup और deployment checklist

यह दस्तावेज़ तैयारी के लिए है; इससे कोई cloud resource स्वतः नहीं बनता।

## पहले code verification

- `npm ci`, `npx next typegen`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` सफल हों।
- अधिकृत Firebase project में existing Firestore database का ID और location verify करें। नई database instance केवल आवश्यकता और अनुमोदन पर बनाएँ। SQL Connect/Cloud SQL इस architecture का हिस्सा नहीं है।
- Official NASVEN Account के OAuth client को `https://pururupa.nasven.com/auth/callback` (और अनुमोदित preview callback) के लिए register करें। NASVEN System के database से सीधा connection न बनाएँ।
- Local/emulator और दो अलग test users से सही data isolation, login, consent, push/pull और offline recovery जाँचें।
- App Hosting की multiple instances और restarts के बीच session/state persistence सत्यापित होने तक login को production-ready न मानें।

## GitHub Actions और Google Cloud identity

Repository Settings → Secrets and variables → Actions → **Variables** में:

| Variable | Value/source |
| --- | --- |
| `FIREBASE_PROJECT_ID` | अधिकृत deployment project ID |
| `FIRESTORE_DATABASE_ID` | सत्यापित named database ID; default होने पर `(default)` |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | approved Workload Identity Federation provider का पूर्ण resource name |
| `GCP_SERVICE_ACCOUNT` | केवल deployment को आवश्यक roles वाला service account email |

मौजूदा workflow Workload Identity Federation इस्तेमाल करता है। Long-lived service-account JSON key या personal Firebase CLI token GitHub में upload करने की आवश्यकता नहीं है। Provider/repository binding और production environment approval configure करने के बाद ही manual rules/index workflow चलाएँ।

## Firebase App Hosting runtime

- Next.js SSR और API routes के लिए App Hosting चुनें; static Hosting अकेले server routes नहीं चलाएगा। App Hosting Blaze पर है; budget alert खर्च को स्वतः रोकता नहीं है।
- `apphosting.yaml` में `minInstances: 0`, सीमित `maxInstances`, paid models बंद रखें। बड़े media files अलग storage में रखें; fixed maximum job size/concurrency और retention की जाँच करें।
- Runtime (non-secret): `APP_URL`, `NASVEN_OIDC_ISSUER`, `NASVEN_OIDC_CLIENT_ID`, `FIREBASE_PROJECT_ID`, `FIRESTORE_DATABASE_ID`।
- Secret Manager (server only): `GEMINI_API_KEY` और जहाँ आवश्यक हो `NASVEN_OIDC_CLIENT_SECRET`। App Hosting backend को इन्हीं secrets की access दें। कोई secret source, browser bundle, workflow logs या chat में न रखें।
- Google-managed runtime identity (ADC) का उपयोग करें। Runtime को Firestore के लिए आवश्यक न्यूनतम roles दें। सेवा-संचालन के लिए अलग deployment identity रखें।
- Paid AI models, billing changes, production rollout और DNS तब तक न करें जब तक Director स्पष्ट अनुमोदन न दें।

आधिकारिक संदर्भ: [App Hosting costs](https://firebase.google.com/docs/app-hosting/costs), [App Hosting configuration](https://firebase.google.com/docs/app-hosting/configure).
