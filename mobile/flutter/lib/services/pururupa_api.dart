import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/app_config.dart';
import '../models/extraction_result.dart';

/// Typed API exception for backend/worker errors surfaced cleanly to UI.
class PururupaApiException implements Exception {
  const PururupaApiException({
    required this.message,
    this.statusCode,
    this.code,
  });

  final String message;
  final int? statusCode;
  final String? code;

  @override
  String toString() =>
      'PururupaApiException(${code ?? statusCode ?? 'ERROR'}): $message';
}

/// Lightweight API client for NASVEN Pururupa backend.
/// All protected calls require a valid OAuth 2.0 + PKCE bearer/session token.
class PururupaApiClient {
  PururupaApiClient({http.Client? client, String? baseUrl})
      : _client = client ?? http.Client(),
        _baseUrl =
            (baseUrl ?? AppConfig.apiBaseUrl).replaceAll(RegExp(r'/+$'), '');

  /// Direct HTTP/1 multipart upload cap aligned with Cloud Run's 32 MiB limit.
  static const int maxDirectUploadBytes = 30 * 1024 * 1024;

  final http.Client _client;
  final String _baseUrl;

  Future<Map<String, dynamic>> fetchAuthStatus({String? accessToken}) async {
    final uri = Uri.parse('$_baseUrl/api/auth/status');
    final resp = await _client.get(
      uri,
      headers: _buildHeaders(accessToken),
    );
    return _decodeJson(resp);
  }

  Future<Map<String, dynamic>> fetchAiCapabilities({
    required String accessToken,
  }) async {
    final trimmedToken = accessToken.trim();
    if (trimmedToken.isEmpty) {
      throw const PururupaApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'कृपया पहले NASVEN Account से साइन इन करें।',
      );
    }
    final uri = Uri.parse('$_baseUrl/api/ai/capabilities');
    final resp = await _client.get(
      uri,
      headers: _buildHeaders(trimmedToken),
    );
    return _decodeJson(resp);
  }

  /// Uploads raw file bytes via multipart form-data to `POST /api/worker/extract`
  /// and returns a typed [ExtractionResult].
  Future<ExtractionResult> extractFile({
    required List<int> bytes,
    required String filename,
    required String accessToken,
  }) async {
    final trimmedToken = accessToken.trim();
    if (trimmedToken.isEmpty) {
      throw const PururupaApiException(
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'कृपया पहले NASVEN Account से साइन इन करें।',
      );
    }

    final cleanFilename = filename.trim();
    if (cleanFilename.isEmpty) {
      throw const PururupaApiException(
        statusCode: 400,
        code: 'INVALID_FILENAME',
        message: 'कृपया एक मान्य फ़ाइल नाम प्रदान करें।',
      );
    }

    if (bytes.isEmpty) {
      throw const PururupaApiException(
        statusCode: 400,
        code: 'EMPTY_FILE',
        message: 'खाली फ़ाइल एक्सट्रैक्ट नहीं की जा सकती।',
      );
    }

    if (bytes.length > maxDirectUploadBytes) {
      throw const PururupaApiException(
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
        message:
            'सीधे अपलोड के लिए फ़ाइल का आकार 30 MiB के भीतर होना चाहिए (Cloud Run सीमा)।',
      );
    }

    final uri = Uri.parse('$_baseUrl/api/worker/extract');
    final request = http.MultipartRequest('POST', uri)
      ..headers.addAll(_buildHeaders(trimmedToken))
      ..files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: cleanFilename,
        ),
      );

    final streamed = await _client.send(request);
    final resp = await http.Response.fromStream(streamed);
    final decoded = _tryDecodeMap(resp.body);

    if (resp.statusCode < 200 || resp.statusCode >= 300) {
      final serverError = decoded?['error'] ?? decoded?['detail'];
      final serverCode = decoded?['code'];
      throw PururupaApiException(
        statusCode: resp.statusCode,
        code: serverCode is String ? serverCode : 'EXTRACT_FAILED',
        message: serverError is String && serverError.isNotEmpty
            ? serverError
            : 'फ़ाइल एक्सट्रैक्शन विफल रहा (HTTP ${resp.statusCode})।',
      );
    }

    if (decoded == null) {
      throw PururupaApiException(
        statusCode: resp.statusCode,
        code: 'INVALID_RESPONSE',
        message: 'एक्सट्रैक्शन सर्वर से मान्य JSON प्रतिक्रिया प्राप्त नहीं हुई।',
      );
    }

    return ExtractionResult.fromJson(decoded);
  }

  Map<String, String> _buildHeaders(String? accessToken) {
    final headers = <String, String>{
      'Accept': 'application/json',
    };
    final trimmed = accessToken?.trim() ?? '';
    if (trimmed.isNotEmpty) {
      headers['Authorization'] = 'Bearer $trimmed';
    }
    return headers;
  }

  Map<String, dynamic> _decodeJson(http.Response resp) {
    final decoded = _tryDecodeMap(resp.body);
    if (decoded != null) {
      return {
        'statusCode': resp.statusCode,
        ...decoded,
      };
    }
    return {'statusCode': resp.statusCode, 'ok': resp.statusCode < 400};
  }

  Map<String, dynamic>? _tryDecodeMap(String raw) {
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } on FormatException {
      return null;
    }
  }

  void dispose() => _client.close();
}
