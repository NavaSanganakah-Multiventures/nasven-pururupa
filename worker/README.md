# NASVEN Pururupa — Python Media, Document & AI Agent Worker (`worker/`)

यह Python FastAPI वर्कर वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ एक्सट्रैक्शन (`/extract`), FFmpeg रेंडरिंग और भविष्य के AI वीडियो/वॉइस क्लोनिंग जॉब्स को संभालता है।

## चलाने के 2 विकल्प (एक ही Docker इमेज)

### 1. Serverful / Always-On (Google Cloud Compute Engine / VPS)
`worker/docker-compose.yml` का उपयोग करके समर्पित VM पर हमेशा चालू रखें:
```bash
cd worker
docker compose up -d --build
```
*(यह `127.0.0.1:8080` पर non-root कंटेनर में `read_only` और `no-new-privileges` सुरक्षा के साथ चलता है।)*

### 2. Managed Cloud Run (अनुशंसित: `us-central1`, Scale-to-Zero)
```bash
gcloud run deploy nasven-pururupa-worker \
  --source ./worker \
  --region us-central1 \
  --project nasven-pururupa \
  --no-allow-unauthenticated \
  --min-instances 0 \
  --max-instances 2 \
  --cpu 1 \
  --memory 1Gi \
  --timeout 300 \
  --set-env-vars "PURURUPA_ENABLE_PAID_WORKER_MODELS=false"
```
*(डिफ़ॉल्ट `--min-instances 0` रखने पर जब कोई अनुरोध नहीं चल रहा हो तो निष्क्रिय लागत **₹0** होती है; भारी FFmpeg वीडियो कार्य के लिए `--cpu 2 --memory 2Gi` चुन सकते हैं। `us-central1` और `asia-south1` दोनों Tier 1 क्षेत्र हैं। डिप्लॉय के बाद App Hosting के `apphosting.yaml` में `PURURUPA_WORKER_URL` और `PURURUPA_WORKER_USE_IAM_TOKEN: "true"` जोड़ें तथा App Hosting सर्विस अकाउंट को `roles/run.invoker` अनुमति दें। GitHub से एक-क्लिक डिप्लॉय के लिए [`.github/workflows/worker-deploy.yml`](../.github/workflows/worker-deploy.yml) उपलब्ध है।)*

## Cloud Run सीमाएँ और क्षेत्र (Region) मूल्य-निर्धारण नोट
- **HTTP/1 अनुरोध सीमा (32 MiB):** Cloud Run पर HTTP/1 अनुरोध पेलोड की अधिकतम सीमा **32 MiB** है। इसलिए `/extract` पर सीधा multipart अपलोड **30 MiB** (`MAX_DIRECT_UPLOAD_BYTES = 30 * 1024 * 1024`) पर सीमित है ताकि हेडर ओवरहेड के लिए सुरक्षित मार्जिन रहे। 30–50 MB की फ़ाइलें Phase 2 में Firebase Storage (`storage_path`) से सीधे प्रोसेस होंगी।
- **अनुरोध टाइमआउट:** डिफ़ॉल्ट **5 मिनट (300 सेकंड)**, और Cloud Run सेवाओं के लिए अधिकतम **60 मिनट (3600 सेकंड)** तक कॉन्फ़िगर किया जा सकता है।
- **Tier 1 बनाम Tier 2 Free Tier:** Google Cloud Run का मासिक Free Tier छूट (180,000 vCPU-सेकंड, 360,000 GiB-सेकंड, 2M अनुरोध; request-based billing) **Tier 1** मूल्य के आधार पर खर्च-आधारित छूट के रूप में लागू होता है। `asia-south1` (मुंबई) और `us-central1` **Tier 1** क्षेत्र हैं, जबकि **`asia-southeast1` (सिंगापुर)** और `asia-south2` (दिल्ली) **Tier 2** क्षेत्र हैं — इसलिए `asia-southeast1` में समान Free Tier छूट से कम vCPU/GiB-सेकंड कवर होते हैं।
- **निष्क्रिय लागत:** `--min-instances 0` (request-based billing) के साथ कोई ट्रैफ़िक न होने पर **₹0** निष्क्रिय शुल्क।

## समर्थित एंडपॉइंट्स
- `GET /health` — सर्वर व `ffmpeg`/`ffprobe` स्थिति जाँच।
- `GET /capabilities` — वास्तविक व Phase 2 क्षमताओं की सूची (`max_direct_upload_bytes` और `cloud_run_http1_limit_note` सहित)।
- `POST /extract` — 30 MiB तक की multipart फ़ाइल से संरचित JSON (`kind`, `metadata`, `text`, `chunks`, `ready_for_agent`) निकालता है:
  - **वीडियो / ऑडियो:** `ffprobe` मेटाडेटा (`mp4`, `mov`, `webm`, `mp3`, `wav`, `m4a`, `ogg`, `flac`) तथा भविष्य की STT पाइपलाइन के लिए सुरक्षित `extract_audio_snippet_wav` हेल्पर (`-ac 1 -ar 16000`, अधिकतम 60s, `shell=False`)
  - **इमेज:** आकार, प्रारूप व मोड (`png`, `jpg`, `webp`, `gif`, `tiff`)
  - **PDF:** पृष्ठ संख्या व टेक्स्ट (`pypdf`)
  - **दस्तावेज़:** `.docx`, `.txt`, `.md`, `.csv`, `.json`, `.srt`, `.vtt`
- `POST /jobs/dispatch` — जॉब सत्यापन (`users/<owner_id>/` पथ जाँच व `..` ट्रैवरसल अवरोध, `voice_clone` के लिए अनिवार्य सहमति और `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` लागत गेट)।

## यूनिट टेस्ट चलाएँ
```bash
python3 -m py_compile worker/*.py
PYTHONPATH=worker python3 -m unittest discover -s worker -p 'test_*.py' -v
```
*(HTTP `TestClient` टेस्ट `fastapi` + `httpx` उपलब्ध होने पर चलते हैं; केवल stdlib वाले CI में `test_api.py` सुरक्षित रूप से स्किप हो जाता है और `test_extractors.py` चलता है।)*
