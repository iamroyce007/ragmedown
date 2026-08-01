/**
 * Vector maths and the on-disk representation of an embedding.
 *
 * Split out from `vectorStore` because none of it touches the database:
 * keeping it here lets the decoding rules be exercised directly, without
 * opening a SQLite connection just to check that a malformed blob is
 * rejected.
 */

export function toBuffer(vec: number[]): Buffer {
  return Buffer.from(new Float32Array(vec).buffer);
}

/**
 * View a stored embedding blob as floats.
 *
 * Both guards below exist because the failure mode is a thrown RangeError
 * from the Float32Array constructor, and decoding happens inside the search
 * loop over every row: one bad blob took down the whole query - every chunk
 * of that bot, not just its own row - and surfaced as a 500 on the chat
 * endpoint.
 *
 * A blob whose length is not a whole number of floats is not a Float32
 * vector (a truncated write, or a row from a different encoding). Return an
 * empty view and let `cosineSimilarity`'s length check score it 0, which is
 * how every other dimension mismatch is already handled.
 *
 * A Float32Array view also requires a 4-byte-aligned offset. Buffers Node
 * allocates from its own pool are 8-byte aligned, but `byteOffset` is only
 * ever whatever the producer chose - a `subarray`, or a Buffer built over an
 * externally-owned ArrayBuffer, can land anywhere. Copy in that case rather
 * than risk the throw.
 */
export function fromBuffer(buf: Buffer): Float32Array {
  if (buf.byteLength % 4 !== 0) return new Float32Array(0);
  const floats = buf.byteLength / 4;
  if (buf.byteOffset % 4 === 0) {
    return new Float32Array(buf.buffer, buf.byteOffset, floats);
  }
  const copy = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Float32Array(copy);
}

export function cosineSimilarity(a: Float32Array, b: number[]): number {
  // Cosine similarity is only defined for equal-length vectors. The loop ran
  // to b.length and indexed a[i] regardless: a stored vector shorter than the
  // query gave a[i] === undefined, so dot/na became NaN and the chunk sorted
  // unpredictably instead of being rejected. A stored vector *longer* than the
  // query was worse - no NaN, but na was summed over only part of the vector,
  // producing a wrong norm and a silently inflated score.
  //
  // Dimensions diverge in practice when GEMINI_EMBEDDING_MODEL is changed
  // after documents have already been ingested.
  if (a.length !== b.length) return 0;

  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < b.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
