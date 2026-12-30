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
        'टेक्स्ट-टू-इमेज निर्माण (gemini-3.1-flash-lite-image) सशुल्क API श्रेणी में है। डायरेक्टर के अनुमोदन और बिलिंग सत्यापन के बाद Phase 2 में इसे चालू किया जाएगा।',
    },
    { status: 503 }
  );
}
