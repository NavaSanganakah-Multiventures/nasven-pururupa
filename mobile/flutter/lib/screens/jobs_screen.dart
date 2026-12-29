import 'package:flutter/material.dart';

/// Processing job lifecycle states matching `lib/types.ts` and Firestore schema.
enum JobStatus {
  queued,
  running,
  completed,
  failed,
  cancelled,
}

/// Immutable processing job record for real server/Firestore job sync.
class ProcessingJobItem {
  const ProcessingJobItem({
    required this.id,
    required this.kind,
    required this.label,
    required this.status,
    required this.progress,
    required this.provider,
    this.attempts = 0,
    this.errorMessage,
    this.updatedAt,
  });

  final String id;
  final String kind;
  final String label;
  final JobStatus status;
  final double progress;
  final String provider;
  final int attempts;
  final String? errorMessage;
  final DateTime? updatedAt;

  factory ProcessingJobItem.fromJson(Map<String, dynamic> json) {
    return ProcessingJobItem(
      id: (json['id'] as String?) ?? '',
      kind: (json['kind'] as String?) ?? 'unknown',
      label: (json['label'] as String?) ?? '',
      status: _parseStatus(json['status'] as String?),
      progress: ((json['progress'] as num?)?.toDouble() ?? 0.0)
          .clamp(0.0, 1.0)
          .toDouble(),
      provider: (json['provider'] as String?) ?? '',
      attempts: (json['attempts'] as num?)?.toInt() ?? 0,
      errorMessage: json['errorMessage'] as String?,
      updatedAt: json['updatedAt'] is String
          ? DateTime.tryParse(json['updatedAt'] as String)
          : null,
    );
  }

  static JobStatus _parseStatus(String? raw) {
    switch (raw) {
      case 'queued':
        return JobStatus.queued;
      case 'running':
        return JobStatus.running;
      case 'completed':
        return JobStatus.completed;
      case 'failed':
        return JobStatus.failed;
      case 'cancelled':
        return JobStatus.cancelled;
      default:
        return JobStatus.queued;
    }
  }
}

/// Honest Material 3 processing job queue screen (never shows fake jobs).
class JobsScreen extends StatefulWidget {
  const JobsScreen({
    super.key,
    required this.isHindi,
    this.jobs = const [],
    this.isLoading = false,
    this.onRefresh,
  });

  final bool isHindi;
  final List<ProcessingJobItem> jobs;
  final bool isLoading;
  final VoidCallback? onRefresh;

  @override
  State<JobsScreen> createState() => _JobsScreenState();
}

class _JobsScreenState extends State<JobsScreen> {
  JobStatus? _selectedFilter;

  String _statusLabel(JobStatus status) {
    switch (status) {
      case JobStatus.queued:
        return widget.isHindi ? 'कतारबद्ध (queued)' : 'Queued';
      case JobStatus.running:
        return widget.isHindi ? 'प्रगति पर (running)' : 'Running';
      case JobStatus.completed:
        return widget.isHindi ? 'पूर्ण (completed)' : 'Completed';
      case JobStatus.failed:
        return widget.isHindi ? 'विफल (failed)' : 'Failed';
      case JobStatus.cancelled:
        return widget.isHindi ? 'रद्द (cancelled)' : 'Cancelled';
    }
  }

  IconData _statusIcon(JobStatus status) {
    switch (status) {
      case JobStatus.queued:
        return Icons.schedule_outlined;
      case JobStatus.running:
        return Icons.sync_outlined;
      case JobStatus.completed:
        return Icons.check_circle_outline;
      case JobStatus.failed:
        return Icons.error_outline;
      case JobStatus.cancelled:
        return Icons.cancel_outlined;
    }
  }

  Color _statusForeground(JobStatus status, ColorScheme scheme) {
    switch (status) {
      case JobStatus.queued:
        return scheme.onSurfaceVariant;
      case JobStatus.running:
        return scheme.primary;
      case JobStatus.completed:
        return scheme.onPrimaryContainer;
      case JobStatus.failed:
        return scheme.onErrorContainer;
      case JobStatus.cancelled:
        return scheme.outline;
    }
  }

  Color _statusBackground(JobStatus status, ColorScheme scheme) {
    switch (status) {
      case JobStatus.queued:
        return scheme.surfaceContainerHighest;
      case JobStatus.running:
        return scheme.secondaryContainer;
      case JobStatus.completed:
        return scheme.primaryContainer;
      case JobStatus.failed:
        return scheme.errorContainer;
      case JobStatus.cancelled:
        return scheme.surfaceContainerLow;
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final filteredJobs = _selectedFilter == null
        ? widget.jobs
        : widget.jobs.where((job) => job.status == _selectedFilter).toList();

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.isHindi ? 'प्रोसेसिंग जॉब्स' : 'Processing Jobs',
                    style: Theme.of(context)
                        .textTheme
                        .titleLarge
                        ?.copyWith(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    widget.isHindi
                        ? 'केवल वास्तविक सर्वर/Firestore जॉब्स दिखते हैं — कोई नकली या डेमो जॉब नहीं।'
                        : 'Only real server/Firestore jobs are shown — no fake or demo jobs.',
                    style: Theme.of(context)
                        .textTheme
                        .bodyMedium
                        ?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
            if (widget.onRefresh != null)
              IconButton(
                tooltip: widget.isHindi ? 'रीफ़्रेश करें' : 'Refresh',
                onPressed: widget.isLoading ? null : widget.onRefresh,
                icon: const Icon(Icons.refresh),
              ),
          ],
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            FilterChip(
              label: Text(
                widget.isHindi
                    ? 'सभी (${widget.jobs.length})'
                    : 'All (${widget.jobs.length})',
              ),
              selected: _selectedFilter == null,
              onSelected: (_) => setState(() => _selectedFilter = null),
            ),
            for (final status in JobStatus.values)
              FilterChip(
                label: Text(
                  '${_statusLabel(status)} (${widget.jobs.where((j) => j.status == status).length})',
                ),
                selected: _selectedFilter == status,
                onSelected: (selected) {
                  setState(() => _selectedFilter = selected ? status : null);
                },
              ),
          ],
        ),
        const SizedBox(height: 16),
        if (widget.isLoading)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 24),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (filteredJobs.isEmpty)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.work_history_outlined,
                    size: 44,
                    color: scheme.onSurfaceVariant,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    _selectedFilter == null
                        ? (widget.isHindi
                            ? 'अभी कोई प्रोसेसिंग जॉब नहीं है'
                            : 'No processing jobs yet')
                        : (widget.isHindi
                            ? 'इस स्थिति में कोई जॉब नहीं है'
                            : 'No jobs in this status'),
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .titleMedium
                        ?.copyWith(fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    widget.isHindi
                        ? 'जब एक्सट्रैक्शन, रेंडर या ट्रांसक्रिप्शन जॉब वास्तविक सर्वर पर शुरू होंगे, तो उनकी स्थिति यहाँ दिखेगी।'
                        : 'Real extraction, render, or transcription jobs will appear here once started on the server.',
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .bodyMedium
                        ?.copyWith(color: scheme.onSurfaceVariant),
                  ),
                  const SizedBox(height: 12),
                  Chip(
                    avatar: const Icon(Icons.info_outline, size: 16),
                    label: Text(
                      widget.isHindi
                          ? 'लाइव जॉब सिंक लंबित (Phase 2)'
                          : 'Live job sync pending (Phase 2)',
                    ),
                  ),
                ],
              ),
            ),
          )
        else
          for (final job in filteredJobs)
            Card(
              margin: const EdgeInsets.only(bottom: 12),
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          _statusIcon(job.status),
                          color: _statusForeground(job.status, scheme),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                job.label.isNotEmpty ? job.label : job.kind,
                                style: Theme.of(context)
                                    .textTheme
                                    .titleSmall
                                    ?.copyWith(fontWeight: FontWeight.w600),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${job.provider} · ${job.kind}',
                                style: Theme.of(context)
                                    .textTheme
                                    .bodySmall
                                    ?.copyWith(color: scheme.onSurfaceVariant),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 10,
                            vertical: 4,
                          ),
                          decoration: BoxDecoration(
                            color: _statusBackground(job.status, scheme),
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Text(
                            _statusLabel(job.status),
                            style: Theme.of(context)
                                .textTheme
                                .labelSmall
                                ?.copyWith(
                                  color: _statusForeground(job.status, scheme),
                                  fontWeight: FontWeight.w600,
                                ),
                          ),
                        ),
                      ],
                    ),
                    if (job.status == JobStatus.running ||
                        job.status == JobStatus.queued) ...[
                      const SizedBox(height: 12),
                      LinearProgressIndicator(
                        value: job.status == JobStatus.queued &&
                                job.progress <= 0
                            ? null
                            : job.progress.clamp(0.0, 1.0).toDouble(),
                      ),
                    ],
                    if (job.errorMessage != null &&
                        job.errorMessage!.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      Text(
                        job.errorMessage!,
                        style: Theme.of(context)
                            .textTheme
                            .bodySmall
                            ?.copyWith(color: scheme.error),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Text(
                      widget.isHindi
                          ? 'प्रयास: ${job.attempts} · ID: ${job.id}'
                          : 'Attempts: ${job.attempts} · ID: ${job.id}',
                      style: Theme.of(context)
                          .textTheme
                          .bodySmall
                          ?.copyWith(color: scheme.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            ),
      ],
    );
  }
}
