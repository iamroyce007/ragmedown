"use client";

import { useState } from "react";

export default function EmbedSnippet({
  botId,
  origin,
}: {
  botId: string;
  origin: string;
}) {
  const [copied, setCopied] = useState(false);

  const snippet = `<script src="${origin}/widget.js" data-bot-id="${botId}" async></script>`;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-neutral-500">
        Paste this before <code>&lt;/body&gt;</code> on any site — React, Vue,
        WordPress, Webflow, or plain HTML all work.
      </p>
      <div className="relative">
        <pre className="rounded-lg bg-neutral-900 text-neutral-100 text-xs p-3 overflow-x-auto">
          {snippet}
        </pre>
        <button
          onClick={() => {
            navigator.clipboard.writeText(snippet);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="absolute top-2 right-2 text-xs rounded bg-neutral-700 text-white px-2 py-1"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
    </div>
  );
}
