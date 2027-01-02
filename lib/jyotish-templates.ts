/**
 * NASVEN Pururupa — ज्योतिष सामग्री templates (Roadmap Issue #31, P1).
 *
 * Pururupa की भूमिका केवल ज्योतिष सामग्री बनाने और अनुमोदन का studio है:
 * ग्राहक data, गणना और wallet `nasven-system` में रहते हैं। इसलिए हर
 * template में शास्त्रीय स्रोत (उपयोगकर्ता/brief से प्राप्त) अनिवार्य है —
 * मॉडल स्वयं श्लोक, तिथि या गणना गढ़ नहीं सकता। हर template का
 * दावा-सीमा (claim boundary) स्पष्ट है, और अनुमोदन स्थिति डिफ़ॉल्ट
 * `draft` है: संस्थापक अनुमोदन के बिना कोई सामग्री publish नहीं होती
 * (social publishing इस चरण में जानबूझकर नहीं है)।
 */

export const JYOTISH_TEMPLATE_IDS = [
  'grah-bhava-shiksha',
  'dainik-panchang',
  'tithi-tyohar',
  'granth-shlok-vyakhya',
  'prashn-uttar-reel',
] as const;

export type JyotishTemplateId = (typeof JYOTISH_TEMPLATE_IDS)[number];

/** सामग्री अनुमोदन स्थिति। नया ड्राफ़्ट हमेशा `draft` से शुरू होता है। */
export type JyotishApprovalStatus = 'draft' | 'pending_approval' | 'approved' | 'rejected';

export const JYOTISH_APPROVAL_STATUSES = [
  'draft',
  'pending_approval',
  'approved',
  'rejected',
] as const;

export function isJyotishApprovalStatus(value: string | undefined | null): value is JyotishApprovalStatus {
  return typeof value === 'string' && (JYOTISH_APPROVAL_STATUSES as readonly string[]).includes(value);
}

export const JYOTISH_APPROVAL_LABELS_HI: Record<JyotishApprovalStatus, string> = {
  draft: 'ड्राफ़्ट',
  pending_approval: 'अनुमोदन हेतु लंबित',
  approved: 'स्वीकृत',
  rejected: 'सुधार हेतु लौटाया गया',
};

export const JYOTISH_APPROVAL_LABELS_EN: Record<JyotishApprovalStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  approved: 'Approved',
  rejected: 'Returned for fixes',
};

export interface JyotishTemplate {
  id: JyotishTemplateId;
  titleHi: string;
  titleEn: string;
  purposeHi: string;
  /** उपयोगकर्ता को कौन-सा शास्त्रीय स्रोत देना आवश्यक है। */
  sourceRequirementHi: string;
  sourceRequirementEn: string;
  /** स्क्रिप्ट के अनुभाग, क्रम में। */
  sectionsHi: readonly string[];
  durationSec: { min: number; max: number };
  /** इस template में क्या दावा नहीं किया जा सकता। */
  claimBoundaryHi: string;
  claimBoundaryEn: string;
  defaultHashtags: readonly string[];
  approvalStatus: JyotishApprovalStatus;
}

export const JYOTISH_TEMPLATES: readonly JyotishTemplate[] = [
  {
    id: 'grah-bhava-shiksha',
    titleHi: 'ग्रह और भाव शिक्षा',
    titleEn: 'Planet & House Education',
    purposeHi: 'किसी ग्रह के भावगत अर्थ को शैक्षणिक रूप में समझाना।',
    sourceRequirementHi:
      'ग्रह, भाव और संबंधित शास्त्रीय संदर्भ लिखें (जैसे ग्रंथ का नाम, अध्याय/श्लोक या आधार-टिप्पणी)।',
    sourceRequirementEn:
      'Write the planet, house, and the classical reference (such as text name, chapter/verse, or basis note).',
    sectionsHi: [
      'जिज्ञासा प्रश्न (hook)',
      'ग्रह का परिचय',
      'भाव में अर्थ',
      'सामान्य प्रवृत्ति — शैक्षणिक रूप में',
      'सार और सावधानी',
    ],
    durationSec: { min: 45, max: 90 },
    claimBoundaryHi:
      'किसी व्यक्ति के जीवन की निश्चित भविष्यवाणी न करें। विवाह, स्वास्थ्य, धन-हानि या करियर के परिणाम की गारंटी न दें। केवल सामान्य शैक्षणिक प्रवृत्तियाँ बताएँ।',
    claimBoundaryEn:
      'Do not make definite predictions about any person. Never guarantee outcomes about marriage, health, wealth loss, or career. Present only general educational tendencies.',
    defaultHashtags: ['#ज्योतिषशिक्षा', '#ग्रहभाव', '#वैदिकज्योतिष'],
    approvalStatus: 'draft',
  },
  {
    id: 'dainik-panchang',
    titleHi: 'दैनिक पंचांग',
    titleEn: 'Daily Panchang',
    purposeHi: 'दिन की तिथि, वार और स्रोतगत पंचांग विवरण प्रस्तुत करना।',
    sourceRequirementHi:
      'दिनांक और स्थान के साथ पंचांग स्रोत लिखें (जैसे "14 जनवरी 2027, वाराणसी — <स्रोत का नाम>")। गणना स्वयं न बनाई जाए।',
    sourceRequirementEn:
      'Write the panchang source with date and place (e.g. "14 Jan 2027, Varanasi — <source name>"). Do not invent the calculation.',
    sectionsHi: [
      'तिथि और वार',
      'सूर्योदय और सूर्यास्त (केवल स्रोत में दिए हों तभी)',
      'शुभ मुहूर्त (केवल स्रोतगत)',
      'राहुकाल (केवल स्रोतगत)',
      'आज का शैक्षणिक संदेश',
    ],
    durationSec: { min: 30, max: 60 },
    claimBoundaryHi:
      'पंचांग गणना स्वयं न गढ़ें; केवल दिए गए स्रोत से लिखें। स्थान और अयनांश/मत अलग हो सकता है — यह सीमा स्पष्ट करें। मुहूर्त को व्यक्तिगत सफलता की गारंटी न कहें।',
    claimBoundaryEn:
      'Never invent panchang calculations; write only from the given source. Place and ayanamsha conventions can differ — state this limit. Never present a muhurta as a guarantee of personal success.',
    defaultHashtags: ['#दैनिकपंचांग', '#पंचांग', '#तिथि'],
    approvalStatus: 'draft',
  },
  {
    id: 'tithi-tyohar',
    titleHi: 'तिथि और त्योहार',
    titleEn: 'Tithi & Festival',
    purposeHi: 'त्योहार की तिथि, समय-सीमा और शैक्षणिक महत्त्व समझाना।',
    sourceRequirementHi:
      'त्योहार का नाम और तिथि-निर्णय का स्रोत लिखें (वर्ष/स्थान सहित पंचांग या निर्णय-संदर्भ)।',
    sourceRequirementEn:
      'Write the festival name and the source of the tithi decision (panchang or decision reference with year and place).',
    sectionsHi: [
      'त्योहार का नाम',
      'तिथि और समय-सीमा (स्रोतगत)',
      'कथा और महत्त्व',
      'सामान्य विधि',
      'क्षेत्रीय मतभेद हो तो उसका उल्लेख',
    ],
    durationSec: { min: 30, max: 60 },
    claimBoundaryHi:
      'तिथि-निर्णय में मतभेद संभव है; एकमात्र सत्य होने का दावा न करें। व्रत/विधि के फल की गारंटी और स्वास्थ्य-चमत्कार के दावे न करें।',
    claimBoundaryEn:
      'Tithi decisions can differ across traditions; never claim one sole truth. Do not guarantee the fruit of a vow or rite, and avoid health or miracle claims.',
    defaultHashtags: ['#तिथित्योहार', '#त्योहार', '#पंचांग'],
    approvalStatus: 'draft',
  },
  {
    id: 'granth-shlok-vyakhya',
    titleHi: 'ग्रंथ-श्लोक व्याख्या',
    titleEn: 'Scripture Verse Explanation',
    purposeHi: 'शास्त्रीय श्लोक का शब्दार्थ और भावार्थ शैक्षणिक रूप में प्रस्तुत करना।',
    sourceRequirementHi:
      'मूल श्लोक अनिवार्य है — ग्रंथ का नाम, अध्याय और श्लोक संख्या सहित पूरा पाठ लिखें।',
    sourceRequirementEn:
      'The original verse is mandatory — write the full text with scripture name, chapter, and verse number.',
    sectionsHi: [
      'श्लोक पाठ',
      'शब्दार्थ',
      'भावार्थ',
      'प्रसंग',
      'आधुनिक संदर्भ (सावधानी सहित)',
    ],
    durationSec: { min: 60, max: 120 },
    claimBoundaryHi:
      'मूल पाठ न बदलें और नया श्लोक न गढ़ें। आधुनिक टीका की लंबी नकल न करें; अनुवाद को अपनी व्याख्या से अलग रखें। श्लोक के चमत्कारी फल का दावा न करें।',
    claimBoundaryEn:
      'Never alter the original text or invent a verse. Do not reproduce long modern commentary; keep translation separate from your explanation. Do not claim miraculous fruits of the verse.',
    defaultHashtags: ['#शास्त्रव्याख्या', '#श्लोक', '#वैदिकज्ञान'],
    approvalStatus: 'draft',
  },
  {
    id: 'prashn-uttar-reel',
    titleHi: 'प्रश्न-उत्तर Reel',
    titleEn: 'Question & Answer Reel',
    purposeHi: 'सामान्य ज्योतिष जिज्ञासा का शैक्षणिक उत्तर देना।',
    sourceRequirementHi:
      'उत्तर के शास्त्रीय आधार का संदर्भ लिखें (ग्रंथ/अध्याय या सामान्य शिक्षा-स्रोत)।',
    sourceRequirementEn:
      'Write the classical basis for the answer (scripture/chapter reference or a general education source).',
    sectionsHi: [
      'प्रश्न',
      'संक्षिप्त उत्तर',
      'शास्त्रीय आधार',
      'सीमा और अपवाद',
      'समाप्ति संदेश',
    ],
    durationSec: { min: 30, max: 60 },
    claimBoundaryHi:
      'व्यक्तिगत स्वास्थ्य, विवाह या आर्थिक प्रश्न पर निश्चित उत्तर न दें। सामान्य शिक्षा दें और आवश्यकता पड़ने पर योग्य विशेषज्ञ से परामर्श की सीमा बताएँ।',
    claimBoundaryEn:
      'Never give a definite answer to personal health, marriage, or money questions. Give general education and state the limit of consulting a qualified expert where needed.',
    defaultHashtags: ['#प्रश्नोत्तर', '#ज्योतिषज्ञान', '#वैदिकज्योतिष'],
    approvalStatus: 'draft',
  },
];

/** शास्त्रीय स्रोत के लिए न्यूनतम अर्थपूर्ण लंबाई (ग्रंथ/दिनांक-स्थान आदि)। */
export const JYOTISH_MIN_SOURCE_LENGTH = 12;

export function getJyotishTemplate(id: string): JyotishTemplate | null {
  return JYOTISH_TEMPLATES.find((template) => template.id === id) ?? null;
}

export function isJyotishTemplateId(value: string): value is JyotishTemplateId {
  return (JYOTISH_TEMPLATE_IDS as readonly string[]).includes(value);
}

export function hasValidJyotishSource(source: string | null | undefined): boolean {
  return typeof source === 'string' && source.trim().length >= JYOTISH_MIN_SOURCE_LENGTH;
}

/**
 * Jyotish script assist के लिए system instruction बनाता है।
 * स्रोत को verbatim उद्धृत किया जाता है ताकि मॉडल उसे आधार माने,
 * नया स्रोत/गणना गढ़े नहीं; दावा-सीमा और disclaimer अनिवार्य हैं।
 */
export function buildJyotishScriptInstruction(args: {
  template: JyotishTemplate;
  sourceCitation: string;
  language: 'hi' | 'en';
}): string {
  const { template, sourceCitation, language } = args;
  const sections = template.sectionsHi.map((section, index) => `${index + 1}. ${section}`).join('\n');
  const disclaimer =
    language === 'hi'
      ? 'अंत में एक पंक्ति जोड़ें: "यह सामग्री शैक्षणिक जानकारी है, व्यक्तिगत भविष्यवाणी नहीं।"'
      : 'End with one line: "This content is educational information, not a personal prediction."';
  const languageLine =
    language === 'hi'
      ? 'स्क्रिप्ट स्पष्ट, सरल हिंदी (देवनागरी) में लिखें।'
      : 'Write the script clearly in plain English.';

  return [
    'आप NASVEN Pururupa के ज्योतिष सामग्री सहायक हैं। केवल नीचे दिए गए टेम्पलेट के ढांचे में शैक्षणिक ज्योतिष स्क्रिप्ट का ड्राफ़्ट तैयार करें।',
    `टेम्पलेट: ${template.titleHi} — उद्देश्य: ${template.purposeHi}`,
    `शास्त्रीय स्रोत (उपयोगकर्ता-प्रदत्त; इसी को आधार मानें, नया स्रोत/श्लोक/तिथि/गणना न गढ़ें): "${sourceCitation.trim()}"`,
    `क्रमशः इन अनुभागों में लिखें:\n${sections}`,
    `दावा-सीमा (अनिवार्य) / Claim boundary: ${language === 'hi' ? template.claimBoundaryHi : template.claimBoundaryEn}`,
    'सार्वभौम नियम: निश्चित भविष्यवाणी, गारंटी या चमत्कार का दावा न करें। चिकित्सा, विवाह-निर्णय या निवेश की सलाह न दें। जो बात दिए गए स्रोत में न हो, उसे "स्रोत में उपलब्ध नहीं" कहें; अनिश्चित बात को अनिश्चित ही कहें।',
    disclaimer,
    languageLine,
  ].join('\n');
}
