# मैन्युअल ₹1 स्टार्टर ऑफर व कूपन सक्रियण रनबुक

> **महत्वपूर्ण सुरक्षा लॉक:** `₹1` स्टार्टर ऑफर (`15` बोनस मिनट = **`900,000 ms`**) और सभी कूपन कोड **डिफ़ॉल्ट रूप से बंद (`enabled: false`)** हैं। यह कभी भी स्वतः चालू नहीं होते।

## ब्लूप्रिंट (कोड में सुरक्षित — `lib/wallet-offers.ts`)

| फ़ील्ड | मान |
|---|---|
| ऑफर ID | `starter-1inr-15min-v1` |
| URL स्लग | `starter-1-rupee-15-min` |
| देय राशि | `100` पैसे (`₹1.00`) |
| बोनस कंप्यूट | `15` मिनट = `900,000 ms` |
| सीमा | प्रति सत्यापित NASVEN Account केवल **1 बार** (`oncePerVerifiedAccount: true`) |
| डिफ़ॉल्ट स्थिति | **`enabled: false`** (मैन्युअल अनुमोदन तक बंद) |

## बाद में मैन्युअल रूप से कैसे चालू करें

1. **Razorpay लाइव कुंजियाँ जोड़ें** (`nasven` प्रोजेक्ट के केंद्रीय सिंगल-JSON Secret `PURURUPA_SECRETS_JSON` में):
   - `RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
   - `RAZORPAY_WEBHOOK_SECRET`
   *(इन्हें कभी Git या क्लाइंट `.env` में न डालें।)*
2. **फ़ीचर फ़्लैग अपडेट करें** (Secret Manager / App Hosting एनवायरनमेंट में):
   - `PURURUPA_ENABLE_OFFERS="true"`
   - `PURURUPA_ENABLE_COUPONS="true"` *(यदि कूपन कोड भी चालू करना हों)*
3. **Firestore में ऑफर डॉक्यूमेंट जोड़ें/अपडेट करें:**
   - कलेक्शन: `billing_offers/starter-1inr-15min-v1`
   - फ़ील्ड्स:
     - `enabled: true`
     - `startsAt`: ISO-8601 UTC समय (उदा. `2027-01-15T00:00:00Z`)
     - `endsAt`: समाप्ति समय (उदा. `2027-01-22T23:59:59Z`) — **हमेशा सीमित समय रखें!**
     - `maxRedemptions`: अधिकतम उपयोग सीमा (उदा. `500`)
     - `oncePerVerifiedAccount: true`
4. **तुरंत बंद (Kill Switch):**
   - `billing_offers/starter-1inr-15min-v1` में `enabled: false` सेट करें या `PURURUPA_ENABLE_OFFERS="false"` कर दें।

## सत्यापन API
- `GET /api/v1/offers/active` — लॉग-इन यूज़र को केवल सक्रिय, गैर-समाप्त ऑफर दिखाता है।
- `GET /api/v1/wallet/summary` — सटीक मिलीसेकंड (`ms`) बैलेंस व मोड।
