"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentRow } from "@/lib/types";

const STATUS_STYLES: Record<DocumentRow["status"], string> = {
  pending: "text-neutral-400",
  processing: "text-amber-500",
  ready: "text-emerald-500",
  error: "text-red-500",
};

export default function DocumentManager({
  botId,
  initialDocuments,
}: {
  botId: string;
  initialDocuments: DocumentRow[];
}) {
  const [documents, setDocuments] = useState(initialDocuments);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/bots/${botId}/documents`);
    if (res.ok) {
      const data = await res.json();
      setDocuments(data.documents);
    }
  }, [botId]);

  useEffect(() => {
    const hasProcessing = documents.some(
      (d) => d.status === "pending" || d.status === "processing"
    );
    if (!hasProcessing) return;
    const interval = setInterval(refresh, 2000);
    return () => clearInterval(interval);
  }, [documents, refresh]);

  async function uploadFiles(files: FileList | File[]) {
    setUploading(true);
    setError(null);
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      try {
        const res = await fetch(`/api/bots/${botId}/documents`, {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || `Failed to upload ${file.name}`);
        }
      } catch {
        setError(`Failed to upload ${file.name}`);
      }
    }
    setUploading(false);
    refresh();
  }

  async function handleDelete(docId: string) {
    setDocuments((docs) => docs.filter((d) => d.id !== docId));
    await fetch(`/api/bots/${botId}/documents/${docId}`, { method: "DELETE" });
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) uploadFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`rounded-lg border-2 border-dashed px-4 py-8 text-center text-sm cursor-pointer transition-colors ${
          dragging
            ? "border-indigo-500 bg-indigo-500/5"
            : "border-neutral-300 dark:border-neutral-700"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept=".pdf,.docx,.txt,.md,.markdown,.html,.htm,.csv,.json"
          onChange={(e) => e.target.files && uploadFiles(e.target.files)}
        />
        {uploading ? (
          <p className="text-neutral-500">Uploading & indexing…</p>
        ) : (
          <p className="text-neutral-500">
            Drop files here or click to upload
            <br />
            <span className="text-xs">
              PDF, DOCX, TXT, Markdown, HTML, CSV, JSON
            </span>
          </p>
        )}
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      {documents.length > 0 && (
        <ul className="flex flex-col gap-2">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex items-center justify-between rounded-lg border border-neutral-200 dark:border-neutral-800 px-3 py-2 text-sm"
            >
              <div className="flex flex-col min-w-0">
                <span className="truncate font-medium">{doc.filename}</span>
                <span className={`text-xs ${STATUS_STYLES[doc.status]}`}>
                  {doc.status === "ready"
                    ? `${doc.chunk_count} chunks · ${doc.char_count.toLocaleString()} chars`
                    : doc.status === "error"
                      ? doc.error || "Error"
                      : doc.status}
                </span>
              </div>
              <button
                onClick={() => handleDelete(doc.id)}
                className="text-neutral-400 hover:text-red-500 text-xs ml-3 shrink-0"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
