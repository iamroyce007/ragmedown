import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vectorStore } from "@/lib/vectorStore";

export const runtime = "nodejs";

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string; docId: string }> }
) {
  const { docId } = await params;
  vectorStore.deleteByDocument(docId);
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(docId);
  return NextResponse.json({ ok: true });
}
