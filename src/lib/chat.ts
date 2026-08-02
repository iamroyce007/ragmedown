import { db } from "./db";
import { embedText, streamChat } from "./gemini";
import { vectorStore } from "./vectorStore";
import type { Bot, ChatMessage, ScoredChunk } from "./types";

/**
 * The sources payload is written ahead of the answer on the same stream, as
 * `MARKER<json>\n`.
 *
 * A newline ends it rather than a second marker. The payload carries excerpts
 * of the user's own documents, so a document containing the marker text closed
 * the prefix early: the JSON was cut mid-string and failed to parse, the answer
 * lost its citations, and the tail of the payload was rendered to the reader as
 * part of the reply. `JSON.stringify` escapes a literal newline to a two-character
 * `\n`, so no excerpt can produce the terminator no matter what it contains.
 */
const SOURCES_MARKER = "__RAGMEDOWN_SOURCES__";

export function encodeSourcesPrefix(sources: ScoredChunk[]): string {
  const payload = sources.map((s) => ({
    id: s.id,
    documentId: s.documentId,
    filename: s.filename,
    score: Math.round(s.score * 1000) / 1000,
    excerpt: s.content.slice(0, 200),
  }));
  return `${SOURCES_MARKER}${JSON.stringify(payload)}\n`;
}

export interface DecodedSource {
  id: string;
  documentId: string;
  filename?: string;
  score: number;
  excerpt: string;
}

export function splitSourcesPrefix(raw: string): {
  sources: DecodedSource[];
  rest: string;
} {
  if (!raw.startsWith(SOURCES_MARKER)) return { sources: [], rest: raw };
  const end = raw.indexOf("\n", SOURCES_MARKER.length);
  if (end === -1) return { sources: [], rest: "" };
  const json = raw.slice(SOURCES_MARKER.length, end);
  const rest = raw.slice(end + 1);
  try {
    return { sources: JSON.parse(json), rest };
  } catch {
    return { sources: [], rest };
  }
}

export async function buildRagStream(params: {
  botId: string;
  question: string;
  history: ChatMessage[];
}): Promise<ReadableStream<Uint8Array>> {
  const { botId, question, history } = params;

  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;
  if (!bot) throw new Error("Bot not found");

  const queryEmbedding = await embedText(question, "RETRIEVAL_QUERY");
  const topChunks = vectorStore.search(botId, queryEmbedding, 5);
  const relevant = topChunks.filter((c) => c.score > 0.3);

  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      controller.enqueue(encoder.encode(encodeSourcesPrefix(relevant)));
      try {
        for await (const piece of streamChat({
          systemPrompt: bot.system_prompt,
          contextChunks: relevant,
          history,
          question,
        })) {
          controller.enqueue(encoder.encode(piece));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        controller.enqueue(encoder.encode(`\n\n[error: ${message}]`));
      } finally {
        controller.close();
      }
    },
  });
}
