import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { getGeminiAudioClient } from '@/lib/gemini-server';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { requirePaidAccessForSession } from '@/lib/paid-access';
import { redactSecrets } from '@/lib/redact';

const ttsSchema = z.object({
  text: z.string().trim().min(2, 'कृपया वॉइसओवर के लिए पाठ लिखें।').max(1200),
  voice: z.enum(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']).default('Kore'),
  language: z.enum(['hi-IN', 'en-US']).default('hi-IN'),
  style: z.string().trim().max(120).optional(),
  rightsConfirmed: z.literal(true, {
    message: 'वॉइसओवर बनाने से पहले अधिकार व गैर-प्रतिरूपण सहमति की पुष्टि आवश्यक है।',
  }),
});

export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json(
      { code: 'FORBIDDEN_ORIGIN', error: 'अमान्य अनुरोध स्रोत।' },
      { status: 403 }
    );
  }

  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  const paid = await requirePaidAccessForSession(auth.session);
  if (!paid.ok) return paid.response;

  try {
    const body = await req.json();
    const parsed = ttsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'अमान्य वॉइसओवर अनुरोध।' },
        { status: 400 }
      );
    }

    const audioAi = getGeminiAudioClient();
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: parsed.data.text,
          annotations: [
            {
              type: 'speech_metadata',
              style: parsed.data.style?.trim() || 'Clear, warm, natural narrator voice',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: parsed.data.language,
            voice: parsed.data.voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      return NextResponse.json(
        { error: 'वॉइसओवर ऑडियो प्राप्त नहीं हो सका।' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      model: 'gemini-3.8-flash-lite-tts',
      voice: parsed.data.voice,
      notice: 'यह AI-जनित आवाज़ है। इसे साझा करते समय स्पष्ट प्रकटीकरण रखें।',
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'वॉइसओवर सेवा अभी उपलब्ध नहीं है।';
    const message = redactSecrets(raw);
    const isKeyMissing = raw.includes('GEMINI_API_KEY');
    return NextResponse.json(
      { code: isKeyMissing ? 'CONFIG_MISSING' : 'UPSTREAM_ERROR', error: message },
      { status: isKeyMissing ? 503 : 500 }
    );
  }
}
