import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { getGeminiAudioClient } from '@/lib/gemini-server';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { requirePaidAccessForSession } from '@/lib/paid-access';
import { redactSecrets } from '@/lib/redact';
import {
  MAX_TRANSCRIBE_BYTES,
  MAX_TRANSCRIBE_CONTENT_LENGTH,
  isContentLengthOverLimit,
  readBoundedFormData,
  RequestBodyTooLargeError,
  InvalidMultipartRequestError,
} from '@/lib/upload-limits';
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
]);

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

  if (isContentLengthOverLimit(req.headers.get('content-length'), MAX_TRANSCRIBE_CONTENT_LENGTH)) {
    return NextResponse.json(
      {
        code: 'PAYLOAD_TOO_LARGE',
        error: 'ऑडियो फ़ाइल का आकार 10 MB के भीतर होना चाहिए।',
      },
      { status: 413 }
    );
  }

  try {
    const formData = await readBoundedFormData(req, MAX_TRANSCRIBE_CONTENT_LENGTH);
    const file = formData.get('audio');
    const rightsConfirmed = formData.get('rightsConfirmed') === 'true';

    if (!rightsConfirmed) {
      return NextResponse.json(
        { error: 'ट्रांसक्रिप्शन से पहले ऑडियो अधिकार व सहमति की पुष्टि आवश्यक है।' },
        { status: 400 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'कृपया एक मान्य ऑडियो फ़ाइल अपलोड करें।' },
        { status: 400 }
      );
    }

    if (file.size <= 0) {
      return NextResponse.json(
        { error: 'ऑडियो फ़ाइल खाली नहीं होनी चाहिए।' },
        { status: 400 }
      );
    }

    if (file.size > MAX_TRANSCRIBE_BYTES) {
      return NextResponse.json(
        {
          code: 'PAYLOAD_TOO_LARGE',
          error: 'ऑडियो फ़ाइल का आकार 10 MB के भीतर होना चाहिए।',
        },
        { status: 413 }
      );
    }

    const mime = (file.type || 'audio/wav').toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(mime)) {
      return NextResponse.json(
        { error: `असमर्थित ऑडियो प्रारूप: ${mime}` },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Audio = buffer.toString('base64');

    const audioAi = getGeminiAudioClient();
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: base64Audio,
          mime_type: mime === 'audio/mp3' ? 'audio/mpeg' : mime,
        },
        {
          type: 'text',
          text: 'Transcribe this audio accurately in its original spoken language (Hindi/Devanagari if spoken in Hindi, English if English). Output clean punctuated transcript text only.',
        },
      ],
      store: false,
    });

    const transcript = interaction.output_text?.trim();
    if (!transcript) {
      return NextResponse.json(
        { error: 'ऑडियो से कोई स्पष्ट पाठ नहीं मिल सका।' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      transcript,
      model: 'gemini-3.5-transcribe',
    });
  } catch (err) {
    if (err instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        {
          code: 'PAYLOAD_TOO_LARGE',
          error: 'ऑडियो फ़ाइल का आकार 10 MB के भीतर होना चाहिए।',
        },
        { status: 413 }
      );
    }
    if (err instanceof InvalidMultipartRequestError) {
      return NextResponse.json(
        { code: 'INVALID_MULTIPART', error: 'कृपया एक मान्य ऑडियो फ़ाइल अपलोड करें।' },
        { status: 400 }
      );
    }
    const raw = err instanceof Error ? err.message : 'ट्रांसक्रिप्शन सेवा अभी उपलब्ध नहीं है।';
    const message = redactSecrets(raw);
    const isKeyMissing = raw.includes('GEMINI_API_KEY');
    return NextResponse.json(
      { code: isKeyMissing ? 'CONFIG_MISSING' : 'UPSTREAM_ERROR', error: message },
      { status: isKeyMissing ? 503 : 500 }
    );
  }
}
