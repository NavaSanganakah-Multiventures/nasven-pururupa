import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';
import { isAllowedRequestOrigin } from '@/lib/oauth';

export async function POST(req: NextRequest) {
  if (!isAllowedRequestOrigin(req.headers.get('origin') ?? undefined)) {
    return NextResponse.json(
      { code: 'FORBIDDEN_ORIGIN', error: 'अमान्य अनुरोध स्रोत।' },
      { status: 403 }
    );
  }

  const auth = await requireAuthenticatedSessionAsync(req);
  if (!auth.ok) return auth.response;

  return NextResponse.json(
    {
      code: 'APPROVAL_REQUIRED',
      error:
        'मूल AI वीडियो निर्माण (gemini-omni-1.2-flash) सशुल्क API श्रेणी में है। डायरेक्टर अनुमोदन और लागत कैप सेट होने के बाद Phase 2 में इसे चालू किया जाएगा।',
    },
    { status: 503 }
  );
}
