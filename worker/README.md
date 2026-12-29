# NASVEN Pururupa — Python Cloud Run Worker (`worker/`)

यह फ़ोल्डर वीडियो रेंडरिंग (FFmpeg), AI वीडियो निर्माण और सहमति-आधारित वॉइस क्लोनिंग के लिए **प्राइवेट Python Cloud Run वर्कर** का ब्लूप्रिंट है।

## Firebase App Hosting से सुरक्षित व मुफ़्त कनेक्शन
- App Hosting (Next.js API रूट) सीधे इस प्राइवेट Cloud Run सर्विस को **Google Cloud IAM ID Token** से कॉल करेगा — कोई अतिरिक्त लागत या पब्लिक API एक्सपोज़र नहीं।
- **`--no-allow-unauthenticated`** रखें ताकि कोई बाहरी व्यक्ति इसे सीधे कॉल न कर सके।
- **`--min-instances=0`** रखें ताकि कोई काम न होने पर बिल **₹0** रहे।

## भविष्य में डिप्लॉय करने का कमांड (डायरेक्टर अनुमोदन के बाद)
```bash
gcloud run deploy nasven-pururupa-worker \
  --source ./worker \
  --region asia-southeast1 \
  --project nasven-pururupa \
  --no-allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --cpu 2 \
  --memory 2Gi \
  --timeout 300
```

## सुरक्षा नियम (`RULES/PROJECT_RULES.md`)
- `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` डिफ़ॉल्ट रूप से बंद है।
- `voice_clone` के लिए `voice_consent_confirmed: true` अनिवार्य है।
- `input_storage_path` केवल `users/<owner_id>/` के अंदर ही अनुमत है।
