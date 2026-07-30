import { NextRequest, NextResponse } from "next/server";
import { buildRagStream } from "@/lib/chat";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  const body = await request.json();
  const question = (body.question as string | undefined)?.trim();
  const history = (body.history as ChatMessage[] | undefined) ?? [];

  if (!question) {
    return NextResponse.json({ error: "question is required" }, { status: 400 });
  }

  try {
    const stream = await buildRagStream({ botId, question, history });
    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Chat failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
