# NASVEN Pururupa — Firestore सुरक्षा विनिर्देश (Security Spec)

## 1. डेटा अपरिवर्तनीय नियम (Data Invariants)
1. **Default-Deny:** जब तक किसी पथ पर स्पष्ट रूप से अनुमति न दी जाए, हर read/write अस्वीकृत (`false`) होगा।
2. **उपयोगकर्ता अलगाव (UID Isolation):** प्रत्येक उपयोगकर्ता केवल `/users/{userId}` और उसके उप-संग्रहों (subcollections) तक ही पहुँच सकता है जहाँ `request.auth.uid == userId` हो।
3. **सत्यापित पहचान (Verified Email):** सभी मानक राइट (write) ऑपरेशनों के लिए `request.auth.token.email_verified == true` अनिवार्य है।
4. **PII गोपनीयता:** `/users/{userId}` पर `allow list: if false;` लागू है ताकि कोई भी उपयोगकर्ता दूसरों की प्रोफ़ाइल सूची न देख सके।
5. **सहमति ऑडिट अपरिवर्तनीयता (Immutable Consent Log):** `/users/{userId}/consentHistory/{eventId}` केवल create और read की अनुमति देता है; `update` और `delete` हमेशा अस्वीकृत (`false`) हैं।
6. **बड़ी बाइनरी फ़ाइल निषेध:** Firestore में कोई भी बेस64/बाइनरी मीडिया नहीं सहेजा जाएगा; केवल मेटाडेटा (`name`, `kind`, `mimeType`, `sizeBytes`, `storagePath`, आदि) अनुमत हैं।
7. **ID पॉइज़निंग सुरक्षा:** सभी सिंगल-डॉक्यूमेंट पथ चरों पर `isValidId()` (`^[a-zA-Z0-9_\-]+$`, लंबाई 1–128) लागू है।
8. **सख्त समय-मुहर (Temporal Integrity):** सभी `createdAt`, `updatedAt`, और `consentUpdatedAt` फ़ील्ड `request.time` (`serverTimestamp()`) से मेल खाने चाहिए, और अपडेट के दौरान `createdAt` अपरिवर्तनीय रहेगा।
9. **जॉब स्थिति सुरक्षा:** `/users/{userId}/jobs/{jobId}` केवल `queued` स्थिति में बन सकता है (`progress == 0`, `attempts == 0`), और `completed` या `cancelled` होने के बाद लॉक रहता है।
10. **एक्शन-आधारित अपडेट:** हर `allow update` ब्लॉक `isValid[Entity](incoming())` से शुरू होता है और `affectedKeys().hasOnly(...)` द्वारा केवल अनुमत फ़ील्ड ही बदलने देता है।
11. **सीमित सरणियाँ (Bounded Arrays):** प्रोजेक्ट दस्तावेज़ में `subtitles` सरणी अधिकतम 200 प्रविष्टियों तक सीमित है ताकि 1MB सीमा और Denial-of-Wallet से सुरक्षा रहे।
12. **माता-पिता दस्तावेज़ जाँच (Master Gate):** `/users/{userId}/projects/{projectId}/media/{mediaId}` बनाते समय `exists()` द्वारा जाँचा जाता है कि मूल प्रोजेक्ट मौजूद है।

## 2. "Dirty Dozen" आक्रमण पेलोड (12 अवैध परीक्षण मामले)
1. **Cross-user read:** User A द्वारा `/users/userB/projects/proj_1` को पढ़ना -> `PERMISSION_DENIED`।
2. **User listing scrape:** `/users` संग्रह पर `list` क्वेरी चलाना -> `PERMISSION_DENIED`।
3. **Unverified email write:** `email_verified: false` टोकन से प्रोजेक्ट बनाना -> `PERMISSION_DENIED`।
4. **Shadow field injection (Create):** `UserProfile` में `isAdmin: true` अतिरिक्त फ़ील्ड भेजना -> `PERMISSION_DENIED`।
5. **Shadow field injection (Update):** `Project` अपडेट में `role: "owner"` बदलना -> `PERMISSION_DENIED`।
6. **Immutable consent tampering:** `consentHistory/{eventId}` दस्तावेज़ को `update` या `delete` करना -> `PERMISSION_DENIED`।
7. **ID Poisoning:** 200 वर्णों या अवैध प्रतीकों (`proj$bad/../id`) वाले `projectId` पर दस्तावेज़ बनाना -> `PERMISSION_DENIED`।
8. **Client-forged timestamp:** `createdAt` में `request.time` के बजाय पुरानी या भविष्य की तारीख भेजना -> `PERMISSION_DENIED`।
9. **Oversized subtitle array:** 201 सबटाइटल प्रविष्टियों वाला प्रोजेक्ट बनाना -> `PERMISSION_DENIED`।
10. **Value poisoning on update:** `aspectRatio: "21:9"` या `title: ""` या 500 वर्णों का शीर्षक अपडेट करना -> `PERMISSION_DENIED`।
11. **Job state shortcutting:** नया जॉब सीधे `status: "completed"` और `progress: 100` के साथ बनाना -> `PERMISSION_DENIED`।
12. **Terminal job mutation:** `status: "cancelled"` या `status: "completed"` जॉब को दोबारा अपडेट करना -> `PERMISSION_DENIED`।

## 3. परीक्षण रनर
देखें: `firestore.rules.test.ts` (Emulator-ready परीक्षण सूट) और `lib/firebase-validation.test.ts` (शुद्ध टाइपस्क्रिप्ट सत्यापन व पेलोड सैनिटाइज़ेशन यूनिट टेस्ट)।
