# टाइम-आधारित (Compute-Hour) AI बिलिंग विनिर्देश — NASVEN Pururupa

> **स्थिति:** **Shadow Metering सक्रिय (`₹0 / $0` चार्ज)** — `lib/compute-billing.ts`, लाइव कैश्ड FX फ़ेचर (`lib/fx-rate.ts`), `recordShadowUsageSession` (`lib/usage-recorder.ts`), और `/api/worker/extract` पर स्वतः shadow रिकॉर्डिंग हुक लागू हैं। सभी सशुल्क/GPU मॉडल अभी `enabled: false` हैं।  
> **संदर्भ:** `lib/compute-billing.ts`, `lib/fx-rate.ts`, `lib/usage-recorder.ts`, `GET /api/billing/models`, `GET /api/billing/usage`

---

## 1. सिद्धांत: 3 सेकंड न्यूनतम + सटीक मिलीसेकंड (`ms`) व दोनों मुद्राएँ (USD / INR)
NASVEN Pururupa में AI और मीडिया प्रोसेसिंग की कीमत **जटिल टोकन गिनती** के बजाय **सक्रिय कंप्यूट समय (Active Compute Time)** पर आधारित है:
- **दोनों मुद्राएँ (`USD` + `INR`) लाइव एक्सचेंज रेट स्नैपशॉट के साथ:** आधार दर `hourlyRateUsd` है; प्रत्येक जॉब शुरू होते समय **लाइव `USD → INR` एक्सचेंज रेट** `fxSnapshot` (`usdToInr`, `source`, `fetchedAt`) के रूप में लॉक होता है।
- **न्यूनतम व सटीक गणना:** प्रत्येक पूर्ण (`completed`) जॉब पर **न्यूनतम 3 सेकंड (`3,000 ms`)** का शुल्क, और उसके बाद **हर सटीक मिलीसेकंड (`ms`)** की गिनती (कोई पूरा-सेकंड राउंड-अप नुकसान नहीं!), जो `maxJobMs` सीमा के अंदर रहती है।
- **केवल सक्रिय सर्वर निष्पादन समय** मापा जाता है — कतार (queue) में इंतज़ार, पेज खुले रहने, या विफल/रद्द जॉब (`failed` / `5xx` / `cancelled`) का **₹0 / \$0 शुल्क** है।

---

## 2. अपस्ट्रीम लागत सुरक्षा गार्डरेल (Mandatory Guardrails)
1. **Concurrency-Weighted Billing:** एक साथ `N` समानांतर जॉब चलने पर बिलिंग `N × billableMs` होती है।
2. **Model-Wise Rate Tiers:** हल्के CPU/API मॉडल और भारी GPU वीडियो/वॉइस मॉडल के अलग प्रति-घंटे दर हैं।
3. **Internal Fair-Use Limits:** हर मॉडल पर `maxConcurrencyPerUser` और `maxJobMs` सीमा लागू होती है ताकि बाहरी API बिल नियंत्रित रहे।
4. **Server-Side Timestamps Only:** क्लाइंट द्वारा भेजे गए `duration` पर कभी भरोसा नहीं किया जाएगा; केवल सर्वर `startedAt` / `endedAt` मान्य हैं।
5. **Immutable Rate + FX Snapshot:** जॉब शुरू होने पर उस समय का `hourlyRateUsd`, `hourlyRateInr` और `fxSnapshot` `usage_sessions` रिकॉर्ड में लॉक हो जाते हैं।

---

## 3. रोलआउट चरण
- **चरण 1 — Shadow Metering (वर्तमान):** `billingMode: "shadow"` — केवल वास्तविक `billableMs` और मॉडल दरें पढ़ी/रिकॉर्ड की जाती हैं; `billedAmountInr` और `billedAmountUsd` हमेशा **`0`** रहते हैं।
- **चरण 2 — Live FX फ़ेचर + स्वतः रिकॉर्डिंग हुक + Compute Credits Wallet:** Firestore `runTransaction()` द्वारा परमाणु **Reserve → Execute → Settle / Refund** लेज़र और लाइव USD→INR एक्सचेंज रेट कैशिंग।
- **चरण 3 — Live GPU/Paid Models (डायरेक्टर की लिखित मंज़ूरी के बाद):** `voice-clone-l4-v1` (वक्ता सहमति अनिवार्य) और `video-gen-gpu-v1` (`--min-instances 0`, `us-central1`) को सक्रिय करना।

---

## 4. प्रारंभिक मॉडल रेट कार्ड (`lib/compute-billing.ts` से सिंक्रनाइज़)
*(सशुल्क दरें केवल ड्राफ़्ट अनुमान हैं — अंतिम मूल्य डायरेक्टर द्वारा लाइव होने से पहले तय किए जाएँगे)*

| `modelId` | अपस्ट्रीम प्रकार | आधार दर (USD/घंटा) | न्यूनतम / अधिकतम अवधि | स्थिति |
| --- | --- | --- | --- | --- |
| `extract-cpu-v1` | `cloud_run_cpu` | \$0 (कोटा के अंदर) | 3s (`3,000 ms`) / 5 मिनट | सक्रिय (shadow) |
| `assist-fast-v1` | `external_api` | \$0 (shadow) | 3s (`3,000 ms`) / 2 मिनट | सक्रिय (shadow) |
| `audio-transcribe-v1` | `external_api` | \$0 (shadow) | 3s (`3,000 ms`) / 10 मिनट | निष्क्रिय (अनुमोदन आवश्यक) |
| `voice-clone-l4-v1` | `cloud_run_gpu` | \$1.40/घंटा (*draft*, live FX → INR) | 3s (`3,000 ms`) / 10 मिनट | निष्क्रिय (सहमति + अनुमोदन आवश्यक) |
| `video-gen-gpu-v1` | `cloud_run_gpu` | \$1.75/घंटा (*draft*, live FX → INR) | 3s (`3,000 ms`) / 15 मिनट | निष्क्रिय (अनुमोदन आवश्यक) |
