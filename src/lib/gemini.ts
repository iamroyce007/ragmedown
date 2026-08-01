import { GoogleGenerativeAI } from "@google/generative-ai";
import type { ChatMessage, ScoredChunk } from "./types";

const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || "gemini-flash-latest";

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not set. Add it to .env.local (see .env.example)."
    );
  }
  return new GoogleGenerativeAI(apiKey);
}

export async function embedText(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT"
): Promise<number[]> {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: EMBEDDING_MODEL });
  const result = await model.embedContent({
    content: { role: "user", parts: [{ text }] },
    taskType: taskType as never,
  });
  return result.embedding.values;
}

/**
 * Embeds sequentially, spacing requests to stay under Gemini free-tier RPM
 * limits.
 *
 * The free tier allows roughly 100 embedding requests/minute, so consecutive
 * calls need ~600ms between them; 650ms leaves a little headroom for clock
 * and network jitter. On a paid key this pacing is pure latency - set
 * GEMINI_EMBED_DELAY_MS=0 to remove it, or any millisecond value to retune.
 */
const EMBED_DELAY_MS = Number(process.env.GEMINI_EMBED_DELAY_MS ?? 650);

export async function embedBatch(
  texts: string[],
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY" = "RETRIEVAL_DOCUMENT"
): Promise<number[][]> {
  const delay = Number.isFinite(EMBED_DELAY_MS) ? Math.max(0, EMBED_DELAY_MS) : 100;
  const results: number[][] = [];
  for (const [i, text] of texts.entries()) {
    // Not before the first call, and not after the last: the delay only has to
    // separate consecutive requests.
    if (i > 0 && delay > 0) {
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    results.push(await embedText(text, taskType));
  }
  return results;
}

function buildPrompt(
  systemPrompt: string,
  contextChunks: ScoredChunk[],
  history: ChatMessage[],
  question: string
) {
  const context = contextChunks
    .map((c, i) => `[${i + 1}] (source: ${c.filename ?? "document"})\n${c.content}`)
    .join("\n\n");

  const historyText = history
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  return `${systemPrompt || "You are a helpful assistant that answers questions using only the provided context."}

Answer the user's question using ONLY the context below. If the answer isn't in the context, say you don't know based on the available documents. Cite sources inline using [1], [2], etc. matching the context numbering.

Context:
${context || "(no relevant context found)"}

${historyText ? `Conversation so far:\n${historyText}\n` : ""}
User: ${question}
Assistant:`;
}

export async function* streamChat(params: {
  systemPrompt: string;
  contextChunks: ScoredChunk[];
  history: ChatMessage[];
  question: string;
}): AsyncGenerator<string> {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: CHAT_MODEL });
  const prompt = buildPrompt(
    params.systemPrompt,
    params.contextChunks,
    params.history,
    params.question
  );

  const result = await model.generateContentStream(prompt);
  for await (const chunk of result.stream) {
    const text = chunk.text();
    if (text) yield text;
  }
}
