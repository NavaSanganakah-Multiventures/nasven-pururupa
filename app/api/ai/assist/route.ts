import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { getGeminiClient } from '@/lib/gemini-server';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { redactSecrets } from '@/lib/redact';

const assistSchema = z.object({
  task: z.enum(['script', 'titles', 'subtitle_polish', 'edit_plan']),
  prompt: z.string().trim().min(5, 'कम से कम 5 अक्षरों का विवरण लिखें।').max(2000),
  language: z.enum(['hi', 'en']).default('hi'),
});

const TASK_INSTRUCTIONS: Record<z.infer<typeof assistSchema>['task'], string> = {
  script: 'एक सरल, स्पष्ट और रोचक लघु वीडियो स्क्रिप्ट तैयार करें।',
  titles: '5 संक्षिप्त, विश्वसनीय और आकर्षक शीर्षक व 1 छोटा विवरण सुझाएँ।',
  subtitle_polish: 'दिए गए सबटाइटल पाठ को पढ़ने में सरल, सटीक और संक्षिप्त बनाएँ।',
  edit_plan: 'शुरुआती उपयोगकर्ता के लिए क्रॉप, ट्रिम, ऑडियो और सबटाइटल की चरण-दर-चरण संपादन योजना दें।',
};

export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json(
      { code: 'FORBIDDEN_ORIGIN', error: 'अमान्य अनुरोध स्रोत।' },
      { status: 403 }
    );
  }

  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    const parsed = assistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'अमान्य अनुरोध।' },
        { status: 400 }
      );
    }

    const ai = getGeminiClient();
    const langInstruction =
      parsed.data.language === 'hi'
        ? 'उत्तर स्पष्ट, सरल हिंदी (देवनागरी) में दें।'
        : 'Respond clearly in plain English.';

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: parsed.data.prompt,
      system_instruction: `आप NASVEN Pururupa के मीडिया संपादन सहायक हैं। ${TASK_INSTRUCTIONS[parsed.data.task]} ${langInstruction} किसी भी कॉपीराइट उल्लंघन या भ्रामक प्रतिरूपण को बढ़ावा न दें।`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      return NextResponse.json(
        { error: 'मॉडल से कोई टेक्स्ट उत्तर प्राप्त नहीं हुआ।' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      text,
      model: 'gemini-helium',
      task: parsed.data.task,
    });
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'AI सहायता सेवा अभी उपलब्ध नहीं है।';
    const message = redactSecrets(raw);
    const isKeyMissing = raw.includes('GEMINI_API_KEY');
    return NextResponse.json(
      { code: isKeyMissing ? 'CONFIG_MISSING' : 'UPSTREAM_ERROR', error: message },
      { status: isKeyMissing ? 503 : 500 }
    );
  }
}
