# NASVEN Pururupa — Flutter मोबाइल ऐप (Android व iOS / App Store तैयार)

एक ही Flutter कोडबेस से **Android** और **iOS (App Store)** दोनों के लिए ऐप तैयार किया गया है।

## संरचना
- `lib/config/app_config.dart` — Backend URL और OAuth 2.0 PKCE (`nasven_pururupa_mobile`) कॉन्फ़िगरेशन (कोई API कुंजी मोबाइल ऐप में नहीं है)।
- `lib/main.dart` — Material 3 ऐप शेल, अनिवार्य Login Gate, हिंदी/English टॉगल, Light/Dark थीम और 4 मुख्य टैब (`होम`, `वीडियो`, `आवाज़`, `जॉब्स`)।
- `ios/Runner/Info.plist` — App Store के लिए Bundle ID (`com.nasven.pururupa`), OAuth URL Scheme (`com.nasven.pururupa://auth/callback`) और हिंदी परमिशन विवरण।

## चलाने के चरण (जब Flutter SDK स्थापित हो)
```bash
cd mobile/flutter
flutter pub get
flutter run
```

## भविष्य में iOS App Store लॉन्च चेकलिस्ट
1. Apple Developer Program अकाउंट सक्रिय करें (`com.nasven.pururupa` Bundle ID रजिस्टर करें)।
2. `nasven-system` के superadmin से `nasven_pururupa_mobile` (`isPublic: true`, redirect URI: `com.nasven.pururupa://auth/callback`) रजिस्टर करें।
3. `mobile/flutter` में `flutter build ipa --release` (macOS + Xcode पर) चलाकर TestFlight पर टेस्ट करें।
4. App Store गोपनीयता लेबल (Microphone, Photo Library, AI-जनित आवाज़ प्रकटीकरण व खाता हटाने का विकल्प) सत्यापित करें।
