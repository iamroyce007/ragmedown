import { db } from "./db";
import { embedText, streamChat } from "./gemini";
import { vectorStore } from "./vectorStore";
import type { Bot, ChatMessage, ScoredChunk } from "./types";

const SOURCES_MARKER = "__RAGMEDOWN_SOURCES__";

export function encodeSourcesPrefix(sources: ScoredChunk[]): string {
  const payload = sources.map((s) => ({
    id: s.id,
    documentId: s.documentId,
    filename: s.filename,
    score: Math.round(s.score * 1000) / 1000,
    excerpt: s.content.slice(0, 200),
  }));
  return `${SOURCES_MARKER}${JSON.stringify(payload)}${SOURCES_MARKER}\n`;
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
  const secondIdx = raw.indexOf(SOURCES_MARKER, SOURCES_MARKER.length);
  if (secondIdx === -1) return { sources: [], rest: raw };
  const json = raw.slice(SOURCES_MARKER.length, secondIdx);
  const rest = raw.slice(secondIdx + SOURCES_MARKER.length + 1);
  try {
    return { sources: JSON.parse(json), rest };
  } catch {
    return { sources: [], rest };
  }
}

/**
 * Thrown when the requested bot does not exist.
 *
 * A distinct type so route handlers can answer 404 for it: every failure out
 * of buildRagStream used to be reported as a 500, which told a caller with a
 * stale or mistyped bot id that the server was broken rather than that the
 * bot was gone.
 */
export class BotNotFoundError extends Error {
  constructor(botId: string) {
    super(`Bot not found: ${botId}`);
    this.name = "BotNotFoundError";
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
  if (!bot) throw new BotNotFoundError(botId);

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
