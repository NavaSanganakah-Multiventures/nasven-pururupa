/// Runtime configuration for NASVEN Pururupa Flutter app (Android & iOS).
/// No secrets or API keys belong in client mobile binaries.
class AppConfig {
  static const String appNameHi = 'नस्वेन पुरुरूपा';
  static const String appNameEn = 'NASVEN Pururupa';

  /// Official backend hosted on Firebase App Hosting.
  static const String apiBaseUrl = String.fromEnvironment(
    'PURURUPA_API_URL',
    defaultValue: 'https://pururupa.nasven.com',
  );

  /// Public OAuth 2.0 + PKCE issuer and mobile client ID.
  static const String oidcIssuer = 'https://api.nasven.com';
  static const String oidcClientId = 'nasven_pururupa_mobile';
  static const String redirectUri = 'com.nasven.pururupa://auth/callback';

  static const String bundleId = 'com.nasven.pururupa';
}
