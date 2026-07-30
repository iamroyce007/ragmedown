import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { vectorStore } from "@/lib/vectorStore";
import type { Bot } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;
  if (!bot) {
    return NextResponse.json({ error: "Bot not found" }, { status: 404 });
  }
  return NextResponse.json({ bot });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  const body = await request.json();

  const existing = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Bot not found" }, { status: 404 });
  }

  const name = (body.name as string | undefined)?.trim() ?? existing.name;
  const systemPrompt =
    (body.systemPrompt as string | undefined) ?? existing.system_prompt;
  const welcomeMessage =
    (body.welcomeMessage as string | undefined) ?? existing.welcome_message;
  const primaryColor =
    (body.primaryColor as string | undefined) ?? existing.primary_color;

  db.prepare(
    `UPDATE bots SET name = ?, system_prompt = ?, welcome_message = ?, primary_color = ? WHERE id = ?`
  ).run(name, systemPrompt, welcomeMessage, primaryColor, botId);

  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as Bot;
  return NextResponse.json({ bot });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  vectorStore.deleteByBot(botId);
  db.prepare(`DELETE FROM documents WHERE bot_id = ?`).run(botId);
  db.prepare(`DELETE FROM bots WHERE id = ?`).run(botId);
  return NextResponse.json({ ok: true });
}
