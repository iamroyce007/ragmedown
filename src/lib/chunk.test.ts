import { test } from "node:test";
import assert from "node:assert/strict";
import { chunkText } from "./chunk.ts";

test("chunkText returns an empty array for blank input", () => {
  assert.deepEqual(chunkText(""), []);
  assert.deepEqual(chunkText("   \n\n  "), []);
});

test("chunkText keeps short text as a single chunk", () => {
  const chunks = chunkText("Hello world.", { chunkSize: 1000 });
  assert.deepEqual(chunks, ["Hello world."]);
});

test("chunkText splits long text into multiple chunks under chunkSize", () => {
  const paragraph = "word ".repeat(50).trim(); // ~250 chars, one paragraph
  const text = [paragraph, paragraph, paragraph].join("\n\n");
  const chunks = chunkText(text, { chunkSize: 300, overlap: 0 });
  assert.ok(chunks.length > 1, "expected more than one chunk");
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 300, `chunk exceeded chunkSize: ${chunk.length}`);
  }
});

test("chunkText prepends the previous chunk's overlap tail", () => {
  const paragraph = "word ".repeat(50).trim();
  const text = [paragraph, paragraph, paragraph].join("\n\n");
  const chunks = chunkText(text, { chunkSize: 300, overlap: 20 });
  assert.ok(chunks.length > 1, "expected more than one chunk for this assertion to be meaningful");
  // Every chunk after the first opens with the previous chunk's last 20
  // characters, as they stood before any overlap was prepended to it.
  for (let i = 1; i < chunks.length; i++) {
    const previousBody = i === 1 ? chunks[0] : chunks[i - 1].slice(21);
    assert.equal(chunks[i].slice(0, 20), previousBody.slice(-20));
  }
});

test("chunkText applies the overlap once, including on hard-sliced text", () => {
  // A sentence too long to break on any natural boundary takes the
  // hard-slice path. That loop used to stride by (chunkSize - overlap), so
  // each slice already repeated its predecessor's tail and the pass at the
  // end prepended it again - two copies of the overlap on this path and one
  // everywhere else.
  const chunkSize = 300;
  const overlap = 50;
  const text = "x".repeat(2000);
  const chunks = chunkText(text, { chunkSize, overlap });

  assert.ok(chunks.length > 1);

  // Strip the prepended tail back off each chunk. What remains is that
  // chunk's own body, and the bodies must tile the source exactly once - a
  // stride that also subtracted the overlap made them tile it with gaps
  // closed by duplicated text, so they came to more than the input.
  const bodies = chunks.map((chunk, i) =>
    i === 0 ? chunk : chunk.slice(overlap + 1)
  );
  assert.equal(bodies.join(""), text);

  for (const chunk of chunks) {
    assert.ok(chunk.length <= chunkSize + overlap + 1);
  }
});

test("chunkText clamps an overlap >= chunkSize instead of looping forever", () => {
  // Regression: overlap >= chunkSize made the hard-slice stride zero or
  // negative, so the loop never advanced and ran until the process ran out
  // of memory. A stride clamped to >= 1 guarantees this returns at all.
  const longWord = "x".repeat(5000);
  const chunks = chunkText(longWord, { chunkSize: 100, overlap: 500 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.length <= 5000, "stride was non-positive - overlap clamp regressed");
});

test("chunkText never produces an empty leading or trailing chunk", () => {
  const chunks = chunkText("Para one.\n\n\nPara two.\n\n\n\nPara three.", { chunkSize: 1000 });
  for (const chunk of chunks) {
    assert.notEqual(chunk.trim(), "");
  }
});
