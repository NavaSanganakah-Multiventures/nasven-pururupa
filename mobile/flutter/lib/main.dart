import 'package:flutter/material.dart';
import 'config/app_config.dart';
import 'screens/extraction_hub_screen.dart';
import 'screens/home_screen.dart';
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
  bool _isHindi = true;
  ThemeMode _themeMode = ThemeMode.system;
  bool _signedIn = false;
  int _selectedTab = 0;

  void _toggleLocale() => setState(() => _isHindi = !_isHindi);

  void _toggleTheme() => setState(() {
        _themeMode =
            _themeMode == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
      });

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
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
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    content: Text(
                      _isHindi
                          ? 'लाइव OAuth PKCE साइन-इन (${AppConfig.oidcClientId}) Phase 2 में जुड़ रहा है।'
                          : 'Live OAuth PKCE sign-in (${AppConfig.oidcClientId}) will be wired in Phase 2.',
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
    return Scaffold(
      appBar: AppBar(
        title: Text(
          isHindi ? AppConfig.appNameHi : AppConfig.appNameEn,
          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 18),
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
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Icon(Icons.lock_outline, size: 40, color: scheme.primary),
                      const SizedBox(height: 16),
                      Text(
                        isHindi
                            ? 'AI वीडियो, एक्सट्रैक्शन व वॉइस स्टूडियो'
                            : 'AI Video, Extraction & Voice Studio',
                        style: Theme.of(context)
                            .textTheme
                            .titleLarge
                            ?.copyWith(fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        isHindi
                            ? 'बिना NASVEN Account लॉगिन के कोई AI, एक्सट्रैक्शन या क्लाउड सेवा नहीं चलती।'
                            : 'No AI, extraction, or cloud service runs without NASVEN Account sign-in.',
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: scheme.onSurfaceVariant,
                            ),
                      ),
                      const SizedBox(height: 24),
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
                        'OAuth 2.0 + PKCE · ${AppConfig.oidcIssuer}',
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: scheme.onSurfaceVariant,
                            ),
                      ),
                    ],
                  ),
                ),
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
      _StatusPage(
        icon: Icons.movie_creation_outlined,
        title: isHindi ? 'AI वीडियो जनरेटर' : 'AI Video Generator',
        subtitle: isHindi
            ? 'प्राइवेट Python वर्कर (Compute Engine या Cloud Run) से जुड़ेगा।'
            : 'Connects to the private Python worker (Compute Engine or Cloud Run).',
        badge: isHindi ? 'अनुमोदन आवश्यक (Phase 2)' : 'Approval Required (Phase 2)',
      ),
      _StatusPage(
        icon: Icons.record_voice_over_outlined,
        title: isHindi ? 'सहमति-आधारित वॉइस क्लोनिंग' : 'Consent-based Voice Cloning',
        subtitle: isHindi
            ? 'वक्ता की स्पष्ट सहमति और गैर-प्रतिरूपण सत्यापन अनिवार्य।'
            : 'Explicit speaker consent and anti-impersonation check required.',
        badge: isHindi ? 'अनुमोदन आवश्यक (Phase 2)' : 'Approval Required (Phase 2)',
      ),
      _StatusPage(
        icon: Icons.work_history_outlined,
        title: isHindi ? 'प्रोसेसिंग जॉब्स' : 'Processing Jobs',
        subtitle: isHindi
            ? 'Firestore जॉब स्थिति: queued, running, completed, failed।'
            : 'Firestore job statuses: queued, running, completed, failed.',
        badge: isHindi ? 'ब्लूप्रिंट तैयार' : 'Blueprint Ready',
      ),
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

class _StatusPage extends StatelessWidget {
  const _StatusPage({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.badge,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String badge;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: scheme.primary),
            const SizedBox(height: 16),
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            Text(
              subtitle,
              textAlign: TextAlign.center,
              style: Theme.of(context)
                  .textTheme
                  .bodyMedium
                  ?.copyWith(color: scheme.onSurfaceVariant),
            ),
            const SizedBox(height: 12),
            Chip(label: Text(badge)),
          ],
        ),
      ),
    );
  }
}
