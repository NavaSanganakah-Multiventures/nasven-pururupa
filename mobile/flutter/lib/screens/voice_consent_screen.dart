import 'package:flutter/material.dart';

/// Consent-based voice cloning gate UI enforcing anti-impersonation safeguards.
///
/// Even when the user ticks the consent checkbox, generation stays disabled
/// until the paid Phase 2 voice cloning workflow receives Director approval.
class VoiceConsentScreen extends StatefulWidget {
  const VoiceConsentScreen({super.key, required this.isHindi});

  final bool isHindi;

  @override
  State<VoiceConsentScreen> createState() => _VoiceConsentScreenState();
}

class _VoiceConsentScreenState extends State<VoiceConsentScreen> {
  static const String _consentVersion = 'v1.0';
  bool _consentChecked = false;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final safeguards = widget.isHindi
        ? const [
            'केवल अपनी आवाज़ या लिखित अनुमति वाली आवाज़ का उपयोग करें।',
            'अन्य व्यक्तियों की नकल, भ्रम या धोखाधड़ी के लिए क्लोनिंग सख़्त वर्जित है।',
            'प्रत्येक AI-जनित ऑडियो आउटपुट में स्पष्ट प्रकटीकरण (AI disclosure) आवश्यक है।',
            'वक्ता कभी भी अपनी सहमति और आवाज़ नमूना हटाने का अनुरोध कर सकता है।',
          ]
        : const [
            'Use only your own voice or a voice with explicit written authorization.',
            'Impersonation, deception, or unauthorized cloning is strictly prohibited.',
            'Every AI-generated audio output must include a clear AI disclosure.',
            'Speakers may withdraw consent and request sample deletion at any time.',
          ];

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          widget.isHindi
              ? 'सहमति-आधारित वॉइस क्लोनिंग'
              : 'Consent-based Voice Cloning',
          style: Theme.of(context)
              .textTheme
              .titleLarge
              ?.copyWith(fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        Text(
          widget.isHindi
              ? 'सहमति सत्यापन व प्रतिरूपण-रोकथाम के बिना कोई आवाज़ मॉडल नहीं चलाया जाता।'
              : 'No voice model runs without explicit consent verification and anti-impersonation checks.',
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: scheme.onSurfaceVariant),
        ),
        const SizedBox(height: 16),
        Card(
          color: scheme.errorContainer,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
            side: BorderSide(color: scheme.error),
          ),
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(
                  Icons.warning_amber_rounded,
                  color: scheme.onErrorContainer,
                  size: 28,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        widget.isHindi
                            ? 'प्रतिरूपण-रोकथाम चेतावनी'
                            : 'Anti-Impersonation Warning',
                        style: Theme.of(context).textTheme.titleSmall?.copyWith(
                              color: scheme.onErrorContainer,
                              fontWeight: FontWeight.w700,
                            ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        widget.isHindi
                            ? 'किसी भी व्यक्ति की स्पष्ट अनुमति के बिना उसकी आवाज़ की नकल करना प्रतिबंधित है। अनधिकृत क्लोनिंग से खाता निलंबित हो सकता है।'
                            : 'Cloning any person’s voice without explicit permission is strictly prohibited. Unauthorized cloning may result in account suspension.',
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: scheme.onErrorContainer,
                            ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  widget.isHindi
                      ? 'अनिवार्य सुरक्षा मानक ($_consentVersion)'
                      : 'Mandatory Safeguards ($_consentVersion)',
                  style: Theme.of(context)
                      .textTheme
                      .titleMedium
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 10),
                for (final point in safeguards)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.verified_user_outlined,
                          size: 18,
                          color: scheme.primary,
                        ),
                        const SizedBox(width: 10),
                        Expanded(child: Text(point)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  controlAffinity: ListTileControlAffinity.leading,
                  value: _consentChecked,
                  onChanged: (value) {
                    setState(() => _consentChecked = value ?? false);
                  },
                  title: Text(
                    widget.isHindi
                        ? 'मैं पुष्टि करता/करती हूँ कि यह मेरी अपनी आवाज़ है या मेरे पास वक्ता की स्पष्ट लिखित सहमति है, और मैं प्रतिरूपण-रोकथाम नियमों का पालन करूँगा/करूँगी।'
                        : 'I confirm this is my own voice or I hold explicit written speaker consent, and I will comply with anti-impersonation safeguards.',
                  ),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Text(
                      widget.isHindi
                          ? 'डिफ़ॉल्ट रूप से अनचेक — यह चेकबॉक्स अभी किसी सर्वर मॉडल को चालू नहीं करता।'
                          : 'Unchecked by default — this checkbox does not trigger any server model yet.',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: scheme.onSurfaceVariant,
                          ),
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton.icon(
                  onPressed: null,
                  icon: const Icon(Icons.lock_outline),
                  label: Text(
                    widget.isHindi
                        ? 'अनुमोदन आवश्यक (Phase 2)'
                        : 'Approval Required (Phase 2)',
                  ),
                ),
                const SizedBox(height: 10),
                Text(
                  widget.isHindi
                      ? 'वॉइस क्लोनिंग सेवा डायरेक्टर अनुमोदन और प्राइवेट Python वर्कर डिप्लॉयमेंट तक निष्क्रिय है।'
                      : 'Voice cloning remains disabled until Phase 2 Director approval and private Python worker deployment.',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: scheme.onSurfaceVariant,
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
