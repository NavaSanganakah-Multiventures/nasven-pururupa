import 'dart:convert';
import 'package:http/http.dart' as http;
import '../config/app_config.dart';

/// Lightweight API client for NASVEN Pururupa backend.
/// All protected calls require a valid OAuth 2.0 + PKCE bearer/session token.
class PururupaApiClient {
  PururupaApiClient({http.Client? client, String? baseUrl})
      : _client = client ?? http.Client(),
        _baseUrl = (baseUrl ?? AppConfig.apiBaseUrl).replaceAll(RegExp(r'/+$'), '');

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
    final uri = Uri.parse('$_baseUrl/api/ai/capabilities');
    final resp = await _client.get(
      uri,
      headers: _buildHeaders(accessToken),
    );
    return _decodeJson(resp);
  }

  Map<String, String> _buildHeaders(String? accessToken) {
    final headers = <String, String>{
      'Accept': 'application/json',
    };
    if (accessToken != null && accessToken.isNotEmpty) {
      headers['Authorization'] = 'Bearer $accessToken';
    }
    return headers;
  }

  Map<String, dynamic> _decodeJson(http.Response resp) {
    final decoded = jsonDecode(resp.body);
    if (decoded is Map<String, dynamic>) {
      return {
        'statusCode': resp.statusCode,
        ...decoded,
      };
    }
    return {'statusCode': resp.statusCode, 'ok': resp.statusCode < 400};
  }

  void dispose() => _client.close();
}
