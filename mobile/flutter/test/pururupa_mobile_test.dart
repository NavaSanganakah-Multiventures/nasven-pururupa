import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nasven_pururupa_mobile/main.dart';
import 'package:nasven_pururupa_mobile/models/extraction_result.dart';
import 'package:nasven_pururupa_mobile/screens/jobs_screen.dart';
import 'package:nasven_pururupa_mobile/screens/voice_consent_screen.dart';
import 'package:nasven_pururupa_mobile/services/oauth_service.dart';

class _InMemoryTokenStore implements SecureTokenStore {
  final Map<String, String> _data = {};

  @override
  Future<void> delete({required String key}) async => _data.remove(key);

  @override
  Future<String?> read({required String key}) async => _data[key];

  @override
  Future<void> write({required String key, required String value}) async {
    _data[key] = value;
  }
}

void main() {
  group('OAuthEndpoints & PKCE', () {
    test('rejects insecure HTTP and private/localhost hosts', () {
      expect(
        () => OAuthEndpoints.fromIssuer('http://api.nasven.com'),
        throwsA(isA<OAuthException>()),
      );
      expect(
        () => OAuthEndpoints.fromIssuer('https://localhost:3000'),
        throwsA(isA<OAuthException>()),
      );
      expect(
        () => OAuthEndpoints.fromIssuer('https://169.254.169.254'),
        throwsA(isA<OAuthException>()),
      );
    });

    test('creates valid S256 PKCE session and authorization URI', () {
      final service = NasvenOAuthService(tokenStore: _InMemoryTokenStore());
      final session = service.createPkceSession();

      expect(session.codeVerifier.length, 43);
      expect(session.codeChallenge.length, 43);
      expect(session.state.length, 64);
      expect(session.nonce.length, 64);
      expect(session.codeChallenge, isNot(equals(session.codeVerifier)));

      final uri = service.buildAuthorizationUri(session);
      expect(uri.scheme, 'https');
      expect(uri.queryParameters['code_challenge_method'], 'S256');
      expect(uri.queryParameters['state'], session.state);
      expect(uri.queryParameters['nonce'], session.nonce);
      expect(uri.queryParameters['client_id'], 'nasven_pururupa_mobile');
      service.dispose();
    });
  });

  group('Models', () {
    test('parses ExtractionResult JSON contract', () {
      final result = ExtractionResult.fromJson({
        'ok': true,
        'kind': 'pdf',
        'metadata': {'pages': 2},
        'text': 'hello',
        'chunks': [
          {'index': 0, 'start_char': 0, 'end_char': 5, 'text': 'hello'},
        ],
        'ready_for_agent': true,
      });

      expect(result.ok, isTrue);
      expect(result.kind, 'pdf');
      expect(result.chunks.length, 1);
      expect(result.chunks.first.text, 'hello');
      expect(result.readyForAgent, isTrue);
    });

    test('clamps ProcessingJobItem progress to 0..1', () {
      final job = ProcessingJobItem.fromJson({
        'id': 'job-1',
        'kind': 'extract',
        'label': 'Test PDF',
        'status': 'running',
        'progress': 1.7,
        'provider': 'cloud-run-worker',
        'attempts': 1,
      });

      expect(job.status, JobStatus.running);
      expect(job.progress, 1.0);
    });
  });

  group('Widgets & Security Gates', () {
    testWidgets('shows mandatory login gate and toggles locale', (tester) async {
      await tester.pumpWidget(const PururupaMobileApp());

      expect(find.text('अनिवार्य खाता लॉगिन'), findsOneWidget);
      expect(find.text('NASVEN Account से साइन इन करें'), findsOneWidget);

      await tester.tap(find.byIcon(Icons.translate));
      await tester.pumpAndSettle();

      expect(find.text('Mandatory Account Sign-In'), findsOneWidget);
      expect(find.text('Sign in with NASVEN Account'), findsOneWidget);
    });

    testWidgets('VoiceConsentScreen starts unchecked and keeps button disabled',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: VoiceConsentScreen(isHindi: false)),
        ),
      );

      final checkboxFinder = find.byType(Checkbox);
      final checkbox = tester.widget<Checkbox>(checkboxFinder);
      expect(checkbox.value, isFalse);

      await tester.ensureVisible(checkboxFinder);
      await tester.pumpAndSettle();
      await tester.tap(checkboxFinder);
      await tester.pumpAndSettle();

      final checked = tester.widget<Checkbox>(find.byType(Checkbox));
      expect(checked.value, isTrue);

      final button = tester.widget<FilledButton>(find.byType(FilledButton));
      expect(button.onPressed, isNull);
    });

    testWidgets('JobsScreen shows honest empty state with zero fake jobs',
        (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(body: JobsScreen(isHindi: false)),
        ),
      );

      expect(find.text('No processing jobs yet'), findsOneWidget);
      expect(find.text('All (0)'), findsOneWidget);
    });
  });
}
