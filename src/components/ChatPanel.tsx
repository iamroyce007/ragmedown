"use client";

import { useState, useRef, useEffect } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";
import type { ChatMessage } from "@/lib/types";

const SOURCES_MARKER = "__RAGMEDOWN_SOURCES__";

interface DisplayMessage extends ChatMessage {
  sources?: { filename?: string; score: number; excerpt: string }[];
}

export default function ChatPanel({
  botId,
  welcomeMessage,
  endpoint,
}: {
  botId: string;
  welcomeMessage: string;
  endpoint?: string;
}) {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  async function send() {
    const question = input.trim();
    if (!question || loading) return;
    setInput("");
    const history = messages.map(({ role, content }) => ({ role, content }));
    setMessages((m) => [
      ...m,
      { role: "user", content: question },
      { role: "assistant", content: "" },
    ]);
    setLoading(true);

    try {
      const res = await fetch(endpoint || `/api/bots/${botId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history }),
      });

      if (!res.body) throw new Error("No response body");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let full = "";
      let sourcesParsed = false;
      let sources: DisplayMessage["sources"] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        full += decoder.decode(value, { stream: true });

        let visible = full;
        if (!sourcesParsed && full.startsWith(SOURCES_MARKER)) {
          // The prefix ends at the first newline. Looking for a second marker
          // instead let a document that quoted the marker text close it early,
          // which broke the JSON and spilled the remains of it into the reply.
          const end = full.indexOf("\n", SOURCES_MARKER.length);
          if (end !== -1) {
            const json = full.slice(SOURCES_MARKER.length, end);
            try {
              sources = JSON.parse(json);
            } catch {
              sources = [];
            }
            sourcesParsed = true;
            full = full.slice(end + 1);
            visible = full;
          } else {
            visible = "";
          }
        } else if (sourcesParsed) {
          visible = full;
        }

        setMessages((m) => {
          const copy = [...m];
          copy[copy.length - 1] = {
            role: "assistant",
            content: visible,
            sources,
          };
          return copy;
        });
      }
    } catch {
      setMessages((m) => {
        const copy = [...m];
        copy[copy.length - 1] = {
          role: "assistant",
          content: "Sorry, something went wrong. Please try again.",
        };
        return copy;
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div ref={scrollRef} className="flex-1 overflow-y-auto flex flex-col gap-4 pr-1">
        <div className="self-start max-w-[85%] rounded-2xl rounded-bl-sm bg-neutral-100 dark:bg-neutral-800 px-4 py-2 text-sm">
          {welcomeMessage}
        </div>
        {messages.map((m, i) => (
          <div
            key={i}
            className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm markdown-body ${
              m.role === "user"
                ? "self-end rounded-br-sm bg-indigo-600 text-white"
                : "self-start rounded-bl-sm bg-neutral-100 dark:bg-neutral-800"
            }`}
          >
            {m.role === "assistant" ? (
              m.content ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                  {m.content}
                </ReactMarkdown>
              ) : (
                <span className="animate-pulse text-neutral-400">…</span>
              )
            ) : (
              m.content
            )}
            {m.sources && m.sources.length > 0 && (
              <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-700 flex flex-wrap gap-1.5">
                {m.sources.map((s, si) => (
                  <span
                    key={si}
                    title={s.excerpt}
                    className="text-[11px] px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300"
                  >
                    [{si + 1}] {s.filename ?? "source"}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex gap-2 pt-4">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Ask a question about your documents…"
          className="flex-1 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
        <button
          onClick={send}
          disabled={loading || !input.trim()}
          className="rounded-lg bg-indigo-600 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </div>
  );
}
