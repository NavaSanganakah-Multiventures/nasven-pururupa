import type { ConsentEvent, ProcessingJob, Project, UserPreferences } from './types';

export const CONSENT_VERSION = '2026-12-v1';

export const MARKETING_CONSENT_TEXT =
  'मैं NASVEN Pururupa से नए फ़ीचर्स, सुरक्षा अपडेट और वैकल्पिक शैक्षिक समाचार ईमेल द्वारा प्राप्त करने के लिए सहमत हूँ। मैं कभी भी यह सहमति वापस ले सकता/सकती हूँ।';

export function createDefaultPreferences(): UserPreferences {
  return {
    displayName: 'स्थानीय निर्माता',
    locale: 'hi',
    theme: 'light',
    authMode: 'local',
    marketingConsent: false, // ALWAYS unchecked by default
    consentVersion: CONSENT_VERSION,
    consentUpdatedAt: null,
    consentHistory: [],
    aiRightsConfirmed: false,
  };
}

export function updateMarketingConsent(
  prefs: UserPreferences,
  granted: boolean,
  source = 'account_preferences'
): UserPreferences {
  const now = new Date().toISOString();
  const event: ConsentEvent = {
    id: `consent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    granted,
    consentVersion: CONSENT_VERSION,
    source,
    createdAt: now,
  };

  return {
    ...prefs,
    marketingConsent: granted,
    consentVersion: CONSENT_VERSION,
    consentUpdatedAt: now,
    consentHistory: [event, ...prefs.consentHistory].slice(0, 50),
  };
}

export function exportAccountDataJson(params: {
  preferences: UserPreferences;
  projects: Project[];
  jobs: ProcessingJob[];
}): string {
  return JSON.stringify(
    {
      product: 'NASVEN Pururupa',
      exportedAt: new Date().toISOString(),
      editionMode: params.preferences.authMode,
      preferences: params.preferences,
      projects: params.projects.map((p) => ({
        ...p,
        // Avoid dumping transient blob URLs as permanent media pointers
        media: p.media.map((m) => ({
          ...m,
          url: m.url.startsWith('blob:') ? '[local-session-blob]' : m.url,
        })),
      })),
      jobs: params.jobs,
    },
    null,
    2
  );
}
