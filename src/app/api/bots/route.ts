import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Bot } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  const bots = db
    .prepare(`SELECT * FROM bots ORDER BY created_at DESC`)
    .all() as Bot[];
  return NextResponse.json({ bots });
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const name = (body.name as string | undefined)?.trim();
  if (!name) {
    return NextResponse.json({ error: "name is required" }, { status: 400 });
  }

  const id = randomUUID();
  const systemPrompt =
    (body.systemPrompt as string | undefined)?.trim() ||
    "You are a helpful assistant that answers questions using only the provided context.";
  const welcomeMessage =
    (body.welcomeMessage as string | undefined)?.trim() ||
    "Hi! Ask me anything about these documents.";
  const primaryColor = (body.primaryColor as string | undefined) || "#6366f1";

  db.prepare(
    `INSERT INTO bots (id, name, system_prompt, welcome_message, primary_color)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, name, systemPrompt, welcomeMessage, primaryColor);

  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(id) as Bot;
  return NextResponse.json({ bot }, { status: 201 });
}
