# वैदिक ज्योतिष Studio — Product Design

> स्थिति: संस्थापक दिशा के अनुसार design; slice-1 (templates + paid assist,
> PR #32), slice-2 (Chat ज्योतिष skills + Dashboard hub, PR #33) और
> slice-3 (project templateId persistence + Approval Queue v1) और
> slice-4 v1 (FFmpeg MP4 render + job records) लागू।
> संबंधित: `docs/JYOTISH_CONTENT_ENGINE.md` (templates, paid gate, ops checklist),
> GitHub Issue #31।

## 1. ध्येय और सीमाएँ

Pururupa **ज्योतिष और वैदिक विज्ञान सामग्री** का paid-only studio है —
सामान्य मीडिया SaaS नहीं।

- **दर्शक:** `nasven-system` से website/subdomain लेने वाले ज्योतिषी
  (सशुल्क add-on) और संस्थापक की अपनी सामग्री टीम। Free plan नहीं।
- **मुख्य कार्य:** शास्त्रीय स्रोत-आधारित script → voiceover → subtitle →
  9:16 reel package → संस्थापक अनुमोदन → manual publish package।
- **Pururupa में नहीं:** कुंडली/पंचांग गणना (वह `nasven-system` का कार्य
  है — यहाँ केवल स्रोतगत presentation), भुगतान/wallet (एक ही ledger
  `nasven-system` में), व्यक्तिगत निश्चित भविष्यवाणी, चिकित्सा/निवेश
  सलाह, बिना अनुमोदन social publishing, AI video/voice clone (अभी)।

## 2. वैदिक विज्ञान — छह सामग्री स्तंभ

| स्तंभ | विषय | टेम्पलेट | स्रोत-नियम | दावा-सीमा की आत्मा |
|---|---|---|---|---|
| ज्योतिष मूलतत्त्व | ग्रह, भाव, राशि, नक्षत्र परिचय | ग्रह-भाव शिक्षा | ग्रंथ/अध्याय संदर्भ अनिवार्य | निश्चित भविष्यवाणी नहीं; शैक्षणिक प्रवृत्ति |
| पंचांग विज्ञान | तिथि, वार, नक्षत्र, योग, करण, मुहूर्त, राहुकाल | दैनिक पंचांग | दिनांक+स्थान सहित पंचांग स्रोत; गणना गढ़ना वर्जित | मत/स्थान भिन्नता स्पष्ट करें |
| काल व खगोल | सूर्य-चन्द्र गति, अयनांश, ऋतु, संवत्सर | (पंचांग/शिक्षा में समाहित; स्वतंत्र template भविष्य में) | स्रोतगत मान ही लिखें | खगोलीय तथ्य और ज्योतिष-व्याख्या अलग रखें |
| शास्त्र अध्ययन | ग्रंथ-श्लोक, शब्दार्थ, भावार्थ | ग्रंथ-श्लोक व्याख्या | मूल श्लोक अनिवार्य (ग्रंथ+अध्याय+संख्या) | पाठ न बदलें; आधुनिक टीका नकल नहीं |
| दैनिक प्रयोग | त्योहार, व्रत-तिथि, मुहूर्त-प्रसंग | तिथि-त्योहार | तिथि-निर्णय स्रोत (वर्ष+स्थान) | मतभेद संभव — एकमात्र सत्य दावा नहीं |
| प्रश्नोत्तर | सामान्य जिज्ञासाएँ | प्रश्न-उत्तर reel | उत्तर का शास्त्रीय आधार | व्यक्तिगत स्वास्थ्य/विवाह/धन पर निश्चित उत्तर नहीं |

हर सामग्री पर सार्वभौम नियम: स्रोत में न हो तो "स्रोत में उपलब्ध नहीं"
कहें; अनिश्चित बात अनिश्चित ही रहे; अंत में educational disclaimer।

## 3. सूचना वास्तुकला (Navigation)

```
Login (NASVEN OIDC, paid gate server-side)
├── Dashboard — वैदिक ज्योतिष Studio Hub (templates, projects, sync स्थिति)
├── Chat Studio — ज्योतिष skills सबसे पहले, सामान्य tools बाद में
│     ├── /jyotish-grah      ग्रह-भाव शिक्षा
│     ├── /jyotish-panchang  दैनिक पंचांग
│     ├── /jyotish-tithi     तिथि-त्योहार
│     ├── /jyotish-shlok     ग्रंथ-श्लोक व्याख्या
│     ├── /jyotish-prashn    प्रश्न-उत्तर reel
│     └── सहायक: /script /titles /subtitles /edit-plan /extract /tts /transcribe
├── AI Tools — वही ज्योतिष प्रवाह विस्तृत रूप में (template + स्रोत + ड्राफ़्ट सूचना)
├── Studio Editor — मौजूदा project में media/edit/subtitle संपादन
├── Jobs / Account — स्थिति व खाता
└── (भविष्य) Approval Queue · Export Package · Content Calendar
```

सामान्य skills ग़ायब नहीं होतीं — वे ज्योतिष workflow के **उपकरण**
(extract = स्रोत सामग्री निकालना, TTS = voiceover, transcribe = कैप्शन)
के रूप में रहती हैं, पहचान ज्योतिष ही रहती है।

## 4. Screen Design

### 4.1 Dashboard — ज्योतिष Hub (लागू)

- Hero पट्टी: "वैदिक ज्योतिष स्टूडियो", paid-only badge, सिद्धांत-पंक्ति
  (स्रोत अनिवार्य · दावा-सीमा सहित ड्राफ़्ट · अनुमोदन बिना प्रकाशन नहीं)।
- पाँच template कार्ड: शीर्षक, उद्देश्य, अवधि + 9:16 प्रारूप, CTA
  "स्क्रिप्ट बनाएँ" → Chat studio उसी ज्योतिष skill के साथ खुलता है।
- नीचे मौजूदा projects library और quick tools यथावत।

### 4.2 Chat Studio — ज्योतिष Mode (लागू)

- Skills सूची में ज्योतिष skills सबसे पहले (warm amber/orange palette),
  default active skill = पहला ज्योतिष skill।
- Composer में ज्योतिष skill पर **शास्त्रीय स्रोत block** दिखता है:
  अनिवार्य इनपुट (server पर न्यूनतम लंबाई जाँच), template की
  स्रोत-अपेक्षा और दावा-सीमा वहीं पढ़ी जा सकती है।
- स्रोत/विषय रिक्त हो तो send रुकेगा और कारण संदेश दिखेगा।
- उत्तर के अंत में दावा-सीमा, "ड्राफ़्ट — संस्थापक अनुमोदन आवश्यक"
  चेतावनी सहित जुड़ती है। Retry में स्रोत payload सुरक्षित रहता है।

### 4.3 AI Tools — Jyotish Mode (लागू, slice-1)

- सहायता प्रकार में "ज्योतिष स्क्रिप्ट (टेम्पलेट)": template चुनाव,
  स्रोत इनपुट, परिणाम के नीचे amber दावा-सीमा सूचना
  (`role="status"` सहित)।

### 4.4 Approval Queue (v1 लागू — Dashboard कतार + Studio panel)

Slice-3 में Dashboard पर अनुमोदन कतार (केवल ज्योतिष projects, लंबित पहले)
और Studio के ज्योतिष tab में template/स्रोत/टिप्पणी/स्थिति नियंत्रण लागू है।
MP4 preview render के बाद जुड़ेगा।

- कार्ड प्रति ड्राफ़्ट: template, स्रोत उद्धरण, script preview,
  दावा-सीमा, mp4 preview (render के बाद), [स्वीकृत करें] [सुधार हेतु लौटाएँ]।
- बिना `approved` स्थिति के export/publish package नहीं बनेगा।

### 4.5 Export Package (भविष्य की screen spec)

- MP4 (9:16) + caption + hashtags + स्रोत-टिप्पणी एक साथ download।
- Manual publish: उपयोगकर्ता स्वयं upload करे; platform पर सीधा
  auto-publish इस design में नहीं।

## 5. End-to-end Content Workflow

1. **Brief** — विषय/स्रोत `nasven-system` brief या उपयोगकर्ता इनपुट से।
2. **Template + स्रोत** — Hub/Chat से template चुनें, शास्त्रीय स्रोत दें।
3. **Script ड्राफ़्ट** — अनुभाग-क्रम में, दावा-सीमा सहित (paid assist)।
4. **Voiceover + Subtitle** — TTS (सहमति सहित) और subtitle cues
   उसी script से; transcribe से पुनः जाँच संभव।
5. **Media + Render** — project में media जोड़ें; durable job से
   FFmpeg 9:16 MP4 (Cloud Tasks + Cloud Run worker — भविष्य)।
6. **अनुमोदन** — preview देखकर संस्थापक स्वीकृत/अस्वीकृत।
7. **Export** — MP4 + caption/hashtag package; manual publish।

हर चरण पर paid gate और usage recording लागू रहेगी।

## 6. Data Model

वर्तमान (लागू):

- `JyotishTemplate` (`lib/jyotish-templates.ts`): id, शीर्षक hi/en,
  उद्देश्य, स्रोत-अपेक्षा, अनुभाग, अवधि, दावा-सीमा, hashtags,
  `approvalStatus`।
- `PururupaSkill.jyotishTemplateId` (`lib/skills.ts`): skill ↔ template
  बंधन registry से स्वतः; परीक्षण में sync सत्यापित।
- Assist payload: `jyotishTemplateId` + `sourceCitation`;
  response: `approvalStatus`, `claimBoundaryHi`।

योजनाबद्ध (Firestore नियम/structure/blueprint sync सहित एक साथ):

- ✅ Project पर `jyotishTemplateId` + `jyotishSourceCitation` +
  `approvalStatus`/`approvalNote`/`approvedAt` (slice-3 लागू) —
  sanitizer, `firestore.rules`, `firebase-blueprint.json`,
  `database/firestore.structure.json`, repository और sync route —
  सभी एक साथ sync; अमान्य template id खाली हो जाता है, template हो
  तो स्थिति डिफ़ॉल्ट `draft`, `approvedAt` केवल स्वीकृत स्थिति में।
- Approval record: project/template, source, status, reviewer, निर्णय-टिप्पणी, समय —
  v1 में यही project-क्षेत्रों में है; अलग audit entity RBAC के साथ आएगी।
- 🟡 Render job (v1 लागू): owner, kind `render_mp4`, idempotency key,
  attempt, heartbeat, cost reservation, shadow usage metering; output
  path helper तैयार है — Cloud Tasks durable queue + GCS upload शेष।

## 7. Paid-only Integration

- Gate: `lib/paid-access.ts` — assist/TTS/transcribe/extraction पर
  allowlist अथवा nasven-system `pururupa_studio` entitlement।
- `shadow → enforce` ops क्रम `docs/JYOTISH_CONTENT_ENGINE.md` में।
- Wallet reserve/settle/refund का अनुबंध nasven-system के साथ बाद में;
  तब तक shadow metering से उपयोग मापा जाएगा, कोई free असीमित उपयोग नहीं।

## 8. Roadmap Slices

1. ✅ Templates + स्रोत/दावा-सीमा + paid assist + gate (PR #32)
2. ✅ यह design + Chat ज्योतिष skills + Dashboard hub
3. ✅ Project templateId persistence + Approval Queue v1 (draft→pending→approved/rejected)
4. 🟡 MP4 render v1 लागू (FFmpeg sync worker + job records); durable queue (Cloud Tasks) + Cloud Storage output शेष
5. ⏳ Caption/hashtag export package + nasven-system brief/wallet अनुबंध
6. ⏳ Paid beta launch: pricing page, beta allowlist ops, live सत्यापन

## 9. स्वीकृति परीक्षण (design के लिए)

- [ ] Studio खुलते ही ज्योतिष पहचान स्पष्ट हो (hub + पहली skills)।
- [ ] हर ज्योतिष skill पर स्रोत अनिवार्य; बिना स्रोत script न बने।
- [ ] हर ड्राफ़्ट पर दावा-सीमा और अनुमोदन-स्थिति दिखे।
- [ ] सामान्य tools ज्योतिष workflow के सहायक के रूप में मिलें।
- [ ] Paid gate enforce में गैर-भुगतान खाता AI कार्य न कर सके।
- [ ] कोई screen भविष्यवाणी-गारंटी, चिकित्सा/निवेश सलाह या
      बिना अनुमोदन प्रकाशन का मार्ग न दे।
