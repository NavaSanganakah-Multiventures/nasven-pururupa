import { NextResponse } from 'next/server';
import { AI_CAPABILITIES } from '@/lib/ai-providers';
import { isPaidModelsEnabled } from '@/lib/gemini-server';

export async function GET() {
  const paidEnabled = isPaidModelsEnabled();
  const hasGeminiKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );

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
