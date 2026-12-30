import 'package:flutter/material.dart';
import '../theme/app_theme.dart';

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
        Container(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(20),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [PururupaTheme.brandNavy, PururupaTheme.brandNavyDeep],
            ),
          ),
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(8),
                    decoration: BoxDecoration(
                      color: PururupaTheme.brandSky.withValues(alpha: 0.2),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: const Icon(
                      Icons.auto_awesome,
                      color: PururupaTheme.brandSky,
                      size: 20,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      isHindi
                          ? 'नमस्ते, पुरुरूपा स्टूडियो'
                          : 'Welcome to Pururupa Studio',
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                            color: Colors.white,
                            fontWeight: FontWeight.w700,
                          ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                isHindi
                    ? 'वीडियो, ऑडियो, इमेज, PDF और दस्तावेज़ से AI-तैयार सामग्री निकालें या सहमति-आधारित वॉइसओवर स्टूडियो का उपयोग करें।'
                    : 'Extract AI-ready content from video, audio, images, PDFs, and documents, or prepare consent-gated voiceover workflows.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: Colors.white.withValues(alpha: 0.88),
                      height: 1.4,
                    ),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: PururupaTheme.brandSky,
                  foregroundColor: PururupaTheme.brandNavyDeep,
                ),
                onPressed: onOpenExtraction,
                icon: const Icon(Icons.document_scanner_outlined),
                label: Text(
                  isHindi ? 'एक्सट्रैक्शन हब खोलें' : 'Open Extraction Hub',
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        LayoutBuilder(
          builder: (context, constraints) {
            final textScale = MediaQuery.textScalerOf(context).scale(1.0);
            final stackVertically =
                constraints.maxWidth < 340 || textScale > 1.25;
            final workerCard = _MiniStatCard(
              label: isHindi ? 'बैकएंड वर्कर' : 'Backend Worker',
              value: isHindi ? 'Cloud Run लाइव' : 'Cloud Run Live',
              icon: Icons.cloud_done_outlined,
            );
            final securityCard = _MiniStatCard(
              label: isHindi ? 'मोबाइल सुरक्षा' : 'Mobile Security',
              value: 'PKCE + HTTPS',
              icon: Icons.verified_user_outlined,
            );
            if (stackVertically) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  workerCard,
                  const SizedBox(height: 8),
                  securityCard,
                ],
              );
            }
            return Row(
              children: [
                Expanded(child: workerCard),
                const SizedBox(width: 10),
                Expanded(child: securityCard),
              ],
            );
          },
        ),
        const SizedBox(height: 18),
        Text(
          isHindi ? 'मुख्य मॉड्यूल' : 'Core Modules',
          style: Theme.of(context)
              .textTheme
              .titleMedium
              ?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 10),
        _ActionTile(
          icon: Icons.document_scanner_outlined,
          title: isHindi ? 'मल्टी-फ़ॉर्मेट एक्सट्रैक्शन' : 'Multi-format Extraction',
          subtitle: isHindi
              ? 'वीडियो, ऑडियो, इमेज, PDF और DOCX से JSON चंक्स'
              : 'JSON chunks from video, audio, image, PDF, and DOCX',
          statusLabel: isHindi ? 'API लाइव' : 'API Live',
          highlighted: true,
          onTap: onOpenExtraction,
        ),
        _ActionTile(
          icon: Icons.movie_creation_outlined,
          title: isHindi ? 'AI वीडियो जनरेटर' : 'AI Video Generator',
          subtitle: isHindi
              ? 'प्राइवेट Python वर्कर (Cloud Run, min-instances 0)'
              : 'Private Python worker (Cloud Run, min-instances 0)',
          statusLabel: 'Phase 2',
          onTap: onOpenVideo,
        ),
        _ActionTile(
          icon: Icons.record_voice_over_outlined,
          title: isHindi
              ? 'सहमति-आधारित वॉइस क्लोनिंग'
              : 'Consent-based Voice Cloning',
          subtitle: isHindi
              ? 'स्पष्ट वक्ता सहमति और प्रतिरूपण-रोकथाम अनिवार्य'
              : 'Requires explicit speaker consent & safeguards',
          statusLabel: 'Phase 2',
          onTap: onOpenVoice,
        ),
        const SizedBox(height: 6),
        Text(
          isHindi
              ? 'नोट: कोई डेमो डेटा नहीं दिखाया जाता। मोबाइल फ़ाइल-पिकर और Bearer ऑथ ब्रिज Phase 2 में जुड़ेंगे।'
              : 'Note: No demo data is shown. Mobile file picker and Bearer auth bridge will connect in Phase 2.',
          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                color: scheme.onSurfaceVariant,
              ),
        ),
      ],
    );
  }
}

class _MiniStatCard extends StatelessWidget {
  const _MiniStatCard({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(
          children: [
            Icon(icon, size: 20, color: scheme.primary),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    label,
                    maxLines: 2,
                    softWrap: true,
                    style: Theme.of(context).textTheme.labelSmall?.copyWith(
                          color: scheme.onSurfaceVariant,
                        ),
                  ),
                  Text(
                    value,
                    maxLines: 2,
                    softWrap: true,
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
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
    this.highlighted = false,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final String statusLabel;
  final VoidCallback onTap;
  final bool highlighted;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
        onTap: onTap,
        leading: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: (highlighted ? scheme.primary : scheme.surfaceContainerHighest)
                .withValues(alpha: highlighted ? 0.12 : 1.0),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(icon, color: scheme.primary),
        ),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Text(subtitle),
        ),
        trailing: Chip(label: Text(statusLabel)),
      ),
    );
  }
}
