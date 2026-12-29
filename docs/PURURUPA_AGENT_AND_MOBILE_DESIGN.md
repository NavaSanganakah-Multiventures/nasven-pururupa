# NASVEN Pururupa — एकीकृत AI एजेंट, Python वर्कर और मोबाइल ऐप डिज़ाइन

यह दस्तावेज़ **NASVEN Pururupa** के वीडियो-जनरेटर-फर्स्ट, मल्टी-फ़ॉर्मेट एक्सट्रैक्शन (`video`, `audio`, `image`, `pdf`, `docx`, `text`), सहमति-आधारित वॉइस क्लोनिंग और **Flutter (Android + iOS)** आर्किटेक्चर का आधिकारिक डिज़ाइन है।

---

## 1. संपूर्ण सिस्टम आर्किटेक्चर

```mermaid
flowchart TB
  subgraph Clients["क्लाइंट ऐप्स (सभी में अनिवार्य लॉगिन)"]
    Web["Web / PWA (Next.js)"]
    Android["Flutter Android App"]
    iOS["Flutter iOS App (App Store तैयार)"]
  end

  subgraph Auth["प्रमाणीकरण (स्वतंत्र)"]
    OIDC["NASVEN Account OIDC / PKCE (api.nasven.com)"]
  end

  subgraph AppHosting["Firebase App Hosting (Next.js SSR & API)"]
    API["संरक्षित API गेटवे (/api/ai/*, /api/db/*, /api/worker/*)"]
    Secrets["Secret Manager (PURURUPA_SECRETS_JSON)"]
  end

  subgraph Worker["प्राइवेट Python वर्कर (worker/)"]
    FastAPI["FastAPI + FFmpeg + pypdf + python-docx + Pillow"]
    Extract["POST /extract (लाइव कॉन्ट्रैक्ट)"]
    Jobs["POST /jobs/dispatch (Phase 2 गेटेड)"]
  end

  subgraph Data["Firebase डेटा स्तर"]
    FS["Cloud Firestore (metadata, jobs, consentHistory)"]
    CS["Cloud Storage (users/<uid>/projects/<id>/*)"]
  end

  Web --> API
  Android --> API
  iOS --> API
  Clients --> OIDC
  API --> Secrets
  API --> FS
  API --> CS
  API -->|"प्राइवेट HTTP / IAM ID Token"| FastAPI
  FastAPI --> Extract
  FastAPI --> Jobs
```

---

## 2. Python वर्कर चलाने के दो विकल्प (एक ही Docker इमेज)

| विकल्प | कब चुनें | लागत व नियंत्रण |
| --- | --- | --- |
| **Compute Engine (Serverful — `worker/docker-compose.yml`)** | जब समर्पित VPS जैसा हमेशा चालू सर्वर चाहिए | पूरा OS/कंटेनर नियंत्रण; `127.0.0.1:8080`, `read_only`, `no-new-privileges` |
| **Cloud Run (Managed)** | जब OS पैचिंग व मैनेजमेंट का झंझट नहीं चाहिए | `--min-instances 0` पर निष्क्रिय खर्च ₹0; `--min-instances 1` पर always-warm |

---

## 3. मल्टी-फ़ॉर्मेट एक्सट्रैक्शन से AI एजेंट पाइपलाइन

1. उपयोगकर्ता लॉगिन के बाद **Web** या **Flutter ऐप** से फ़ाइल अपलोड करता है।
2. App Hosting का `POST /api/worker/extract`:
   - `oauth_session` सत्यापित करता है (बिना लॉगिन **`HTTP 401`**)।
   - फ़ाइल का आकार (`<= 50 MB`) जाँचता है।
   - प्राइवेट Python वर्कर के `POST /extract` पर भेजता है (`PURURUPA_WORKER_URL` सेट न होने पर ईमानदारी से `HTTP 503 WORKER_NOT_CONFIGURED`)।
3. Python वर्कर (`worker/extractors.py`) फ़ाइल का प्रकार पहचानकर संरचित JSON लौटाता है:
   - `kind`: `video` | `audio` | `image` | `pdf` | `docx` | `document`
   - `metadata`: आकार, पृष्ठ संख्या, रिज़ॉल्यूशन, अवधि, कोडेक आदि
   - `text`: निकाला गया स्वच्छ टेक्स्ट (अधिकतम 100,000 अक्षर)
   - `chunks`: AI एजेंट के लिए सीमित overlap chunks (`1200` अक्षर, `150` overlap)
   - `ready_for_agent`: `true`

---

## 4. सुरक्षा व लागत नियम (`RULES/PROJECT_RULES.md`)

- **अनिवार्य लॉगिन:** किसी भी `/api/ai/*`, `/api/db/sync`, या `/api/worker/*` रूट पर बिना सत्र के पहुँच `401` पर अवरुद्ध।
- **वॉइस क्लोनिंग सुरक्षा:** `voice_consent_confirmed: true` और गैर-प्रतिरूपण पुष्टि के बिना जॉब `HTTP 400` पर अस्वीकृत।
- **लागत सीमा:** `PURURUPA_ENABLE_PAID_AI_MODELS=false` और `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` डिफ़ॉल्ट रूप से बंद; डायरेक्टर के स्पष्ट अनुमोदन के बिना कोई सशुल्क वीडियो/वॉइस मॉडल चालू नहीं होगा।
- **एकल सीक्रेट बंडल:** `PURURUPA_SECRETS_JSON` केवल App Hosting रनटाइम को उपलब्ध रहेगा; मोबाइल ऐप में कोई API कुंजी नहीं रखी जाएगी।

---

## 5. Flutter मोबाइल ऐप मॉड्यूल संरचना (`mobile/flutter/lib/`)

- `config/app_config.dart` — Backend URL और OAuth PKCE (`nasven_pururupa_mobile`)
- `theme/app_theme.dart` — Material 3 लाइट/डार्क थीम (`#1E3A5F` नेवी, `#38BDF8` स्काई)
- `models/extraction_result.dart` — Python वर्कर के `/extract` JSON के लिए टाइप्ड मॉडल्स
- `services/pururupa_api.dart` — Bearer टोकन आधारित REST + multipart एक्सट्रैक्शन क्लाइंट
- `screens/home_screen.dart` — डैशबोर्ड, त्वरित शॉर्टकट्स और वास्तविक स्थिति कार्ड्स
- `screens/extraction_hub_screen.dart` — वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ एक्सट्रैक्शन हब
- `main.dart` — अनिवार्य Login Gate और 5-टैब नेविगेशन शेल (`होम`, `एक्सट्रैक्ट`, `वीडियो`, `आवाज़`, `जॉब्स`)

---

## 6. चरणबद्ध रोलआउट रोडमैप

| चरण | स्थिति | मुख्य कार्य |
| --- | --- | --- |
| **Phase 1** | लाइव (`nasven-pururupa`) | Web/PWA स्टूडियो, OIDC कॉन्फ़िग, `PURURUPA_SECRETS_JSON`, AI Assist/TTS/Transcribe |
| **Phase 1.5** | PR तैयार (`#9`, `#10`) | अनिवार्य Login Gate, `/api/worker/extract` ब्रिज, Python वर्कर, Flutter मॉड्यूलर ढाँचा |
| **Phase 2** | अनुमोदन आवश्यक | Compute Engine / Cloud Run वर्कर लाइव करना, FFmpeg रेंडरिंग, AI वीडियो निर्माण, सहमति-आधारित वॉइस क्लोनिंग |
| **Phase 3** | भविष्य | Android Play Store और iOS App Store (`com.nasven.pururupa`) लॉन्च, TestFlight सत्यापन |
