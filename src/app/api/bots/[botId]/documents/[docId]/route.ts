import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vectorStore } from "@/lib/vectorStore";

export const runtime = "nodejs";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string; docId: string }> }
) {
  const { botId, docId } = await params;

  const document = db
    .prepare(`SELECT id FROM documents WHERE id = ? AND bot_id = ?`)
    .get(docId, botId);
  if (!document) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  vectorStore.deleteByDocument(docId);
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(docId);
  return NextResponse.json({ ok: true });
}
