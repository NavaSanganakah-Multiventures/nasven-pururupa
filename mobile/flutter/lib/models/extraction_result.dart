/// Typed Dart models matching the Python worker `/extract` JSON contract.
class TextChunk {
  const TextChunk({
    required this.index,
    required this.startChar,
    required this.endChar,
    required this.text,
  });

  final int index;
  final int startChar;
  final int endChar;
  final String text;

  factory TextChunk.fromJson(Map<String, dynamic> json) {
    return TextChunk(
      index: (json['index'] as num?)?.toInt() ?? 0,
      startChar: (json['start_char'] as num?)?.toInt() ?? 0,
      endChar: (json['end_char'] as num?)?.toInt() ?? 0,
      text: (json['text'] as String?) ?? '',
    );
  }
}

class ExtractionResult {
  const ExtractionResult({
    required this.ok,
    required this.kind,
    required this.metadata,
    required this.text,
    required this.chunks,
    required this.readyForAgent,
  });

  final bool ok;
  final String kind;
  final Map<String, dynamic> metadata;
  final String text;
  final List<TextChunk> chunks;
  final bool readyForAgent;

  factory ExtractionResult.fromJson(Map<String, dynamic> json) {
    final rawChunks = (json['chunks'] as List<dynamic>?) ?? const [];
    return ExtractionResult(
      ok: json['ok'] == true,
      kind: (json['kind'] as String?) ?? 'unknown',
      metadata: (json['metadata'] as Map<String, dynamic>?) ?? const {},
      text: (json['text'] as String?) ?? '',
      chunks: rawChunks
          .whereType<Map<String, dynamic>>()
          .map(TextChunk.fromJson)
          .toList(growable: false),
      readyForAgent: json['ready_for_agent'] == true,
    );
  }
}
