import { randomUUID } from "node:crypto";
import { db } from "./db";
import { cosineSimilarity, fromBuffer, toBuffer } from "./embedding";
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
