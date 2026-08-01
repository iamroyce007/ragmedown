import { randomUUID } from "node:crypto";
import { db } from "./db";
import type { ScoredChunk } from "./types";

/**
 * Storage-layer abstraction. Swap this implementation for a pgvector,
 * Pinecone, Qdrant, etc. backend without touching callers — they only
 * ever see `upsertChunks` / `search` / `deleteByDocument` / `deleteByBot`.
 */
export interface VectorStore {
  upsertChunks(
    botId: string,
    documentId: string,
    chunks: { content: string; embedding: number[] }[]
  ): void;
  search(botId: string, queryEmbedding: number[], topK: number): ScoredChunk[];
  deleteByDocument(documentId: string): void;
  deleteByBot(botId: string): void;
}

function toBuffer(vec: number[]): Buffer {
  return Buffer.from(new Float32Array(vec).buffer);
}

function fromBuffer(buf: Buffer): Float32Array {
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

function cosineSimilarity(a: Float32Array, b: number[]): number {
  // Cosine similarity is only defined for equal-length vectors. The loop ran
  // to b.length and indexed a[i] regardless: a stored vector shorter than the
  // query gave a[i] === undefined, so dot/na became NaN and the chunk sorted
  // unpredictably instead of being rejected. A stored vector *longer* than the
  // query was worse - no NaN, but na was summed over only part of the vector,
  // producing a wrong norm and a silently inflated score.
  //
  // Dimensions diverge in practice when GEMINI_EMBEDDING_MODEL is changed
  // after documents have already been ingested.
  if (a.length !== b.length) return 0;

  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < b.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

class SqliteVectorStore implements VectorStore {
  upsertChunks(
    botId: string,
    documentId: string,
    chunks: { content: string; embedding: number[] }[]
  ) {
    const insert = db.prepare(
      `INSERT INTO chunks (id, bot_id, document_id, chunk_index, content, embedding)
       VALUES (@id, @botId, @documentId, @chunkIndex, @content, @embedding)`
    );
    const insertMany = db.transaction((rows: typeof chunks) => {
      rows.forEach((chunk, i) => {
        insert.run({
          id: randomUUID(),
          botId,
          documentId,
          chunkIndex: i,
          content: chunk.content,
          embedding: toBuffer(chunk.embedding),
        });
      });
    });
    insertMany(chunks);
  }

  search(botId: string, queryEmbedding: number[], topK: number): ScoredChunk[] {
    const rows = db
      .prepare(
        `SELECT c.id, c.document_id as documentId, c.content, c.embedding, d.filename
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         WHERE c.bot_id = ?`
      )
      .all(botId) as {
      id: string;
      documentId: string;
      content: string;
      embedding: Buffer;
      filename: string;
    }[];

    const scored = rows.map((row) => ({
      id: row.id,
      documentId: row.documentId,
      content: row.content,
      filename: row.filename,
      score: cosineSimilarity(fromBuffer(row.embedding), queryEmbedding),
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }

  deleteByDocument(documentId: string) {
    db.prepare(`DELETE FROM chunks WHERE document_id = ?`).run(documentId);
  }

  deleteByBot(botId: string) {
    db.prepare(`DELETE FROM chunks WHERE bot_id = ?`).run(botId);
  }
}

export const vectorStore: VectorStore = new SqliteVectorStore();
