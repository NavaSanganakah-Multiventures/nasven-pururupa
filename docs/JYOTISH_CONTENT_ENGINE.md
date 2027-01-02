# ज्योतिष सामग्री इंजन — Pururupa (paid-only)

> Roadmap: GitHub Issue #31 (P1)। संस्थापक निर्णय (1 जनवरी 2027):
> Pururupa केवल ज्योतिष सामग्री का studio है और **केवल paid रहेगा —
> free plan किसी के लिए नहीं**। भुगतान `nasven-system` के एक ही
> prepaid wallet से होगा; Pururupa का अलग wallet नहीं बनेगा।
> पूर्ण product design (navigation, screens, workflow, roadmap):
> `docs/JYOTISH_VEDIC_STUDIO_DESIGN.md`।

## टेम्पलेट प्रवाह (इस चरण में लागू)

AI Tools → सहायता → **ज्योतिष स्क्रिप्ट (टेम्पलेट)** चुनने पर:

1. पाँच टेम्पलेटों में से एक चुनें (`lib/jyotish-templates.ts`):
   ग्रह-भाव शिक्षा, दैनिक पंचांग, तिथि-त्योहार, ग्रंथ-श्लोक व्याख्या,
   प्रश्न-उत्तर reel।
2. **शास्त्रीय स्रोत अनिवार्य** है (न्यूनतम 12 अक्षर) — ग्रंथ/अध्याय/श्लोक
   या दिनांक-स्थान सहित पंचांग स्रोत। स्रोत के बिना server 400
   `JYOTISH_SOURCE_REQUIRED` लौटाता है।
3. विषय (prompt) लिखें; server टेम्पलेट के अनुभाग-क्रम, स्रोत को
   verbatim आधार मानकर ("नया स्रोत/श्लोक/तिथि/गणना न गढ़ें"),
   दावा-सीमा और educational disclaimer के साथ script ड्राफ़्ट बनाता है।
4. परिणाम **ड्राफ़्ट** होता है — UI में दावा-सीमा और "संस्थापक अनुमोदन
   के बिना प्रकाशित न करें" सूचना दिखती है। Social publishing
   जानबूझकर नहीं है।
5. **Project persistence + अनुमोदन (slice-3):** Dashboard hub से template
   के साथ प्रोजेक्ट बन सकता है; Studio के ज्योतिष tab में template,
   स्रोत और टिप्पणी सहेजी जाती है, और स्थिति
   draft → pending_approval → approved/rejected आगे बढ़ती है।
   Dashboard की अनुमोदन कतार वही स्थिति दिखाती है। स्रोत कम से कम
   12 अक्षरों के बिना "अनुमोदन हेतु भेजें" अक्षम रहता है।

हर टेम्पलेट में `sourceRequirementHi`, `claimBoundaryHi`, अनुभाग,
अवधि-सीमा, hashtags और `approvalStatus: 'draft'` दर्ज है
(`lib/jyotish-templates.test.ts` में अखंडता जाँच सहित)।

## Paid gate (सभी paid AI routes)

`lib/paid-access.ts` — assist, TTS, transcribe और worker extraction
पर auth के बाद लागू। Image/video generation पहले से
`PURURUPA_ENABLE_PAID_AI_MODELS=false` gate पर है।

पहचान के दो रास्ते (कोई एक पर्याप्त है):

- **Beta allowlist:** env/secret `PURURUPA_PAID_BETA_ALLOWLIST` में
  comma-separated NASVEN `sub` (founder + आमंत्रित paid-beta ज्योतिषी)।
- **Remote entitlement:** `NASVEN_SYSTEM_API_URL` (जैसे
  `https://api.nasven.com`) जुड़ा हो तो server उपयोगकर्ता के access
  token से `GET /api/v1/subscriptions/my-entitlements` कॉल करके
  `pururupa_studio` feature की पुष्टि करता है। Token केवल server-side
  forward होता है; कभी log/return नहीं होता। Database से सीधा
  जुड़ाव कभी नहीं।

Mode — `PURURUPA_PAID_ACCESS_MODE`:

| मान | अर्थ |
|---|---|
| `enforce` | fail-closed: पुष्टि न हो तो HTTP 403 `PAID_PLAN_REQUIRED` |
| `shadow` | कोई रोक नहीं; उपयोग shadow metering में दर्ज |
| (खाली) | allowlist या remote API जुड़ा हो तो `enforce`, वरना `shadow` |

### Deploy से पहले ops checklist (founder-lockout रोकने हेतु)

1. `PURURUPA_SECRETS_JSON` (या env) में founder का NASVEN `sub`
   `PURURUPA_PAID_BETA_ALLOWLIST` में डालें — **सबसे पहले यह कदम**।
2. Paid-beta ज्योतिषियों के subs उसी allowlist में जोड़ें (उन्हें
   योजना बेचने के बाद)।
3. `NASVEN_SYSTEM_API_URL=https://api.nasven.com` सेट करें और
   `nasven-system` catalog में `pururupa_studio` feature add-on
   खरीदारों को grant करना सुनिश्चित करें (वह कार्य nasven-system
   repo में है)।
4. `PURURUPA_PAID_ACCESS_MODE=enforce` करें।
5. गैर-भुगतान खाते से जांचें कि AI कार्य 403 `PAID_PLAN_REQUIRED`
   लौटाएँ, और अपने खाते से सफलता जांचें।
6. Pricing page (`/pricing`) की copy shadow-metering से paid plans
   में बदलें — यह beta launch से पहले आवश्यक है।

## Usage recording

Assist route पर shadow metering (`assist-fast-v1` rate-card entry)
completed/failed दोनों परिणामों पर दर्ज होती है। TTS/transcribe पर
usage recording अभी P0 शेष कार्य है।

## आगे के चरण (अभी नहीं)

- Cloud Storage में owner-scoped media, signed access, lifecycle rules
- Cloud Tasks/Pub/Sub durable render job + FFmpeg 9:16 MP4 (Cloud Run worker)
- Output preview और संस्थापक अनुमोदन workflow (draft → pending → approved)
- Caption/hashtag/manual publish package export
- `nasven-system` wallet reserve/settle/refund अनुबंध
- TTS/transcribe/extract पर rate-limit, concurrency और daily cost cap
