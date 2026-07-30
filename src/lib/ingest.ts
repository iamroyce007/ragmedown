import { db } from "./db";
import { extractText } from "./extract";
import { chunkText } from "./chunk";
import { embedBatch } from "./gemini";
import { vectorStore } from "./vectorStore";

export async function ingestDocument(params: {
  botId: string;
  documentId: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
}) {
  const { botId, documentId, buffer, filename, mimeType } = params;

  try {
    db.prepare(`UPDATE documents SET status = 'processing' WHERE id = ?`).run(
      documentId
    );

    const text = await extractText(buffer, filename, mimeType);
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error("No extractable text found in this file.");
    }

    const chunks = chunkText(trimmed, { chunkSize: 1000, overlap: 150 });
    if (chunks.length === 0) {
      throw new Error("Document produced no chunks after processing.");
    }

    const embeddings = await embedBatch(chunks, "RETRIEVAL_DOCUMENT");
    const rows = chunks.map((content, i) => ({
      content,
      embedding: embeddings[i],
    }));

    vectorStore.upsertChunks(botId, documentId, rows);

    db.prepare(
      `UPDATE documents SET status = 'ready', char_count = ?, chunk_count = ?, error = NULL WHERE id = ?`
    ).run(trimmed.length, chunks.length, documentId);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown ingestion error";
    db.prepare(
      `UPDATE documents SET status = 'error', error = ? WHERE id = ?`
    ).run(message, documentId);
    throw err;
  }
}
