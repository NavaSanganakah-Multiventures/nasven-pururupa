import { NextRequest, NextResponse } from 'next/server';
import { AI_CAPABILITIES } from '@/lib/ai-providers';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { isPaidModelsEnabled } from '@/lib/gemini-server';
import { hasServerSecret } from '@/lib/server-secrets';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) {
    return NextResponse.json({
      authenticated: false,
      hasServerKey: false,
      paidModelsEnabled: false,
      editionMode: process.env.PURURUPA_EDITION_MODE || 'local',
      capabilities: [],
    }, { status: 401 });
  }

  const paidEnabled = isPaidModelsEnabled();
  const hasGeminiKey = hasServerSecret('GEMINI_API_KEY');

  return NextResponse.json({
    authenticated: true,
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
