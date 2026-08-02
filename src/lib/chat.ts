import { db } from "./db";
import { embedText, streamChat } from "./gemini";
import { vectorStore } from "./vectorStore";
import { encodeSourcesPrefix } from "./sourcesPrefix";
import type { Bot, ChatMessage } from "./types";

export { encodeSourcesPrefix, splitSourcesPrefix } from "./sourcesPrefix";
export type { DecodedSource } from "./sourcesPrefix";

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
