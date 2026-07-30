import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Bot } from "@/lib/types";

export const runtime = "nodejs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ botId: string }> }
) {
  const { botId } = await params;
  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;
  if (!bot) {
    return NextResponse.json(
      { error: "Bot not found" },
      { status: 404, headers: CORS_HEADERS }
    );
  }
  return NextResponse.json(
    {
      id: bot.id,
      name: bot.name,
      welcomeMessage: bot.welcome_message,
      primaryColor: bot.primary_color,
    },
    { headers: CORS_HEADERS }
  );
}
