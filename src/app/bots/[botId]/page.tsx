import { notFound } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import { db } from "@/lib/db";
import type { Bot, DocumentRow } from "@/lib/types";
import DocumentManager from "@/components/DocumentManager";
import ChatPanel from "@/components/ChatPanel";
import EmbedSnippet from "@/components/EmbedSnippet";

export const dynamic = "force-dynamic";

export default async function BotPage({
  params,
}: {
  params: Promise<{ botId: string }>;
}) {
  const { botId } = await params;
  const bot = db.prepare(`SELECT * FROM bots WHERE id = ?`).get(botId) as
    | Bot
    | undefined;

  if (!bot) notFound();

  const documents = db
    .prepare(`SELECT * FROM documents WHERE bot_id = ? ORDER BY created_at DESC`)
    .all(botId) as DocumentRow[];

  const headerList = await headers();
  const host = headerList.get("host");
  const protocol = host?.startsWith("localhost") || host?.startsWith("127.")
    ? "http"
    : "https";
  const origin = host ? `${protocol}://${host}` : "";

  return (
    <main className="max-w-6xl mx-auto w-full px-6 py-10 flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/" className="text-sm text-neutral-400 hover:text-neutral-200">
            ← All chatbots
          </Link>
          <h1 className="text-2xl font-semibold mt-1">{bot.name}</h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="flex flex-col gap-8">
          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-6">
            <h2 className="text-lg font-medium mb-4">Knowledge base</h2>
            <DocumentManager botId={botId} initialDocuments={documents} />
          </section>

          <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-6">
            <h2 className="text-lg font-medium mb-4">Embed on your site</h2>
            <EmbedSnippet botId={botId} origin={origin} />
          </section>
        </div>

        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-6 flex flex-col h-[640px]">
          <h2 className="text-lg font-medium mb-4">Test chat</h2>
          <ChatPanel botId={botId} welcomeMessage={bot.welcome_message} />
        </section>
      </div>
    </main>
  );
}
