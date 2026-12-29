import 'package:flutter/material.dart';

/// Home dashboard for the NASVEN Pururupa mobile workspace.
class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.isHindi,
    required this.onOpenExtraction,
    required this.onOpenVideo,
    required this.onOpenVoice,
  });

  final bool isHindi;
  final VoidCallback onOpenExtraction;
  final VoidCallback onOpenVideo;
  final VoidCallback onOpenVoice;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  isHindi ? 'नमस्ते, पुरुरूपा स्टूडियो' : 'Welcome to Pururupa Studio',
                  style: Theme.of(context)
                      .textTheme
                      .titleLarge
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 8),
                Text(
                  isHindi
                      ? 'वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ से AI-तैयार सामग्री निकालें या नया मीडिया प्रोजेक्ट शुरू करें।'
                      : 'Extract AI-ready content from video, audio, images, PDFs, and documents, or start a new media project.',
                  style: Theme.of(context)
                      .textTheme
                      .bodyMedium
                      ?.copyWith(color: scheme.onSurfaceVariant),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: onOpenExtraction,
                  icon: const Icon(Icons.document_scanner_outlined),
                  label: Text(
                    isHindi ? 'एक्सट्रैक्शन हब खोलें' : 'Open Extraction Hub',
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Text(
          isHindi ? 'मुख्य मॉड्यूल' : 'Core Modules',
          style: Theme.of(context)
              .textTheme
              .titleMedium
              ?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 10),
        _ActionTile(
          icon: Icons.document_scanner_outlined,
          title: isHindi ? 'मल्टी-फ़ॉर्मेट एक्सट्रैक्शन' : 'Multi-format Extraction',
          subtitle: isHindi
              ? 'वीडियो, ऑडियो, इमेज, PDF और DOCX से JSON चंक्स'
              : 'JSON chunks from video, audio, image, PDF, and DOCX',
          statusLabel: isHindi ? 'तैयार' : 'Ready',
          onTap: onOpenExtraction,
        ),
        _ActionTile(
          icon: Icons.movie_creation_outlined,
          title: isHindi ? 'AI वीडियो जनरेटर' : 'AI Video Generator',
          subtitle: isHindi
              ? 'Python वर्कर (Compute Engine / Cloud Run)'
              : 'Python worker (Compute Engine / Cloud Run)',
          statusLabel: isHindi ? 'Phase 2' : 'Phase 2',
          onTap: onOpenVideo,
        ),
        _ActionTile(
          icon: Icons.record_voice_over_outlined,
          title: isHindi ? 'सहमति-आधारित वॉइस क्लोनिंग' : 'Consent-based Voice Cloning',
          subtitle: isHindi
              ? 'स्पष्ट वक्ता सहमति और सुरक्षा सत्यापन अनिवार्य'
              : 'Requires explicit speaker consent & safeguard check',
          statusLabel: isHindi ? 'Phase 2' : 'Phase 2',
          onTap: onOpenVoice,
        ),
      ],
    );
  }
}

class _ActionTile extends StatelessWidget {
  const _ActionTile({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.statusLabel,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String statusLabel;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        onTap: onTap,
        leading: Icon(icon, color: scheme.primary),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Text(subtitle),
        trailing: Chip(label: Text(statusLabel)),
      ),
    );
  }
}
