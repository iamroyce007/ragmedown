import { test } from "node:test";
import assert from "node:assert/strict";
import { cosineSimilarity, fromBuffer } from "./embedding.ts";

function blob(values: number[]): Buffer {
  return Buffer.from(new Float32Array(values).buffer);
}

test("fromBuffer round-trips a stored embedding", () => {
  const decoded = fromBuffer(blob([1, 0.5, -0.25]));
  assert.equal(decoded.length, 3);
  assert.deepEqual([...decoded], [1, 0.5, -0.25]);
});

test("fromBuffer decodes a blob stored at an unaligned offset", () => {
  // A Float32Array view needs a 4-byte-aligned byteOffset; on anything else
  // the constructor throws RangeError. `search` decodes inside its row loop,
  // so one such row used to fail the whole query rather than just itself.
  const padded = Buffer.alloc(1 + 3 * 4);
  blob([1, 0.5, -0.25]).copy(padded, 1);
  const unaligned = padded.subarray(1);
  assert.notEqual(unaligned.byteOffset % 4, 0);

  assert.deepEqual([...fromBuffer(unaligned)], [1, 0.5, -0.25]);
});

test("fromBuffer rejects a blob that is not a whole number of floats", () => {
  // Truncated or foreign-encoded blob: an empty vector is scored 0 by the
  // length check in cosineSimilarity, the same as any dimension mismatch.
  const truncated = blob([1, 2]).subarray(0, 6);
  const decoded = fromBuffer(truncated);
  assert.equal(decoded.length, 0);
  assert.equal(cosineSimilarity(decoded, [1, 2]), 0);
});

test("cosineSimilarity scores identical vectors 1 and orthogonal ones 0", () => {
  assert.ok(Math.abs(cosineSimilarity(new Float32Array([1, 2, 3]), [1, 2, 3]) - 1) < 1e-6);
  assert.equal(cosineSimilarity(new Float32Array([1, 0]), [0, 1]), 0);
});

test("cosineSimilarity rejects mismatched dimensions rather than scoring them", () => {
  assert.equal(cosineSimilarity(new Float32Array([1, 2]), [1, 2, 3]), 0);
  assert.equal(cosineSimilarity(new Float32Array([1, 2, 3]), [1, 2]), 0);
});

test("cosineSimilarity treats a zero vector as unrelated, not NaN", () => {
  assert.equal(cosineSimilarity(new Float32Array([0, 0]), [1, 2]), 0);
});
