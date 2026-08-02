export interface ChunkOptions {
  chunkSize?: number;
  overlap?: number;
}

/**
 * Recursive-ish splitter: breaks on paragraph boundaries first, falling back
 * to sentences, then hard character slices, preserving natural breakpoints
 * where possible.
 *
 * Chunk bodies are built to `chunkSize`. Overlap is then prepended in one
 * pass at the end, so a chunk carrying overlap runs to at most
 * `chunkSize + overlap + 1` - budget for that when choosing `chunkSize`
 * against an embedding model's input limit.
 */
export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const chunkSize = Math.max(1, opts.chunkSize ?? 1000);
  // Kept below chunkSize so the tail prepended at the end of this function is
  // a fragment of the previous chunk rather than the whole of it. (This clamp
  // also once kept the hard-slice loop's stride positive, back when that
  // stride was chunkSize - overlap; it no longer subtracts, so a stride of at
  // least one character is now structural rather than something to defend.)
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
            // Disjoint slices. Striding by (chunkSize - overlap) made each
            // slice repeat the tail of the one before it, and the pass at the
            // end of this function then prepended that tail a second time - so
            // a sentence long enough to reach here produced chunks of
            // chunkSize + overlap + 1 carrying two copies of the overlap,
            // while every other path carried one. The stride belongs to that
            // single pass, not to this loop as well.
            for (let i = 0; i < sentence.length; i += chunkSize) {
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
