# NASVEN Pururupa — Flutter मोबाइल ऐप (Android व iOS / App Store तैयार)

एक ही Flutter कोडबेस से **Android** और **iOS (App Store)** दोनों के लिए ऐप तैयार किया गया है।

## संरचना
- `lib/config/app_config.dart` — Backend URL और OAuth 2.0 PKCE (`nasven_pururupa_mobile`, `com.nasven.pururupa://auth/callback`) कॉन्फ़िगरेशन (कोई API कुंजी या client secret मोबाइल ऐप में नहीं है)।
- `lib/models/extraction_result.dart` — Python वर्कर `/extract` JSON कॉन्ट्रैक्ट के लिए typed Dart मॉडल (`ExtractionResult`, `TextChunk`)।
- `lib/services/oauth_service.dart` — OAuth 2.0 + PKCE (`S256`) इंटरफ़ेस, `Random.secure()` आधारित state/nonce/verifier जनरेटर, pure-Dart SHA-256 और `flutter_secure_storage` एब्स्ट्रैक्शन (`SecureTokenStore`)।
- `lib/services/pururupa_api.dart` — Backend API क्लाइंट, जिसमें `POST /api/worker/extract` के लिए `http.MultipartRequest` आधारित `extractFile` (अधिकतम 30 MiB सीधा HTTP/1 अपलोड, Cloud Run की 32 MiB सीमा के अनुरूप) और typed `PururupaApiException` शामिल हैं।
- `lib/theme/app_theme.dart` — साझा Material 3 Light/Dark थीम (`#1E3A5F` नेवी / `#38BDF8` स्काई एक्सेंट)।
- `lib/screens/home_screen.dart` — होम डैशबोर्ड और मुख्य मॉड्यूल शॉर्टकट।
- `lib/screens/extraction_hub_screen.dart` — मल्टी-फ़ॉर्मेट एक्सट्रैक्शन हब (वीडियो, ऑडियो, इमेज, PDF, दस्तावेज़)।
- `lib/screens/voice_consent_screen.dart` — सहमति-आधारित वॉइस क्लोनिंग गेट UI (प्रतिरूपण-रोकथाम चेतावनी, डिफ़ॉल्ट अनचेक सहमति चेकबॉक्स और निष्क्रिय `"अनुमोदन आवश्यक (Phase 2)"` बटन)।
- `lib/screens/jobs_screen.dart` — ईमानदार प्रोसेसिंग जॉब कतार स्क्रीन (`queued`, `running`, `completed`, `failed`, `cancelled` स्थितियाँ और बिना नकली जॉब के खाली अवस्था)।
- `lib/main.dart` — Material 3 ऐप शेल, अनिवार्य Login Gate, हिंदी/English टॉगल, Light/Dark थीम और 5 मुख्य टैब (`होम`, `एक्सट्रैक्ट`, `वीडियो`, `आवाज़`, `जॉब्स`)।
- `ios/Runner/Info.plist` — App Store के लिए Bundle ID (`com.nasven.pururupa`), OAuth URL Scheme (`com.nasven.pururupa://auth/callback`) और हिंदी परमिशन विवरण।

## चलाने और सत्यापन के चरण (जब Flutter SDK स्थापित हो)
> **सत्यापन नोट:** इस स्वचालित Linux VM पर Flutter/Dart SDK स्थापित नहीं है। इसलिए App Store या Play Store सबमिशन से पहले स्थानीय मशीन (और iOS बिल्ड के लिए macOS + Xcode) पर `flutter analyze` व `flutter test` चलाना अनिवार्य है।

```bash
cd mobile/flutter
flutter pub get
flutter analyze
flutter test
flutter run
```

## भविष्य में iOS App Store लॉन्च चेकलिस्ट
1. Apple Developer Program अकाउंट सक्रिय करें (`com.nasven.pururupa` Bundle ID रजिस्टर करें)।
2. `nasven-system` के superadmin से `nasven_pururupa_mobile` (`isPublic: true`, redirect URI: `com.nasven.pururupa://auth/callback`) रजिस्टर करें और डीप-लिंक कॉलबैक हैंडलर को `OAuthService.exchangeAuthorizationCode` से जोड़ें।
3. `mobile/flutter` में `flutter analyze && flutter test` पास करने के बाद `flutter build ipa --release` (macOS + Xcode पर) चलाकर TestFlight पर टेस्ट करें।
4. App Store गोपनीयता लेबल (Microphone, Photo Library, AI-जनित आवाज़ प्रकटीकरण व खाता हटाने का विकल्प) सत्यापित करें।
