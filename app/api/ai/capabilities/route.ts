import { NextResponse } from 'next/server';
import { AI_CAPABILITIES } from '@/lib/ai-providers';
import { isPaidModelsEnabled } from '@/lib/gemini-server';
import { hasServerSecret } from '@/lib/server-secrets';

export async function GET() {
  const paidEnabled = isPaidModelsEnabled();
  const hasGeminiKey = hasServerSecret('GEMINI_API_KEY');

  return NextResponse.json({
    hasServerKey: hasGeminiKey,
    paidModelsEnabled: paidEnabled,
    editionMode: process.env.PURURUPA_EDITION_MODE || 'local',
    capabilities: AI_CAPABILITIES.map((cap) => ({
      ...cap,
      status:
        cap.status === 'approval_required' && paidEnabled ? 'live' : cap.status,
    })),
  });
}
