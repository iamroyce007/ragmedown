export interface ChunkOptions {
  chunkSize?: number;
  overlap?: number;
}

/**
 * Recursive-ish splitter: breaks on paragraph boundaries first, falling
 * back to sentences, then hard character slices, so chunks stay under
 * `chunkSize` while preserving natural breakpoints where possible.
 */
export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const chunkSize = Math.max(1, opts.chunkSize ?? 1000);
  // The hard-slice loop below steps by (chunkSize - overlap). An overlap at or
  // above chunkSize makes that stride zero or negative, so the loop never
  // advances: it appends slices until the process runs out of memory. Clamp to
  // a stride of at least one character.
  const overlap = Math.max(0, Math.min(opts.overlap ?? 150, chunkSize - 1));

  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const flush = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };

  for (const para of paragraphs) {
    if (para.length > chunkSize) {
      flush();
      const sentences = para.split(/(?<=[.!?])\s+/);
      let piece = "";
      for (const sentence of sentences) {
        if ((piece + " " + sentence).length > chunkSize) {
          if (piece.trim()) chunks.push(piece.trim());
          piece = sentence.length > chunkSize ? "" : sentence;
          if (sentence.length > chunkSize) {
            for (let i = 0; i < sentence.length; i += chunkSize - overlap) {
              chunks.push(sentence.slice(i, i + chunkSize));
            }
          }
        } else {
          piece = piece ? `${piece} ${sentence}` : sentence;
        }
      }
      if (piece.trim()) chunks.push(piece.trim());
      continue;
    }

    if ((current + "\n\n" + para).length > chunkSize) {
      flush();
      current = para;
    } else {
      current = current ? `${current}\n\n${para}` : para;
    }
  }
  flush();

  if (overlap > 0 && chunks.length > 1) {
    return chunks.map((chunk, i) => {
      if (i === 0) return chunk;
      const prevTail = chunks[i - 1].slice(-overlap);
      return `${prevTail} ${chunk}`;
    });
  }

  return chunks;
}
