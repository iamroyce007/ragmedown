import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { optionalString, readJsonObject } from "@/lib/http";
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
  const body = await readJsonObject(request);
  if (!body) {
    return NextResponse.json(
      { error: "Request body must be a JSON object" },
      { status: 400 }
    );
  }

  const existing = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Bot not found" }, { status: 404 });
  }

  // A PATCH omits what it does not change, so an absent or unusable field
  // falls back to the stored value rather than being blanked.
  const name = optionalString(body, "name") ?? existing.name;
  const systemPrompt =
    optionalString(body, "systemPrompt") ?? existing.system_prompt;
  const welcomeMessage =
    optionalString(body, "welcomeMessage") ?? existing.welcome_message;
  const primaryColor =
    optionalString(body, "primaryColor") ?? existing.primary_color;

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
