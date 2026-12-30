# टाइम-आधारित (Compute-Hour) AI बिलिंग विनिर्देश — NASVEN Pururupa

> **स्थिति:** **Shadow Metering नींव तैयार (`₹0 / $0` चार्ज)** — `lib/compute-billing.ts` व read-only `/api/billing/*` APIs लागू हैं; लाइव वर्कर/AI रूट्स पर स्वतः `usage_sessions` रिकॉर्डिंग हुक अगले PR में जुड़ेंगे। सभी सशुल्क/GPU मॉडल अभी `enabled: false` हैं।  
> **संदर्भ:** `lib/compute-billing.ts`, `GET /api/billing/models`, `GET /api/billing/usage`

---

## 1. सिद्धांत: Token-Based नहीं, Time-Based (Compute-Hour) बिलिंग
NASVEN Pururupa में AI और मीडिया प्रोसेसिंग की कीमत **जटिल टोकन गिनती** के बजाय **सक्रिय कंप्यूट समय (Active Compute Time)** पर आधारित है:
- यूज़र को मॉडल के अनुसार साफ़ **प्रति-घंटे दर (`hourlyRateInr` / `hourlyRateUsd`)** दिखाई जाती है।
- बिलिंग **प्रति-सेकंड सटीकता (`Math.ceil(activeDurationMs / 1000)`)** से होती है, जो `minBillableSeconds` और `maxJobSeconds` के बीच सीमित (clamped) रहती है।
- **केवल सक्रिय सर्वर निष्पादन समय** मापा जाता है — कतार (queue) में इंतज़ार, पेज खुले रहने, या विफल/रद्द जॉब (`failed` / `5xx` / `cancelled`) का **₹0 शुल्क** है।

---

## 2. अपस्ट्रीम लागत सुरक्षा गार्डरेल (Mandatory Guardrails)
1. **Concurrency-Weighted Billing:** एक साथ `N` समानांतर जॉब चलने पर बिलिंग `N × सक्रिय सेकंड` होती है।
2. **Model-Wise Rate Tiers:** हल्के CPU/API मॉडल और भारी GPU वीडियो/वॉइस मॉडल के अलग प्रति-घंटे दर हैं।
3. **Internal Fair-Use Limits:** हर मॉडल पर `maxConcurrencyPerUser` और `maxJobSeconds` सीमा लागू होती है ताकि बाहरी API बिल नियंत्रित रहे।
4. **Server-Side Timestamps Only:** क्लाइंट द्वारा भेजे गए `duration` पर कभी भरोसा नहीं किया जाएगा; केवल सर्वर `startedAt` / `endedAt` मान्य हैं।
5. **Immutable Rate Snapshot:** जॉब शुरू होने पर उस समय का `hourlyRate` `usage_sessions` रिकॉर्ड में लॉक हो जाता है।

---

## 3. रोलआउट चरण
- **चरण 1 — Shadow Metering (वर्तमान):** `billingMode: "shadow"` — केवल वास्तविक उपयोग सेकंड और मॉडल दरें पढ़ी/रिकॉर्ड की जाती हैं; `billedAmountInr` और `billedAmountUsd` हमेशा **`0`** रहते हैं।
- **चरण 2 — Compute Credits Wallet (अनुमोदन आवश्यक):** Firestore `runTransaction()` द्वारा परमाणु **Reserve → Execute → Settle / Refund** लेज़र और पेमेंट गेटवे एकीकरण।
- **चरण 3 — Live GPU/Paid Models (डायरेक्टर की लिखित मंज़ूरी के बाद):** `voice-clone-l4-v1` (वक्ता सहमति अनिवार्य) और `video-gen-gpu-v1` (`--min-instances 0`, `us-central1`) को सक्रिय करना।

---

## 4. प्रारंभिक मॉडल रेट कार्ड (`lib/compute-billing.ts` से सिंक्रनाइज़)
*(सशुल्क दरें केवल ड्राफ़्ट अनुमान हैं — अंतिम मूल्य डायरेक्टर द्वारा लाइव होने से पहले तय किए जाएँगे)*

| `modelId` | अपस्ट्रीम प्रकार | ड्राफ़्ट दर (INR/घंटा) | न्यूनतम / अधिकतम अवधि | स्थिति |
| --- | --- | --- | --- | --- |
| `extract-cpu-v1` | `cloud_run_cpu` | ₹0 (कोटा के अंदर) | 5 सेकंड / 5 मिनट | सक्रिय (shadow) |
| `assist-fast-v1` | `external_api` | ₹0 (shadow) | 10 सेकंड / 2 मिनट | सक्रिय (shadow) |
| `audio-transcribe-v1` | `external_api` | ₹0 (shadow) | 15 सेकंड / 10 मिनट | निष्क्रिय (अनुमोदन आवश्यक) |
| `voice-clone-l4-v1` | `cloud_run_gpu` | ₹120/घंटा (\$1.40) *draft* | 30 सेकंड / 10 मिनट | निष्क्रिय (सहमति + अनुमोदन आवश्यक) |
| `video-gen-gpu-v1` | `cloud_run_gpu` | ₹150/घंटा (\$1.75) *draft* | 30 सेकंड / 15 मिनट | निष्क्रिय (अनुमोदन आवश्यक) |
