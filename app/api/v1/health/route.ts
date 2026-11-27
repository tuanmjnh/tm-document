import { NextResponse } from 'next/server';
import { hasGeminiApiKey } from '@/lib/gemini';

export async function GET() {
  return NextResponse.json({
    ok: true,
    data: {
      app: 'tm-document',
      status: 'healthy',
      aiConfigured: hasGeminiApiKey(),
      timestamp: new Date().toISOString(),
    },
  });
}
