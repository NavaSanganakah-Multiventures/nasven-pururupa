import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config.dart';

/// Storage abstraction so OAuth tokens and pending PKCE state can be backed by
/// [FlutterSecureStorage] in production and an in-memory store in tests.
abstract interface class SecureTokenStore {
  Future<void> write({required String key, required String value});
  Future<String?> read({required String key});
  Future<void> delete({required String key});
}

/// Default secure storage backed by Android EncryptedSharedPreferences and
/// iOS Keychain (first unlock on this device only).
class FlutterSecureTokenStore implements SecureTokenStore {
  FlutterSecureTokenStore({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(
                accessibility: KeychainAccessibility.first_unlock_this_device,
              ),
            );

  final FlutterSecureStorage _storage;

  @override
  Future<void> write({required String key, required String value}) {
    return _storage.write(key: key, value: value);
  }

  @override
  Future<String?> read({required String key}) {
    return _storage.read(key: key);
  }

  @override
  Future<void> delete({required String key}) {
    return _storage.delete(key: key);
  }
}

/// OIDC/OAuth 2.0 endpoints matching `nasven-system` conventions.
class OAuthEndpoints {
  const OAuthEndpoints({
    required this.issuerUrl,
    required this.discoveryUrl,
    required this.authorizeUrl,
    required this.tokenUrl,
    required this.userinfoUrl,
    required this.logoutUrl,
  });

  final String issuerUrl;
  final String discoveryUrl;
  final String authorizeUrl;
  final String tokenUrl;
  final String userinfoUrl;
  final String logoutUrl;

  factory OAuthEndpoints.fromIssuer(String rawIssuer) {
    final trimmed = rawIssuer.trim();
    final uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme || !uri.hasAuthority) {
      throw const OAuthException(
        code: 'INVALID_ISSUER',
        message: 'NASVEN OIDC issuer URL का प्रारूप अमान्य है।',
      );
    }
    if (uri.scheme.toLowerCase() != 'https') {
      throw const OAuthException(
        code: 'INSECURE_ISSUER',
        message: 'NASVEN OIDC issuer के लिए केवल HTTPS अनुमत है।',
      );
    }
    if (_isDisallowedHost(uri.host)) {
      throw const OAuthException(
        code: 'DISALLOWED_ISSUER_HOST',
        message: 'NASVEN OIDC issuer में निजी या लोकल पता अनुमत नहीं है।',
      );
    }

    final normalizedPath = uri.path.replaceAll(RegExp(r'/+$'), '');
    final base = '${uri.scheme}://${uri.authority}$normalizedPath';
    return OAuthEndpoints(
      issuerUrl: base,
      discoveryUrl: '$base/.well-known/openid-configuration',
      authorizeUrl: '$base/api/v1/oauth/authorize',
      tokenUrl: '$base/api/v1/oauth/token',
      userinfoUrl: '$base/api/v1/oauth/userinfo',
      logoutUrl: '$base/api/v1/oauth/logout',
    );
  }

  static bool _isDisallowedHost(String host) {
    final lower = host.toLowerCase();
    if (lower == 'localhost' ||
        lower == '127.0.0.1' ||
        lower == '::1' ||
        lower == '0.0.0.0' ||
        lower == '169.254.169.254' ||
        lower.endsWith('.local') ||
        lower.endsWith('.internal')) {
      return true;
    }
    final match = RegExp(r'^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$')
        .firstMatch(lower);
    if (match != null) {
      final a = int.parse(match.group(1)!);
      final b = int.parse(match.group(2)!);
      if (a == 10 || a == 127 || a == 0) return true;
      if (a == 169 && b == 254) return true;
      if (a == 172 && b >= 16 && b <= 31) return true;
      if (a == 192 && b == 168) return true;
    }
    return false;
  }
}

/// Generated PKCE (`S256`) + CSRF state/nonce parameters for one login attempt.
class PkceSession {
  const PkceSession({
    required this.state,
    required this.nonce,
    required this.codeVerifier,
    required this.codeChallenge,
    required this.createdAt,
  });

  final String state;
  final String nonce;
  final String codeVerifier;
  final String codeChallenge;
  final DateTime createdAt;

  bool isExpired({
    DateTime? now,
    Duration ttl = const Duration(minutes: 10),
  }) {
    final current = now ?? DateTime.now().toUtc();
    return current.difference(createdAt.toUtc()) > ttl;
  }

  Map<String, dynamic> toJson() {
    return {
      'state': state,
      'nonce': nonce,
      'code_verifier': codeVerifier,
      'code_challenge': codeChallenge,
      'created_at': createdAt.toUtc().toIso8601String(),
    };
  }

  factory PkceSession.fromJson(Map<String, dynamic> json) {
    final state = json['state'];
    final nonce = json['nonce'];
    final codeVerifier = json['code_verifier'];
    final codeChallenge = json['code_challenge'];
    final createdAtRaw = json['created_at'];
    if (state is! String ||
        nonce is! String ||
        codeVerifier is! String ||
        codeChallenge is! String ||
        createdAtRaw is! String) {
      throw const OAuthException(
        code: 'CORRUPT_PKCE_STATE',
        message: 'सहेजी गई PKCE सत्र जानकारी अमान्य है। कृपया पुनः साइन इन करें।',
      );
    }
    final createdAt = DateTime.tryParse(createdAtRaw);
    if (createdAt == null) {
      throw const OAuthException(
        code: 'CORRUPT_PKCE_STATE',
        message: 'PKCE समय-मुद्रा अमान्य है। कृपया पुनः साइन इन करें।',
      );
    }
    return PkceSession(
      state: state,
      nonce: nonce,
      codeVerifier: codeVerifier,
      codeChallenge: codeChallenge,
      createdAt: createdAt.toUtc(),
    );
  }
}

/// OAuth token set persisted securely on-device after authorization code exchange.
class OAuthTokenSet {
  const OAuthTokenSet({
    required this.accessToken,
    required this.tokenType,
    this.idToken,
    this.refreshToken,
    this.scope,
    this.expiresAt,
  });

  final String accessToken;
  final String tokenType;
  final String? idToken;
  final String? refreshToken;
  final String? scope;
  final DateTime? expiresAt;

  bool get isExpired {
    final expiry = expiresAt;
    if (expiry == null) return false;
    return !DateTime.now().toUtc().isBefore(expiry.toUtc());
  }

  Map<String, dynamic> toJson() {
    return {
      'access_token': accessToken,
      'token_type': tokenType,
      if (idToken != null) 'id_token': idToken,
      if (refreshToken != null) 'refresh_token': refreshToken,
      if (scope != null) 'scope': scope,
      if (expiresAt != null) 'expires_at': expiresAt!.toUtc().toIso8601String(),
    };
  }

  factory OAuthTokenSet.fromJson(Map<String, dynamic> json) {
    final accessToken = json['access_token'];
    if (accessToken is! String || accessToken.isEmpty) {
      throw const OAuthException(
        code: 'INVALID_TOKEN_RESPONSE',
        message: 'सर्वर से मान्य access_token प्राप्त नहीं हुआ।',
      );
    }
    DateTime? expiresAt;
    final rawExpiresAt = json['expires_at'];
    final rawExpiresIn = json['expires_in'];
    if (rawExpiresAt is String) {
      expiresAt = DateTime.tryParse(rawExpiresAt)?.toUtc();
    } else if (rawExpiresIn is num && rawExpiresIn > 0) {
      expiresAt = DateTime.now()
          .toUtc()
          .add(Duration(seconds: rawExpiresIn.toInt()));
    }

    return OAuthTokenSet(
      accessToken: accessToken,
      tokenType: (json['token_type'] as String?) ?? 'Bearer',
      idToken: json['id_token'] as String?,
      refreshToken: json['refresh_token'] as String?,
      scope: json['scope'] as String?,
      expiresAt: expiresAt,
    );
  }
}

/// Typed exception surfaced by OAuth 2.0 + PKCE operations.
class OAuthException implements Exception {
  const OAuthException({
    required this.code,
    required this.message,
    this.statusCode,
  });

  final String code;
  final String message;
  final int? statusCode;

  @override
  String toString() => 'OAuthException($code): $message';
}

/// Pure interface for NASVEN Account OAuth 2.0 + PKCE (`S256`) mobile auth.
///
/// Public mobile clients (`nasven_pururupa_mobile`) never embed a client secret.
abstract interface class OAuthService {
  PkceSession createPkceSession({DateTime? now});
  Uri buildAuthorizationUri(PkceSession session);
  Future<Uri> prepareAuthorization();
  Future<bool> launchAuthorization(Uri authorizationUri);
  Future<OAuthTokenSet> exchangeAuthorizationCode({
    required String code,
    required String returnedState,
  });
  Future<OAuthTokenSet?> readStoredTokens();
  Future<String?> readAccessToken();
  Future<void> clearSession();
}

/// Default OAuth 2.0 + PKCE (`S256`) implementation for `nasven_pururupa_mobile`
/// redirecting to `com.nasven.pururupa://auth/callback`.
class NasvenOAuthService implements OAuthService {
  NasvenOAuthService({
    SecureTokenStore? tokenStore,
    http.Client? httpClient,
    String issuerUrl = AppConfig.oidcIssuer,
    this.clientId = AppConfig.oidcClientId,
    this.redirectUri = AppConfig.redirectUri,
    this.scopes = defaultScopes,
    Random? random,
  })  : _tokenStore = tokenStore ?? FlutterSecureTokenStore(),
        _httpClient = httpClient ?? http.Client(),
        _ownsHttpClient = httpClient == null,
        _random = random ?? Random.secure(),
        endpoints = OAuthEndpoints.fromIssuer(issuerUrl);

  static const String defaultScopes = 'openid profile email';
  static const String _pkceStorageKey = 'nasven_pururupa_pending_pkce_v1';
  static const String _tokensStorageKey = 'nasven_pururupa_oauth_tokens_v1';

  final SecureTokenStore _tokenStore;
  final http.Client _httpClient;
  final bool _ownsHttpClient;
  final Random _random;
  final OAuthEndpoints endpoints;
  final String clientId;
  final String redirectUri;
  final String scopes;

  /// Generates a cryptographically random 32-byte RFC 7636 verifier (43 chars).
  String generateCodeVerifier() {
    return _base64UrlNoPad(_randomBytes(32));
  }

  /// Derives the `S256` code challenge (`BASE64URL(SHA256(code_verifier))`).
  String deriveCodeChallenge(String codeVerifier) {
    final digest = _sha256(utf8.encode(codeVerifier));
    return _base64UrlNoPad(digest);
  }

  /// Generates a cryptographically random 32-byte hex state/nonce value.
  String generateRandomToken() {
    final bytes = _randomBytes(32);
    final buffer = StringBuffer();
    for (final byte in bytes) {
      buffer.write(byte.toRadixString(16).padLeft(2, '0'));
    }
    return buffer.toString();
  }

  @override
  PkceSession createPkceSession({DateTime? now}) {
    final verifier = generateCodeVerifier();
    final challenge = deriveCodeChallenge(verifier);
    return PkceSession(
      state: generateRandomToken(),
      nonce: generateRandomToken(),
      codeVerifier: verifier,
      codeChallenge: challenge,
      createdAt: (now ?? DateTime.now()).toUtc(),
    );
  }

  @override
  Uri buildAuthorizationUri(PkceSession session) {
    final base = Uri.parse(endpoints.authorizeUrl);
    return base.replace(
      queryParameters: {
        'response_type': 'code',
        'client_id': clientId,
        'redirect_uri': redirectUri,
        'scope': scopes,
        'state': session.state,
        'nonce': session.nonce,
        'code_challenge': session.codeChallenge,
        'code_challenge_method': 'S256',
      },
    );
  }

  @override
  Future<Uri> prepareAuthorization() async {
    final session = createPkceSession();
    await _tokenStore.write(
      key: _pkceStorageKey,
      value: jsonEncode(session.toJson()),
    );
    return buildAuthorizationUri(session);
  }

  @override
  Future<bool> launchAuthorization(Uri authorizationUri) {
    return launchUrl(
      authorizationUri,
      mode: LaunchMode.externalApplication,
    );
  }

  @override
  Future<OAuthTokenSet> exchangeAuthorizationCode({
    required String code,
    required String returnedState,
  }) async {
    if (code.trim().isEmpty) {
      throw const OAuthException(
        code: 'MISSING_AUTH_CODE',
        message: 'OAuth authorization code अनुपस्थित है।',
      );
    }

    final rawPkce = await _tokenStore.read(key: _pkceStorageKey);
    // Single-use PKCE entry: always remove before proceeding so replays fail.
    await _tokenStore.delete(key: _pkceStorageKey);

    if (rawPkce == null || rawPkce.isEmpty) {
      throw const OAuthException(
        code: 'MISSING_PKCE_STATE',
        message: 'सक्रिय PKCE साइन-इन सत्र नहीं मिला। कृपया पुनः साइन इन करें।',
      );
    }

    final decodedPkce = _tryDecodeObject(rawPkce);
    if (decodedPkce == null) {
      throw const OAuthException(
        code: 'CORRUPT_PKCE_STATE',
        message: 'सहेजी गई PKCE सत्र जानकारी अमान्य है।',
      );
    }

    final session = PkceSession.fromJson(decodedPkce);
    if (session.isExpired()) {
      throw const OAuthException(
        code: 'PKCE_STATE_EXPIRED',
        message: 'साइन-इन सत्र की समय-सीमा समाप्त हो गई है। कृपया पुनः प्रयास करें।',
      );
    }
    if (!_constantTimeEquals(returnedState, session.state)) {
      throw const OAuthException(
        code: 'STATE_MISMATCH',
        message: 'OAuth state सत्यापन विफल रहा (संभावित CSRF)।',
      );
    }

    final response = await _httpClient.post(
      Uri.parse(endpoints.tokenUrl),
      headers: const {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: {
        'grant_type': 'authorization_code',
        'client_id': clientId,
        'code': code.trim(),
        'redirect_uri': redirectUri,
        'code_verifier': session.codeVerifier,
      },
    );

    final body = _tryDecodeObject(response.body);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final serverError = body?['error_description'] ?? body?['error'];
      throw OAuthException(
        code: 'TOKEN_EXCHANGE_FAILED',
        statusCode: response.statusCode,
        message: serverError is String && serverError.isNotEmpty
            ? serverError
            : 'OAuth token विनिमय विफल रहा (HTTP ${response.statusCode})।',
      );
    }
    if (body == null) {
      throw const OAuthException(
        code: 'INVALID_TOKEN_RESPONSE',
        message: 'टोकन एंडपॉइंट से मान्य JSON प्रतिक्रिया नहीं मिली।',
      );
    }

    final tokenSet = OAuthTokenSet.fromJson(body);
    await _tokenStore.write(
      key: _tokensStorageKey,
      value: jsonEncode(tokenSet.toJson()),
    );
    return tokenSet;
  }

  @override
  Future<OAuthTokenSet?> readStoredTokens() async {
    final raw = await _tokenStore.read(key: _tokensStorageKey);
    if (raw == null || raw.isEmpty) return null;
    final decoded = _tryDecodeObject(raw);
    if (decoded == null) {
      await _tokenStore.delete(key: _tokensStorageKey);
      return null;
    }
    try {
      return OAuthTokenSet.fromJson(decoded);
    } on OAuthException {
      await _tokenStore.delete(key: _tokensStorageKey);
      return null;
    }
  }

  @override
  Future<String?> readAccessToken() async {
    final tokens = await readStoredTokens();
    if (tokens == null || tokens.isExpired) return null;
    return tokens.accessToken;
  }

  @override
  Future<void> clearSession() async {
    await _tokenStore.delete(key: _pkceStorageKey);
    await _tokenStore.delete(key: _tokensStorageKey);
  }

  void dispose() {
    if (_ownsHttpClient) {
      _httpClient.close();
    }
  }

  Uint8List _randomBytes(int length) {
    final bytes = Uint8List(length);
    for (var i = 0; i < length; i++) {
      bytes[i] = _random.nextInt(256);
    }
    return bytes;
  }

  static String _base64UrlNoPad(List<int> bytes) {
    return base64Url.encode(bytes).replaceAll('=', '');
  }

  static Map<String, dynamic>? _tryDecodeObject(String raw) {
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } on FormatException {
      return null;
    }
  }

  static bool _constantTimeEquals(String a, String b) {
    final aBytes = utf8.encode(a);
    final bBytes = utf8.encode(b);
    if (aBytes.length != bBytes.length) return false;
    var diff = 0;
    for (var i = 0; i < aBytes.length; i++) {
      diff |= aBytes[i] ^ bBytes[i];
    }
    return diff == 0;
  }
}

/// Pure-Dart FIPS 180-4 SHA-256 implementation so PKCE `S256` requires no extra
/// package beyond `pubspec.yaml`.
Uint8List _sha256(List<int> input) {
  const k = <int>[
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];

  var h0 = 0x6a09e667;
  var h1 = 0xbb67ae85;
  var h2 = 0x3c6ef372;
  var h3 = 0xa54ff53a;
  var h4 = 0x510e527f;
  var h5 = 0x9b05688c;
  var h6 = 0x1f83d9ab;
  var h7 = 0x5be0cd19;

  final bitLength = input.length * 8;
  final paddedLength = ((input.length + 9 + 63) ~/ 64) * 64;
  final padded = Uint8List(paddedLength);
  padded.setRange(0, input.length, input);
  padded[input.length] = 0x80;

  final lengthData = ByteData.sublistView(padded, paddedLength - 8, paddedLength);
  lengthData.setUint32(0, (bitLength ~/ 0x100000000) & 0xffffffff, Endian.big);
  lengthData.setUint32(4, bitLength & 0xffffffff, Endian.big);

  final w = Uint32List(64);
  for (var offset = 0; offset < paddedLength; offset += 64) {
    final block = ByteData.sublistView(padded, offset, offset + 64);
    for (var i = 0; i < 16; i++) {
      w[i] = block.getUint32(i * 4, Endian.big);
    }
    for (var i = 16; i < 64; i++) {
      final s0 = _rotr32(w[i - 15], 7) ^
          _rotr32(w[i - 15], 18) ^
          (w[i - 15] >>> 3);
      final s1 = _rotr32(w[i - 2], 17) ^
          _rotr32(w[i - 2], 19) ^
          (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & 0xffffffff;
    }

    var a = h0;
    var b = h1;
    var c = h2;
    var d = h3;
    var e = h4;
    var f = h5;
    var g = h6;
    var h = h7;

    for (var i = 0; i < 64; i++) {
      final s1 = _rotr32(e, 6) ^ _rotr32(e, 11) ^ _rotr32(e, 25);
      final ch = (e & f) ^ ((~e & 0xffffffff) & g);
      final temp1 = (h + s1 + ch + k[i] + w[i]) & 0xffffffff;
      final s0 = _rotr32(a, 2) ^ _rotr32(a, 13) ^ _rotr32(a, 22);
      final maj = (a & b) ^ (a & c) ^ (b & c);
      final temp2 = (s0 + maj) & 0xffffffff;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) & 0xffffffff;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) & 0xffffffff;
    }

    h0 = (h0 + a) & 0xffffffff;
    h1 = (h1 + b) & 0xffffffff;
    h2 = (h2 + c) & 0xffffffff;
    h3 = (h3 + d) & 0xffffffff;
    h4 = (h4 + e) & 0xffffffff;
    h5 = (h5 + f) & 0xffffffff;
    h6 = (h6 + g) & 0xffffffff;
    h7 = (h7 + h) & 0xffffffff;
  }

  final out = Uint8List(32);
  final outData = ByteData.sublistView(out);
  outData.setUint32(0, h0, Endian.big);
  outData.setUint32(4, h1, Endian.big);
  outData.setUint32(8, h2, Endian.big);
  outData.setUint32(12, h3, Endian.big);
  outData.setUint32(16, h4, Endian.big);
  outData.setUint32(20, h5, Endian.big);
  outData.setUint32(24, h6, Endian.big);
  outData.setUint32(28, h7, Endian.big);
  return out;
}

int _rotr32(int value, int bits) {
  final masked = value & 0xffffffff;
  return ((masked >>> bits) | (masked << (32 - bits))) & 0xffffffff;
}
