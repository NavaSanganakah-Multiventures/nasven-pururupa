import 'package:flutter/material.dart';
import 'config/app_config.dart';
import 'screens/extraction_hub_screen.dart';
import 'screens/home_screen.dart';
import 'screens/jobs_screen.dart';
import 'screens/voice_consent_screen.dart';
import 'theme/app_theme.dart';

void main() {
  runApp(const PururupaMobileApp());
}

class PururupaMobileApp extends StatefulWidget {
  const PururupaMobileApp({super.key});

  @override
  State<PururupaMobileApp> createState() => _PururupaMobileAppState();
}

class _PururupaMobileAppState extends State<PururupaMobileApp> {
  final GlobalKey<ScaffoldMessengerState> _messengerKey =
      GlobalKey<ScaffoldMessengerState>();
  bool _isHindi = true;
  ThemeMode _themeMode = ThemeMode.system;
  bool _signedIn = false;
  int _selectedTab = 0;

  void _toggleLocale() => setState(() => _isHindi = !_isHindi);

  void _toggleTheme() => setState(() {
        final effectiveBrightness = _themeMode == ThemeMode.system
            ? WidgetsBinding.instance.platformDispatcher.platformBrightness
            : (_themeMode == ThemeMode.dark
                ? Brightness.dark
                : Brightness.light);
        _themeMode = effectiveBrightness == Brightness.dark
            ? ThemeMode.light
            : ThemeMode.dark;
      });

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      scaffoldMessengerKey: _messengerKey,
      title: _isHindi ? AppConfig.appNameHi : AppConfig.appNameEn,
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: PururupaTheme.light(),
      darkTheme: PururupaTheme.dark(),
      home: _signedIn
          ? _WorkspaceShell(
              isHindi: _isHindi,
              selectedTab: _selectedTab,
              onSelectTab: (i) => setState(() => _selectedTab = i),
              onToggleLocale: _toggleLocale,
              onToggleTheme: _toggleTheme,
              onSignOut: () => setState(() => _signedIn = false),
            )
          : _LoginGateScreen(
              isHindi: _isHindi,
              onToggleLocale: _toggleLocale,
              onToggleTheme: _toggleTheme,
              onSignInPressed: () {
                _messengerKey.currentState?.showSnackBar(
                  SnackBar(
                    behavior: SnackBarBehavior.floating,
                    content: Text(
                      _isHindi
                          ? 'लाइव OAuth PKCE साइन-इन (${AppConfig.oidcClientId}) Phase 2 में nasven-system पंजीकरण के बाद सक्रिय होगा।'
                          : 'Live OAuth PKCE sign-in (${AppConfig.oidcClientId}) will activate in Phase 2 after nasven-system registration.',
                    ),
                  ),
                );
              },
            ),
    );
  }
}

class _LoginGateScreen extends StatelessWidget {
  const _LoginGateScreen({
    required this.isHindi,
    required this.onToggleLocale,
    required this.onToggleTheme,
    required this.onSignInPressed,
  });

  final bool isHindi;
  final VoidCallback onToggleLocale;
  final VoidCallback onToggleTheme;
  final VoidCallback onSignInPressed;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final highlights = isHindi
        ? const ['वीडियो स्टूडियो', 'मल्टी-फ़ॉर्मेट एक्सट्रैक्ट', 'वॉइस सहमति गेट']
        : const ['Video Studio', 'Multi-format Extract', 'Voice Consent Gate'];

    return Scaffold(
      appBar: AppBar(
        title: Text(
          isHindi ? AppConfig.appNameHi : AppConfig.appNameEn,
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18),
        ),
        actions: [
          IconButton(
            tooltip: isHindi ? 'English' : 'हिंदी',
            onPressed: onToggleLocale,
            icon: const Icon(Icons.translate),
          ),
          IconButton(
            tooltip: isHindi ? 'थीम बदलें' : 'Toggle theme',
            onPressed: onToggleTheme,
            icon: const Icon(Icons.brightness_6_outlined),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.all(22),
                    decoration: BoxDecoration(
                      borderRadius: BorderRadius.circular(22),
                      gradient: const LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [
                          PururupaTheme.brandNavy,
                          PururupaTheme.brandNavyDeep,
                        ],
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: PururupaTheme.brandSky
                                    .withValues(alpha: 0.2),
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: const Icon(
                                Icons.movie_filter_outlined,
                                color: PururupaTheme.brandSky,
                                size: 24,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                AppConfig.appNameEn,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleMedium
                                    ?.copyWith(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w700,
                                    ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 14),
                        Text(
                          isHindi
                              ? 'AI वीडियो, एक्सट्रैक्शन व वॉइस स्टूडियो'
                              : 'AI Video, Extraction & Voice Studio',
                          style: Theme.of(context)
                              .textTheme
                              .headlineSmall
                              ?.copyWith(
                                color: Colors.white,
                                fontWeight: FontWeight.w700,
                              ),
                        ),
                        const SizedBox(height: 12),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final label in highlights)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 10,
                                  vertical: 5,
                                ),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.14),
                                  borderRadius: BorderRadius.circular(20),
                                ),
                                child: Text(
                                  label,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(22),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.lock_outline,
                                  size: 22, color: scheme.primary),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  isHindi
                                      ? 'अनिवार्य खाता लॉगिन'
                                      : 'Mandatory Account Sign-In',
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleMedium
                                      ?.copyWith(fontWeight: FontWeight.w700),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          Text(
                            isHindi
                                ? 'बिना NASVEN Account लॉगिन के कोई AI, एक्सट्रैक्शन या क्लाउड सेवा नहीं चलती। कोई डेमो डेटा नहीं दिखाया जाता।'
                                : 'No AI, extraction, or cloud service runs without NASVEN Account sign-in. Zero demo data is displayed.',
                            style:
                                Theme.of(context).textTheme.bodyMedium?.copyWith(
                                      color: scheme.onSurfaceVariant,
                                      height: 1.4,
                                    ),
                          ),
                          const SizedBox(height: 20),
                          FilledButton.icon(
                            onPressed: onSignInPressed,
                            icon: const Icon(Icons.login),
                            label: Text(
                              isHindi
                                  ? 'NASVEN Account से साइन इन करें'
                                  : 'Sign in with NASVEN Account',
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            'OAuth 2.0 + PKCE (S256) · ${AppConfig.oidcIssuer}',
                            textAlign: TextAlign.center,
                            style:
                                Theme.of(context).textTheme.bodySmall?.copyWith(
                                      color: scheme.onSurfaceVariant,
                                    ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _WorkspaceShell extends StatelessWidget {
  const _WorkspaceShell({
    required this.isHindi,
    required this.selectedTab,
    required this.onSelectTab,
    required this.onToggleLocale,
    required this.onToggleTheme,
    required this.onSignOut,
  });

  final bool isHindi;
  final int selectedTab;
  final ValueChanged<int> onSelectTab;
  final VoidCallback onToggleLocale;
  final VoidCallback onToggleTheme;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final pages = [
      HomeScreen(
        isHindi: isHindi,
        onOpenExtraction: () => onSelectTab(1),
        onOpenVideo: () => onSelectTab(2),
        onOpenVoice: () => onSelectTab(3),
      ),
      ExtractionHubScreen(isHindi: isHindi),
      _VideoStudioPreviewScreen(isHindi: isHindi),
      VoiceConsentScreen(isHindi: isHindi),
      JobsScreen(isHindi: isHindi),
    ];

    return Scaffold(
      appBar: AppBar(
        title: Text(isHindi ? AppConfig.appNameHi : AppConfig.appNameEn),
        actions: [
          IconButton(
            tooltip: isHindi ? 'English' : 'हिंदी',
            onPressed: onToggleLocale,
            icon: const Icon(Icons.translate),
          ),
          IconButton(
            tooltip: isHindi ? 'थीम बदलें' : 'Toggle theme',
            onPressed: onToggleTheme,
            icon: const Icon(Icons.brightness_6_outlined),
          ),
          IconButton(
            tooltip: isHindi ? 'साइन आउट' : 'Sign out',
            onPressed: onSignOut,
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: pages[selectedTab],
      bottomNavigationBar: NavigationBar(
        selectedIndex: selectedTab,
        onDestinationSelected: onSelectTab,
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            label: isHindi ? 'होम' : 'Home',
          ),
          NavigationDestination(
            icon: const Icon(Icons.document_scanner_outlined),
            label: isHindi ? 'एक्सट्रैक्ट' : 'Extract',
          ),
          NavigationDestination(
            icon: const Icon(Icons.movie_creation_outlined),
            label: isHindi ? 'वीडियो' : 'Video',
          ),
          NavigationDestination(
            icon: const Icon(Icons.record_voice_over_outlined),
            label: isHindi ? 'आवाज़' : 'Voice',
          ),
          NavigationDestination(
            icon: const Icon(Icons.work_history_outlined),
            label: isHindi ? 'जॉब्स' : 'Jobs',
          ),
        ],
      ),
    );
  }
}

class _VideoStudioPreviewScreen extends StatelessWidget {
  const _VideoStudioPreviewScreen({required this.isHindi});

  final bool isHindi;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final steps = isHindi
        ? const [
            'मीडिया/स्क्रिप्ट एक्सट्रैक्शन (Cloud Run Python वर्कर)',
            'FFmpeg सुरक्षित रेंडर पाइपलाइन (-protocol_whitelist file,pipe)',
            'सहमति-आधारित वॉइसओवर (केवल अनुमोदन के बाद)',
            'Cloud Storage आउटपुट व जॉब स्थिति सिंक',
          ]
        : const [
            'Media/script extraction (Cloud Run Python worker)',
            'Hardened FFmpeg render pipeline (-protocol_whitelist file,pipe)',
            'Consent-gated voiceover (only after approval)',
            'Cloud Storage output & job status sync',
          ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          isHindi ? 'AI वीडियो जनरेटर' : 'AI Video Generator',
          style: Theme.of(context)
              .textTheme
              .titleLarge
              ?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(
          isHindi
              ? 'सशुल्क वीडियो जनरेशन मॉडल डायरेक्टर अनुमोदन और लागत नियंत्रण के बाद ही सक्रिय होंगे।'
              : 'Paid video generation models activate only after Director approval and budget guardrails.',
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.movie_creation_outlined,
                        color: scheme.primary, size: 26),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        isHindi ? 'रेंडर पाइपलाइन योजना' : 'Render Pipeline Plan',
                        style: Theme.of(context)
                            .textTheme
                            .titleMedium
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    Chip(
                      label: Text(
                        isHindi ? 'अनुमोदन आवश्यक' : 'Approval Req.',
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                for (var i = 0; i < steps.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 22,
                          height: 22,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            color: scheme.surfaceContainerHighest,
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: scheme.outlineVariant,
                            ),
                          ),
                          child: Text(
                            '${i + 1}',
                            style: Theme.of(context)
                                .textTheme
                                .labelSmall
                                ?.copyWith(
                                  color: scheme.onSurfaceVariant,
                                  fontWeight: FontWeight.w700,
                                ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(child: Text(steps[i])),
                      ],
                    ),
                  ),
                const SizedBox(height: 12),
                FilledButton.icon(
                  onPressed: null,
                  icon: const Icon(Icons.lock_outline),
                  label: Text(
                    isHindi
                        ? 'अनुमोदन आवश्यक (Phase 2)'
                        : 'Approval Required (Phase 2)',
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
