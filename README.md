# RAGmedown

A no-code platform for turning documents into an AI chatbot: upload files, get a
document-grounded chatbot, embed it on any site with one `<script>` tag.

This is a v1 slice of a much larger spec — see [Scope](#scope) below for what's in
and what's deliberately left out.

## Stack

- **Next.js 16** (App Router, TypeScript, Tailwind v4)
- **SQLite** (`better-sqlite3`) for bots, documents, and chunks — zero external
  services required to run locally
- **Gemini** for embeddings (`gemini-embedding-001`) and chat
  (`gemini-flash-latest`) — free-tier friendly
- A small `VectorStore` interface (`src/lib/vectorStore.ts`) abstracts storage —
  swap the SQLite cosine-similarity implementation for pgvector, Pinecone, Qdrant,
  etc. without touching any caller

## Getting started

```bash
npm install
cp .env.example .env.local
# add your GEMINI_API_KEY to .env.local — get one free at https://aistudio.google.com/apikey
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), create a chatbot, drag in a
PDF/DOCX/TXT/MD/HTML/CSV/JSON file, and ask it questions.

## How it works

1. **Upload** → `POST /api/bots/:botId/documents` extracts text (`pdf-parse`,
   `mammoth`, or plain read depending on file type), chunks it
   (`src/lib/chunk.ts`, paragraph/sentence-aware with overlap), embeds each chunk
   with Gemini, and stores the vectors in SQLite.
2. **Chat** → `POST /api/bots/:botId/chat` embeds the question, does cosine-
   similarity retrieval over the bot's chunks, and streams a Gemini answer that's
   instructed to cite sources inline (`[1]`, `[2]`, …).
3. **Embed** → `public/widget.js` is a dependency-free script. Given
   `data-bot-id`, it renders a floating chat bubble, fetches bot metadata from
   `/api/widget/:botId` (CORS-enabled), and streams answers from
   `/api/widget/:botId/chat`. Works on any site — plain HTML, React, WordPress,
   Webflow, whatever — because it's just a `<script>` tag.

## Project layout

```
src/lib/db.ts          SQLite connection + schema
src/lib/vectorStore.ts Storage abstraction (swap backend here)
src/lib/extract.ts      File → text
src/lib/chunk.ts        Text → chunks
src/lib/gemini.ts       Embeddings + streaming chat
src/lib/ingest.ts       Upload → extract → chunk → embed → store
src/lib/chat.ts         Retrieval + streamed response w/ source prefix
src/app/api/            REST endpoints (bots, documents, chat, public widget API)
src/app/bots/[botId]/   Dashboard: upload docs, test chat, embed snippet
public/widget.js        Embeddable chat widget
```

## Scope

Built: multi-format upload (PDF/DOCX/TXT/MD/HTML/CSV/JSON), chunking, Gemini
embeddings + chat, streaming answers with citations, a dashboard to manage bots
and documents, and a one-line embeddable widget.

Not built (out of scope for this slice, but the architecture leaves room for
them): OCR, the other 20+ data source connectors (Notion, GitHub, databases,
etc.), multiple vector DB / LLM / embedding provider backends, auth & multi-
tenancy, analytics, rate limiting, and the GraphQL/SDK surface. The storage and
provider code is isolated behind small interfaces specifically so these can be
added later without a rewrite.

## Notes

- Data lives in `.data/ragmedown.db` (gitignored). Delete it to reset.
- `GEMINI_EMBEDDING_MODEL` / `GEMINI_CHAT_MODEL` env vars override the default
  models if you want to point at different Gemini models.
