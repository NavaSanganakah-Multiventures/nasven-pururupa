import 'package:flutter/material.dart';

/// Multi-format Extraction Hub screen aligned with `/api/worker/extract`.
class ExtractionHubScreen extends StatelessWidget {
  const ExtractionHubScreen({super.key, required this.isHindi});

  final bool isHindi;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final items = [
      (
        Icons.videocam_outlined,
        isHindi ? 'वीडियो एक्सट्रैक्शन' : 'Video Extraction',
        isHindi
            ? 'MP4, MOV, WebM मेटाडेटा व ऑडियो ट्रैक'
            : 'MP4, MOV, WebM metadata & audio track',
      ),
      (
        Icons.graphic_eq_outlined,
        isHindi ? 'ऑडियो एक्सट्रैक्शन' : 'Audio Extraction',
        isHindi
            ? 'MP3, WAV, M4A स्ट्रीम जानकारी व विश्लेषण'
            : 'MP3, WAV, M4A stream info & analysis',
      ),
      (
        Icons.image_outlined,
        isHindi ? 'इमेज एक्सट्रैक्शन' : 'Image Extraction',
        isHindi
            ? 'PNG, JPG, WebP आकार, प्रारूप व विवरण'
            : 'PNG, JPG, WebP size, format & info',
      ),
      (
        Icons.picture_as_pdf_outlined,
        isHindi ? 'PDF एक्सट्रैक्शन' : 'PDF Extraction',
        isHindi
            ? 'पृष्ठ संख्या और AI-एजेंट हेतु स्वच्छ टेक्स्ट'
            : 'Page count & clean text for AI agent',
      ),
      (
        Icons.description_outlined,
        isHindi ? 'दस्तावेज़ एक्सट्रैक्शन' : 'Document Extraction',
        isHindi
            ? 'DOCX, TXT, MD, CSV, JSON, SRT, VTT'
            : 'DOCX, TXT, MD, CSV, JSON, SRT, VTT',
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
              ?.copyWith(fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(
          isHindi
              ? 'प्राइवेट Cloud Run Python वर्कर (/api/worker/extract) से किसी भी मीडिया या दस्तावेज़ को संरचित JSON व चंक्स में बदलें।'
              : 'Convert media or documents into structured JSON chunks via the private Cloud Run Python worker (/api/worker/extract).',
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 14),
        Card(
          color: scheme.secondaryContainer.withValues(alpha: 0.45),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.info_outline, color: scheme.primary, size: 20),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    isHindi
                        ? 'वेब ऐप पर एक्सट्रैक्शन API (अधिकतम 30 MiB सीधा अपलोड) लाइव है। मोबाइल फ़ाइल-पिकर और OAuth Bearer ब्रिज Phase 2 में जुड़ेंगे।'
                        : 'The web extraction API (30 MiB max direct upload) is live. Mobile file picker and OAuth Bearer bridge will connect in Phase 2.',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: scheme.onSurface,
                        ),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        for (final item in items)
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Row(
                children: [
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: scheme.primary.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Icon(item.$1, color: scheme.primary),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.$2,
                          style: Theme.of(context)
                              .textTheme
                              .titleSmall
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          item.$3,
                          style: Theme.of(context)
                              .textTheme
                              .bodySmall
                              ?.copyWith(color: scheme.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Chip(
                    label: Text(isHindi ? 'API लाइव' : 'API Live'),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
