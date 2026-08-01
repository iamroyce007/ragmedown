import { NextRequest, NextResponse } from "next/server";
import { buildRagStream } from "@/lib/chat";
import { optionalString, readJsonObject } from "@/lib/http";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  const body = await readJsonObject(request);
  if (!body) {
    return NextResponse.json(
      { error: "Request body must be a JSON object" },
      { status: 400 }
    );
  }

  const question = optionalString(body, "question");
  const history: ChatMessage[] = Array.isArray(body.history)
    ? (body.history as ChatMessage[]).filter(
        (m): m is ChatMessage =>
          typeof m === "object" &&
          m !== null &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string"
      )
    : [];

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
