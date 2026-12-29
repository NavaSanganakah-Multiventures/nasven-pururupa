import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedSessionAsync } from '@/lib/auth-guard';

export async function POST(req: NextRequest) {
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
