import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      code: 'APPROVAL_REQUIRED',
      error:
        'मूल AI वीडियो निर्माण (gemini-omni-1.2-flash) सशुल्क API श्रेणी में है। डायरेक्टर अनुमोदन और लागत कैप सेट होने के बाद Phase 2 में इसे चालू किया जाएगा।',
    },
    { status: 503 }
  );
}
