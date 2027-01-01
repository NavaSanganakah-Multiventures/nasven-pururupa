import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { getGeminiClient } from '@/lib/gemini-server';
import {
  JYOTISH_TEMPLATE_IDS,
  buildJyotishScriptInstruction,
  getJyotishTemplate,
  hasValidJyotishSource,
} from '@/lib/jyotish-templates';
import { isAllowedRequestOrigin } from '@/lib/oauth';
import { requirePaidAccessForSession } from '@/lib/paid-access';
import { redactSecrets } from '@/lib/redact';
import { recordShadowUsageSession } from '@/lib/usage-recorder';

const ASSIST_METERING_MODEL_ID = 'assist-fast-v1';

const assistSchema = z.object({
  task: z.enum(['script', 'titles', 'subtitle_polish', 'edit_plan']),
  prompt: z.string().trim().min(5, 'कम से कम 5 अक्षरों का विवरण लिखें।').max(2000),
  language: z.enum(['hi', 'en']).default('hi'),
  jyotishTemplateId: z.enum(JYOTISH_TEMPLATE_IDS).optional(),
  sourceCitation: z.string().trim().max(500).optional(),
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

  // Paid-only studio: free plan नहीं है (संस्थापक निर्णय, Issue #31)।
  const paid = await requirePaidAccessForSession(auth.session);
  if (!paid.ok) return paid.response;

  const startedAtMs = Date.now();
  const recordAssistUsage = async (outcome: 'completed' | 'failed') => {
    try {
      await recordShadowUsageSession({
        ownerSub: auth.session.user.sub,
        modelId: ASSIST_METERING_MODEL_ID,
        startedAtMs,
        endedAtMs: Date.now(),
        outcome,
      });
    } catch (err) {
      console.warn(
        'Assist usage recording skipped:',
        redactSecrets(err instanceof Error ? err.message : String(err))
      );
    }
  };

  let aiAttempted = false;

  try {
    const body = await req.json();
    const parsed = assistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'अमान्य अनुरोध।' },
        { status: 400 }
      );
    }

    const jyotishTemplate = parsed.data.jyotishTemplateId
      ? getJyotishTemplate(parsed.data.jyotishTemplateId)
      : null;
    if (parsed.data.jyotishTemplateId) {
      if (!jyotishTemplate) {
        return NextResponse.json(
          { code: 'JYOTISH_TEMPLATE_NOT_FOUND', error: 'चुना गया ज्योतिष टेम्पलेट उपलब्ध नहीं है।' },
          { status: 400 }
        );
      }
      if (parsed.data.task !== 'script') {
        return NextResponse.json(
          {
            code: 'JYOTISH_TEMPLATE_REQUIRES_SCRIPT',
            error: 'ज्योतिष टेम्पलेट केवल स्क्रिप्ट कार्य के साथ उपयोग होता है।',
          },
          { status: 400 }
        );
      }
      if (!hasValidJyotishSource(parsed.data.sourceCitation)) {
        return NextResponse.json(
          {
            code: 'JYOTISH_SOURCE_REQUIRED',
            error: `ज्योतिष स्क्रिप्ट के लिए शास्त्रीय स्रोत आवश्यक है। ${jyotishTemplate.sourceRequirementHi}`,
          },
          { status: 400 }
        );
      }
    }

    const ai = getGeminiClient();
    const langInstruction =
      parsed.data.language === 'hi'
        ? 'उत्तर स्पष्ट, सरल हिंदी (देवनागरी) में दें।'
        : 'Respond clearly in plain English.';

    aiAttempted = true;
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: parsed.data.prompt,
      system_instruction: jyotishTemplate
        ? buildJyotishScriptInstruction({
            template: jyotishTemplate,
            sourceCitation: parsed.data.sourceCitation ?? '',
            language: parsed.data.language,
          })
        : `आप NASVEN Pururupa के मीडिया संपादन सहायक हैं। ${TASK_INSTRUCTIONS[parsed.data.task]} ${langInstruction} किसी भी कॉपीराइट उल्लंघन या भ्रामक प्रतिरूपण को बढ़ावा न दें।`,
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    const text = interaction.output_text?.trim();
    if (!text) {
      await recordAssistUsage('failed');
      return NextResponse.json(
        { error: 'मॉडल से कोई टेक्स्ट उत्तर प्राप्त नहीं हुआ।' },
        { status: 502 }
      );
    }

    await recordAssistUsage('completed');

    return NextResponse.json({
      text,
      model: 'gemini-helium',
      task: parsed.data.task,
      ...(jyotishTemplate
        ? {
            jyotishTemplateId: jyotishTemplate.id,
            jyotishTemplateTitleHi: jyotishTemplate.titleHi,
            // अनुमोदन workflow लागू होने तक हर Jyotish ड्राफ़्ट `draft` है।
            approvalStatus: jyotishTemplate.approvalStatus,
            sourceCitation: parsed.data.sourceCitation?.trim(),
            claimBoundaryHi: jyotishTemplate.claimBoundaryHi,
            claimBoundaryEn: jyotishTemplate.claimBoundaryEn,
          }
        : {}),
    });
  } catch (err) {
    // केवल वास्तविक AI प्रयास का usage दर्ज करें; parse/validation विफलताएँ नहीं।
    if (aiAttempted) await recordAssistUsage('failed');
    const raw = err instanceof Error ? err.message : 'AI सहायता सेवा अभी उपलब्ध नहीं है।';
    const message = redactSecrets(raw);
    const isKeyMissing = raw.includes('GEMINI_API_KEY');
    return NextResponse.json(
      { code: isKeyMissing ? 'CONFIG_MISSING' : 'UPSTREAM_ERROR', error: message },
      { status: isKeyMissing ? 503 : 500 }
    );
  }
}
