import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ingestDocument } from "@/lib/ingest";
import { SUPPORTED_EXTENSIONS } from "@/lib/extract";
import type { DocumentRow } from "@/lib/types";

export const runtime = "nodejs";

/**
 * Upload ceiling. The whole file is read into a Buffer before extraction, so
 * without a limit a single large upload is an out-of-memory kill for the
 * server process - and this route needs no authentication to reach.
 * Override with RAGMEDOWN_MAX_UPLOAD_MB.
 */
const MAX_UPLOAD_MB = Math.max(1, Number(process.env.RAGMEDOWN_MAX_UPLOAD_MB ?? 20) || 20);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;

  const bot = db.prepare(`SELECT id FROM bots WHERE id = ?`).get(botId);
  if (!bot) {
    return NextResponse.json({ error: "Bot not found" }, { status: 404 });
  }

  const documents = db
    .prepare(`SELECT * FROM documents WHERE bot_id = ? ORDER BY created_at DESC`)
    .all(botId) as DocumentRow[];
  return NextResponse.json({ documents });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;

  const bot = db.prepare(`SELECT id FROM bots WHERE id = ?`).get(botId);
  if (!bot) {
    return NextResponse.json({ error: "Bot not found" }, { status: 404 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!file || !(file instanceof File)) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!SUPPORTED_EXTENSIONS.includes(ext)) {
    return NextResponse.json(
      {
        error: `Unsupported file type ".${ext}". Supported: ${SUPPORTED_EXTENSIONS.join(", ")}`,
      },
      { status: 400 }
    );
  }

  // Checked before arrayBuffer(), so an oversized upload is rejected without
  // ever being materialised in memory.
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      {
        error: `File is ${(file.size / 1024 / 1024).toFixed(1)} MB; the limit is ${MAX_UPLOAD_MB} MB.`,
      },
      { status: 413 }
    );
  }

  const documentId = randomUUID();
  const buffer = Buffer.from(await file.arrayBuffer());

  db.prepare(
    `INSERT INTO documents (id, bot_id, filename, mime_type, status)
     VALUES (?, ?, ?, ?, 'pending')`
  ).run(documentId, botId, file.name, file.type || "application/octet-stream");

  try {
    await ingestDocument({
      botId,
      documentId,
      buffer,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ingestion failed";
    const document = db
      .prepare(`SELECT * FROM documents WHERE id = ?`)
      .get(documentId) as DocumentRow;
    return NextResponse.json({ document, error: message }, { status: 422 });
  }

  const document = db
    .prepare(`SELECT * FROM documents WHERE id = ?`)
    .get(documentId) as DocumentRow;
  return NextResponse.json({ document }, { status: 201 });
}
