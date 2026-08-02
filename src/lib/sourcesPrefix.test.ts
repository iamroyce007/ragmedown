import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SOURCES_MARKER,
  encodeSourcesPrefix,
  splitSourcesPrefix,
} from "./sourcesPrefix.ts";

const chunk = (content: string, extra: Partial<{ filename: string; score: number }> = {}) => ({
  id: "c1",
  documentId: "d1",
  filename: extra.filename ?? "notes.md",
  content,
  score: extra.score ?? 0.9,
});

test("a round trip recovers the sources and leaves the answer untouched", () => {
  const raw = encodeSourcesPrefix([chunk("hello world")]) + "The answer.";
  const { sources, rest, complete } = splitSourcesPrefix(raw);

  assert.equal(complete, true);
  assert.equal(rest, "The answer.");
  assert.equal(sources.length, 1);
  assert.equal(sources[0].excerpt, "hello world");
  assert.equal(sources[0].filename, "notes.md");
});

test("a document quoting the marker does not close the prefix early", () => {
  // The old format ended the prefix at a second marker, so this excerpt cut
  // the JSON mid-string: the citations were lost and the remains of the
  // payload were shown to the reader as the start of the reply.
  const raw =
    encodeSourcesPrefix([chunk(`see ${SOURCES_MARKER} for details`)]) + "The answer.";
  const { sources, rest } = splitSourcesPrefix(raw);

  assert.equal(rest, "The answer.");
  assert.equal(sources.length, 1);
  assert.ok(sources[0].excerpt.includes(SOURCES_MARKER));
});

test("a newline inside an excerpt does not close the prefix early", () => {
  const raw = encodeSourcesPrefix([chunk("first line\nsecond line")]) + "The answer.";
  const { sources, rest } = splitSourcesPrefix(raw);

  assert.equal(rest, "The answer.");
  assert.equal(sources[0].excerpt, "first line\nsecond line");
});

test("an excerpt is capped and the score rounded", () => {
  const [source] = splitSourcesPrefix(
    encodeSourcesPrefix([chunk("x".repeat(500), { score: 0.123456 })])
  ).sources;

  assert.equal(source.excerpt.length, 200);
  assert.equal(source.score, 0.123);
});

test("a half-arrived prefix reports itself incomplete and shows nothing", () => {
  for (const partial of [
    SOURCES_MARKER.slice(0, 5), // the marker itself is still arriving
    SOURCES_MARKER, // marker complete, payload has not started
    `${SOURCES_MARKER}[{"id":"c1"`, // payload truncated mid-JSON
  ]) {
    const { rest, complete } = splitSourcesPrefix(partial);
    assert.equal(complete, false, `expected incomplete for ${JSON.stringify(partial)}`);
    assert.equal(rest, "", "a partial prefix leaked into the visible answer");
  }
});

test("a response with no prefix is passed straight through", () => {
  const { sources, rest, complete } = splitSourcesPrefix("Just an answer.");

  assert.equal(complete, true);
  assert.equal(rest, "Just an answer.");
  assert.deepEqual(sources, []);
});

test("malformed JSON costs the citations but not the answer", () => {
  const { sources, rest, complete } = splitSourcesPrefix(
    `${SOURCES_MARKER}{not json}\nThe answer.`
  );

  assert.equal(complete, true);
  assert.equal(rest, "The answer.");
  assert.deepEqual(sources, []);
});

test("no sources still yields a well-formed prefix", () => {
  const { sources, rest, complete } = splitSourcesPrefix(
    encodeSourcesPrefix([]) + "The answer."
  );

  assert.equal(complete, true);
  assert.deepEqual(sources, []);
  assert.equal(rest, "The answer.");
});
