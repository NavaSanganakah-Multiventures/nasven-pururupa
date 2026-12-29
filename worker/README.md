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

### 2. Managed Cloud Run (Always-Warm या Scale-to-Zero)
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
*(हमेशा warm रखने के लिए `--min-instances 1` कर सकते हैं — बिना सर्वर मैनेजमेंट के लगातार चालू रहेगा, पर न्यूनतम निष्क्रिय शुल्क लगेगा।)*

## समर्थित एंडपॉइंट्स
- `GET /health` — सर्वर व `ffmpeg`/`ffprobe` स्थिति जाँच।
- `GET /capabilities` — वास्तविक व Phase 2 क्षमताओं की सूची।
- `POST /extract` — multipart फ़ाइल से संरचित JSON (`kind`, `metadata`, `text`, `chunks`, `ready_for_agent`) निकालता है:
  - **वीडियो / ऑडियो:** `ffprobe` मेटाडेटा (`mp4`, `mov`, `webm`, `mp3`, `wav`, `m4a`, `ogg`, `flac`)
  - **इमेज:** आकार, प्रारूप व मोड (`png`, `jpg`, `webp`, `gif`, `tiff`)
  - **PDF:** पृष्ठ संख्या व टेक्स्ट (`pypdf`)
  - **दस्तावेज़:** `.docx`, `.txt`, `.md`, `.csv`, `.json`, `.srt`, `.vtt`
- `POST /jobs/dispatch` — जॉब सत्यापन (`users/<owner_id>/` पथ जाँच, `voice_clone` के लिए अनिवार्य सहमति और `PURURUPA_ENABLE_PAID_WORKER_MODELS=false` लागत गेट)।

## यूनिट टेस्ट चलाएँ
```bash
python3 -m unittest discover -s worker -p 'test_*.py' -v
```
