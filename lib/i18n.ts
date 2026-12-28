import type { Locale } from './types';

export const UI_STRINGS = {
  hi: {
    brand: 'पुरुरूपा',
    navDashboard: 'डैशबोर्ड',
    navStudio: 'स्टूडियो',
    navAI: 'AI टूल्स',
    navJobs: 'कतार',
    navAccount: 'खाता व नियम',
    newProject: 'नया प्रोजेक्ट',
    openStudio: 'स्टूडियो खोलें',
    createProject: 'नया प्रोजेक्ट बनाएँ',
    heroKicker: 'नस्वेन पुरुरूपा · ऋग्वेद 6.47.18 से प्रेरित · Phase 1 स्थानीय संस्करण',
    heroTitle: 'आम लोगों के लिए सरल, सुरक्षित AI मीडिया निर्माण एवं संपादन स्टूडियो',
    heroSubtitle:
      'अपनी तस्वीरें, वीडियो, ऑडियो और सबटाइटल सीधे ब्राउज़र में संपादित करें — IndexedDB स्थानीय सहेजन, क्रॉप, रीसाइज़, ट्रिम, ऑडियो क्लीनअप, SRT/VTT और सर्वर-साइड वॉइसओवर के साथ।',
    searchPlaceholder: 'प्रोजेक्ट खोजें…',
    templatesTitle: 'त्वरित टेम्पलेट',
    quickToolsTitle: 'त्वरित उपकरण',
    yourProjects: 'आपके प्रोजेक्ट',
    demoLabel: 'डेमो सैंपल',
    loadDemoProjects: 'डेमो प्रोजेक्ट लोड करें',
    emptyProjectsTitle: 'अभी कोई प्रोजेक्ट नहीं है',
    emptyProjectsHint: 'अपना नया प्रोजेक्ट बनाएँ या अभ्यास के लिए डेमो सैंपल लोड करें।',
    undo: 'पूर्ववत करें',
    redo: 'फिर से करें',
    savedLocal: 'स्वतः सहेजा गया',
    saving: 'सहेज रहा है…',
    lightMode: 'लाइट',
    darkMode: 'डार्क',
    footerLeft: 'NASVEN Pururupa (नस्वेन पुरुरूपा) · pururupa.nasven.com',
    footerRight: 'PolyForm Noncommercial 1.0.0 (source-available) · ब्रांड उपयोग हेतु अलग अनुमति आवश्यक',
  },
  en: {
    brand: 'Pururupa',
    navDashboard: 'Dashboard',
    navStudio: 'Studio',
    navAI: 'AI Tools',
    navJobs: 'Queue',
    navAccount: 'Account & Docs',
    newProject: 'New Project',
    openStudio: 'Open Studio',
    createProject: 'Create Project',
    heroKicker: 'NASVEN Pururupa · Inspired by Rigveda 6.47.18 · Phase 1 Local Edition',
    heroTitle: 'Simple, safe AI media creation and editing studio for everyone',
    heroSubtitle:
      'Edit images, video, audio, and subtitles directly in your browser with IndexedDB persistence, crop, resize, trim, audio cleanup, SRT/VTT, and server-side voiceover.',
    searchPlaceholder: 'Search projects…',
    templatesTitle: 'Quick Templates',
    quickToolsTitle: 'Quick Tools',
    yourProjects: 'Your Projects',
    demoLabel: 'Demo Sample',
    loadDemoProjects: 'Load Demo Projects',
    emptyProjectsTitle: 'No projects yet',
    emptyProjectsHint: 'Create a new project or load starter demo samples to explore.',
    undo: 'Undo',
    redo: 'Redo',
    savedLocal: 'Autosaved locally',
    saving: 'Saving…',
    lightMode: 'Light',
    darkMode: 'Dark',
    footerLeft: 'NASVEN Pururupa · pururupa.nasven.com',
    footerRight: 'PolyForm Noncommercial 1.0.0 (source-available) · Separate license required for brand use',
  },
} as const;

export type UIStringKey = keyof typeof UI_STRINGS.hi;

export function t(locale: Locale, key: UIStringKey): string {
  return UI_STRINGS[locale]?.[key] ?? UI_STRINGS.hi[key];
}
