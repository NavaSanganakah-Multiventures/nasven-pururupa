import { GoogleGenAI } from '@google/genai';
import { getServerSecret } from './server-secrets';

function ensureKey(): string {
  const key = getServerSecret('GEMINI_API_KEY');
  if (!key) {
    throw new Error('GEMINI_API_KEY कॉन्फ़िगर नहीं है। कृपया .env.local या PURURUPA_SECRETS_JSON सीक्रेट में API कुंजी सेट करें।');
  }
  return key;
}

let defaultClient: GoogleGenAI | null = null;
let audioBetaClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = ensureKey();
  if (!defaultClient) {
    defaultClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return defaultClient;
}

export function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = ensureKey();
  if (!audioBetaClient) {
    audioBetaClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return audioBetaClient;
}

export function isPaidModelsEnabled(): boolean {
  return process.env.PURURUPA_ENABLE_PAID_AI_MODELS === 'true';
}
