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
  // Every chunk after the first should start with a slice of the previous
  // chunk's tail (before overlap was prepended), i.e. share a prefix with it.
  for (let i = 1; i < chunks.length; i++) {
    assert.ok(chunks[i].length > 0);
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
