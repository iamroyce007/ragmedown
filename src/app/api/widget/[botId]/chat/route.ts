import { NextRequest, NextResponse } from "next/server";
import { BotNotFoundError, buildRagStream } from "@/lib/chat";
import type { ChatMessage } from "@/lib/types";

export const runtime = "nodejs";

/** Generous enough for a real question, small enough to bound the token bill. */
const MAX_QUESTION_CHARS = 4000;
/** buildPrompt only uses the last 6 turns; no reason to accept more. */
const MAX_HISTORY_TURNS = 6;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;

  // This endpoint is embeddable and CORS-open to *, so the body is fully
  // untrusted. Malformed JSON threw out of the handler as an unhandled 500
  // with a stack in the server log; it is a client error.
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON" },
      { status: 400, headers: CORS_HEADERS }
    );
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { error: "Request body must be a JSON object" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const raw = body as { question?: unknown; history?: unknown };
  const question =
    typeof raw.question === "string" ? raw.question.trim() : undefined;

  // Only the last 6 turns reach the prompt, but every byte of what is sent is
  // read and buffered first, and long turns inflate the token bill of a bot
  // whose owner is not the caller. Bound both count and length.
  const history: ChatMessage[] = Array.isArray(raw.history)
    ? (raw.history as ChatMessage[])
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
    return NextResponse.json(
      { error: "question is required" },
      { status: 400, headers: CORS_HEADERS }
    );
  }
  if (question.length > MAX_QUESTION_CHARS) {
    return NextResponse.json(
      { error: `question must be ${MAX_QUESTION_CHARS} characters or fewer` },
      { status: 413, headers: CORS_HEADERS }
    );
  }

  try {
    const stream = await buildRagStream({ botId, question, history });
    return new Response(stream, {
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
      },
    });
  } catch (err) {
    if (err instanceof BotNotFoundError) {
      return NextResponse.json(
        { error: "Bot not found" },
        { status: 404, headers: CORS_HEADERS }
      );
    }
    // This endpoint is CORS-open to *, so the caller is anyone who embedded
    // the widget - or anyone at all. Internal failure text belongs in the
    // server log, not in the response: the message here is whatever threw,
    // and "GEMINI_API_KEY is not set. Add it to .env.local" is a sentence
    // about the server's own configuration.
    console.error("widget chat failed", err);
    return NextResponse.json(
      { error: "Chat failed" },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
