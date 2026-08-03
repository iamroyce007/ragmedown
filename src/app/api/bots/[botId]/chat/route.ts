import { NextRequest, NextResponse } from "next/server";
import { BotNotFoundError, buildRagStream } from "@/lib/chat";
import { optionalString, readJsonObject } from "@/lib/http";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";

/** Generous enough for a real question, small enough to bound the token bill. */
const MAX_QUESTION_CHARS = 4000;
/** buildPrompt only uses the last 6 turns; no reason to accept more. */
const MAX_HISTORY_TURNS = 6;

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
    ? (body.history as ChatMessage[])
        .filter(
          (m): m is ChatMessage =>
            typeof m === "object" &&
            m !== null &&
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string"
        )
        .slice(-MAX_HISTORY_TURNS)
        .map((m) => ({ ...m, content: m.content.slice(0, MAX_QUESTION_CHARS) }))
    : [];

  if (!question) {
    return NextResponse.json({ error: "question is required" }, { status: 400 });
  }
  if (question.length > MAX_QUESTION_CHARS) {
    return NextResponse.json(
      { error: `question must be ${MAX_QUESTION_CHARS} characters or fewer` },
      { status: 413 }
    );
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
    if (err instanceof BotNotFoundError) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }
    const message = err instanceof Error ? err.message : "Chat failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
