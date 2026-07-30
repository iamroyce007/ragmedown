import Link from "next/link";
import { db } from "@/lib/db";
import type { Bot } from "@/lib/types";
import CreateBotForm from "@/components/CreateBotForm";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const bots = db
    .prepare(`SELECT * FROM bots ORDER BY created_at DESC`)
    .all() as Bot[];

  return (
    <main className="max-w-4xl mx-auto w-full px-6 py-12 flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">RAGmedown</h1>
        <p className="text-neutral-500">
          Upload documents, get an AI chatbot grounded in them, embed it
          anywhere.
        </p>
      </header>

      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 p-6">
        <h2 className="text-lg font-medium mb-4">Create a chatbot</h2>
        <CreateBotForm />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">Your chatbots</h2>
        {bots.length === 0 ? (
          <p className="text-neutral-500 text-sm">
            No chatbots yet — create one above.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {bots.map((bot) => (
              <li key={bot.id}>
                <Link
                  href={`/bots/${bot.id}`}
                  className="flex items-center justify-between rounded-lg border border-neutral-200 dark:border-neutral-800 px-4 py-3 hover:border-indigo-400 transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ background: bot.primary_color }}
                    />
                    <span className="font-medium">{bot.name}</span>
                  </span>
                  <span className="text-xs text-neutral-400">
                    {new Date(bot.created_at).toLocaleDateString()}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
