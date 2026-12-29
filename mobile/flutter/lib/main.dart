import 'package:flutter/material.dart';
import 'config/app_config.dart';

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
    const brandNavy = Color(0xFF1E3A5F);
    const brandSky = Color(0xFF38BDF8);

    return MaterialApp(
      title: _isHindi ? AppConfig.appNameHi : AppConfig.appNameEn,
      debugShowCheckedModeBanner: false,
      themeMode: _themeMode,
      theme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: brandNavy,
          brightness: Brightness.light,
        ),
        scaffoldBackgroundColor: const Color(0xFFF6F7F9),
      ),
      darkTheme: ThemeData(
        useMaterial3: true,
        colorScheme: ColorScheme.fromSeed(
          seedColor: brandSky,
          brightness: Brightness.dark,
        ),
        scaffoldBackgroundColor: const Color(0xFF0F1218),
      ),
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
              onContinuePreviewNotice: () {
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
    required this.onContinuePreviewNotice,
  });

  final bool isHindi;
  final VoidCallback onToggleLocale;
  final VoidCallback onToggleTheme;
  final VoidCallback onContinuePreviewNotice;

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
                elevation: 0,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20),
                  side: BorderSide(color: scheme.outlineVariant),
                ),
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
                        onPressed: onContinuePreviewNotice,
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
      _PlaceholderStatusPage(
        icon: Icons.home_outlined,
        title: isHindi ? 'होम डैशबोर्ड' : 'Dashboard',
        subtitle: isHindi
            ? 'आपके वीडियो प्रोजेक्ट, एक्सट्रैक्शन व सिंक स्थिति यहाँ दिखेंगी।'
            : 'Your video projects, extractions, and sync status appear here.',
        badge: isHindi ? 'शुरुआती ढाँचा' : 'Starter Scaffold',
      ),
      _ExtractionHubPage(isHindi: isHindi),
      _PlaceholderStatusPage(
        icon: Icons.movie_creation_outlined,
        title: isHindi ? 'AI वीडियो जनरेटर' : 'AI Video Generator',
        subtitle: isHindi
            ? 'प्राइवेट Python वर्कर (Compute Engine या Cloud Run) से जुड़ेगा।'
            : 'Connects to the private Python worker (Compute Engine or Cloud Run).',
        badge: isHindi ? 'अनुमोदन आवश्यक (Phase 2)' : 'Approval Required (Phase 2)',
      ),
      _PlaceholderStatusPage(
        icon: Icons.record_voice_over_outlined,
        title: isHindi ? 'सहमति-आधारित वॉइस क्लोनिंग' : 'Consent-based Voice Cloning',
        subtitle: isHindi
            ? 'वक्ता की स्पष्ट सहमति और गैर-प्रतिरूपण सत्यापन अनिवार्य।'
            : 'Explicit speaker consent and anti-impersonation check required.',
        badge: isHindi ? 'अनुमोदन आवश्यक (Phase 2)' : 'Approval Required (Phase 2)',
      ),
      _PlaceholderStatusPage(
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

class _ExtractionHubPage extends StatelessWidget {
  const _ExtractionHubPage({required this.isHindi});

  final bool isHindi;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final items = [
      (
        Icons.videocam_outlined,
        isHindi ? 'वीडियो एक्सट्रैक्शन' : 'Video Extraction',
        isHindi ? 'MP4, MOV, WebM मेटाडेटा व ऑडियो ट्रैक' : 'MP4, MOV, WebM metadata & audio track',
      ),
      (
        Icons.graphic_eq_outlined,
        isHindi ? 'ऑडियो एक्सट्रैक्शन' : 'Audio Extraction',
        isHindi ? 'MP3, WAV, M4A स्ट्रीम जानकारी व विश्लेषण' : 'MP3, WAV, M4A stream info & analysis',
      ),
      (
        Icons.image_outlined,
        isHindi ? 'इमेज एक्सट्रैक्शन' : 'Image Extraction',
        isHindi ? 'PNG, JPG, WebP आकार, प्रारूप व विवरण' : 'PNG, JPG, WebP size, format & info',
      ),
      (
        Icons.picture_as_pdf_outlined,
        isHindi ? 'PDF एक्सट्रैक्शन' : 'PDF Extraction',
        isHindi ? 'पृष्ठ संख्या और AI-एजेंट हेतु स्वच्छ टेक्स्ट' : 'Page count & clean text for AI agent',
      ),
      (
        Icons.description_outlined,
        isHindi ? 'दस्तावेज़ एक्सट्रैक्शन' : 'Document Extraction',
        isHindi ? 'DOCX, TXT, MD, CSV, JSON, SRT, VTT' : 'DOCX, TXT, MD, CSV, JSON, SRT, VTT',
      ),
    ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          isHindi ? 'AI एजेंट एक्सट्रैक्शन हब' : 'AI Agent Extraction Hub',
          style: Theme.of(context)
              .textTheme
              .titleLarge
              ?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        Text(
          isHindi
              ? 'Python वर्कर (/extract) से किसी भी मीडिया या दस्तावेज़ को संरचित JSON व चंक्स में बदलें।'
              : 'Convert any media or document into structured JSON chunks via Python worker (/extract).',
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        for (final item in items)
          Card(
            elevation: 0,
            margin: const EdgeInsets.only(bottom: 10),
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(14),
              side: BorderSide(color: scheme.outlineVariant),
            ),
            child: ListTile(
              leading: Icon(item.$1, color: scheme.primary),
              title: Text(item.$2, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text(item.$3),
              trailing: Chip(label: Text(isHindi ? 'तैयार' : 'Ready')),
            ),
          ),
      ],
    );
  }
}

class _PlaceholderStatusPage extends StatelessWidget {
  const _PlaceholderStatusPage({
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
