import { GoogleGenAI } from '@google/genai';

function ensureKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY कॉन्फ़िगर नहीं है। कृपया Settings > Secrets में API कुंजी सेट करें।');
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
