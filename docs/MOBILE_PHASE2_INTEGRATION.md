# Phase 2 मोबाइल एकीकरण विनिर्देश (Flutter ↔ NASVEN System ↔ Pururupa)

> **स्थिति:** डिज़ाइन व तैयारी पूर्ण — **`nasven-system` प्रोडक्शन में अभी कोई बदलाव नहीं किया गया है।**

---

## 1. `nasven-system` में OAuth क्लाइंट पंजीकरण (सुपरएडमिन द्वारा)
मोबाइल ऐप एक **पब्लिक OAuth 2.0 + PKCE (`S256`)** क्लाइंट है (कोई `client_secret` मोबाइल बाइनरी में नहीं रखा जाता):

| फ़ील्ड | मान |
| --- | --- |
| `client_id` | `nasven_pururupa_mobile` |
| `is_public` | `true` |
| `redirect_uris` | `["com.nasven.pururupa://auth/callback"]` |
| `allowed_scopes` | `openid profile email` |
| `grant_types` | `authorization_code` (PKCE `S256` अनिवार्य) |

Android (`mobile/flutter/android/app/src/main/AndroidManifest.xml`) और iOS (`mobile/flutter/ios/Runner/Info.plist`) दोनों में `com.nasven.pururupa://auth/callback` डीप-लिंक पहले से कॉन्फ़िगर है।

---

## 2. सुरक्षित Mobile Bearer-Token → Backend Auth Bridge
अभी वेब ऐप केवल `HttpOnly` `oauth_session` कुकी स्वीकार करता है (`lib/auth-guard.ts`), जबकि Flutter क्लाइंट (`mobile/flutter/lib/services/pururupa_api.dart`) `Authorization: Bearer <token>` भेजता है।

**सुरक्षित समाधान (वेब कुकी CSRF सुरक्षा कमज़ोर किए बिना):**
1. वेब ब्राउज़र अनुरोधों के लिए `isAllowedRequestOrigin` + `HttpOnly` `SameSite=None` कुकी **बिल्कुल अपरिवर्तित** रहेगी।
2. एक अलग सर्वर-साइड सत्यापन पथ जोड़ें जो केवल `Authorization: Bearer <session_token>` मिलने पर:
   - वही **64-hex** प्री-चेक व `scrypt` सत्यापन चलाए,
   - `oauth_sessions` (Firestore) में सक्रिय, गैर-समाप्त (unexpired) मोबाइल सत्र सत्यापित करे,
   - और `Origin` CSRF बाईपास केवल तभी लागू हो जब **कोई सत्र कुकी मौजूद न हो** और वैध मोबाइल `Bearer` सत्र प्रमाणित हो।
3. `POST /api/auth/mobile/exchange` — PKCE `code` + `code_verifier` + `redirect_uri` से सर्वर-साइड टोकन एक्सचेंज कर एक सीमित-अवधि (`expiresAt`) मोबाइल सेशन टोकन जारी करे (जिससे `FlutterSecureStorage` / Keychain में केवल हमारा revoke-able सेशन टोकन रहे)।

---

## 3. मोबाइल एक्सट्रैक्शन (`file_picker`) एकीकरण
1. `mobile/flutter/pubspec.yaml` में `file_picker` जोड़ने के बाद:
   - `ExtractionHubScreen` में वास्तविक फ़ाइल चयन (≤ `30 MiB` सीमा) जोड़ें।
   - चयनित फ़ाइल `PururupaApiClient.extractFile(...)` के ज़रिए `POST /api/worker/extract` को भेजें।
   - प्राप्त `ExtractionResult` (`metadata`, `text`, `chunks`) को स्वच्छ कार्ड में दिखाएँ और `Shadow` उपयोग मिलीसेकंड (`billableMs`) `/api/billing/usage` से सिंक करें।
2. **Play Store रिलीज़ के लिए अलग साइनिंग Secrets:**
   - GitHub Repository Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`।
   - तब तक `.github/workflows/flutter-android-apk.yml` केवल टेस्टिंग APK (debug-signed) बनाएगा।
