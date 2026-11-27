import { NextResponse } from 'next/server';
import { OPERATIONS } from '@/shared/engine/registry';
import { hasGeminiApiKey } from '@/lib/gemini';

export async function GET() {
  const aiAvailable = hasGeminiApiKey();
  const operations = OPERATIONS.map((op) => ({
    ...op,
    available: op.needs?.includes('ai') ? true : true, // AI also works via client-side Ollama
    serverAiReady: aiAvailable,
  }));

  return NextResponse.json({
    ok: true,
    data: {
      app: 'tm-document',
      serverAiReady: aiAvailable,
      operations,
    },
  });
}
