import 'package:flutter/material.dart';

/// Multi-format Extraction Hub screen connected to `/api/worker/extract`.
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
              ?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        Text(
          isHindi
              ? 'Python वर्कर (/api/worker/extract) से किसी भी मीडिया या दस्तावेज़ को संरचित JSON व चंक्स में बदलें।'
              : 'Convert any media or document into structured JSON chunks via /api/worker/extract.',
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        for (final item in items)
          Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: ListTile(
              leading: Icon(item.$1, color: scheme.primary),
              title: Text(
                item.$2,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text(item.$3),
              trailing: Chip(label: Text(isHindi ? 'तैयार' : 'Ready')),
            ),
          ),
      ],
    );
  }
}
