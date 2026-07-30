import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ingestDocument } from "@/lib/ingest";
import { SUPPORTED_EXTENSIONS } from "@/lib/extract";
import type { DocumentRow } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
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
