import { test } from "node:test";
import assert from "node:assert/strict";
import { extractText } from "./extract.ts";

const html = (body: string) => Buffer.from(body, "utf-8");

test("extractText strips tags and keeps block boundaries", async () => {
  const text = await extractText(
    html("<p>First para</p><p>Second para</p>"),
    "page.html",
    "text/html"
  );
  // The opening <p> becomes a space, so the second line keeps one; block
  // boundaries are what matter here.
  assert.equal(text, "First para\n Second para");
});

test("extractText drops script and style contents", async () => {
  const text = await extractText(
    html("<style>p{color:red}</style><p>Body</p><script>alert(1)</script>"),
    "page.html",
    "text/html"
  );
  assert.equal(text, "Body");
});

test("extractText decodes each HTML entity exactly once", async () => {
  // "&amp;lt;" is the escaped form of the literal text "&lt;". Decoding
  // &amp; before &lt; used to turn it into "<" - the document said one thing
  // and the indexed text said another.
  const text = await extractText(
    html("<p>&amp;lt; &amp;amp; a &lt;b&gt; tag</p>"),
    "page.html",
    "text/html"
  );
  assert.equal(text, "&lt; &amp; a <b> tag");
});

test("extractText decodes quote and numeric entities", async () => {
  const text = await extractText(
    html("<p>&quot;quoted&quot; &#39;single&#39; caf&#xe9; &nbsp;end</p>"),
    "page.html",
    "text/html"
  );
  assert.equal(text, `"quoted" 'single' café end`);
});

test("extractText leaves an unknown entity as written", async () => {
  const text = await extractText(html("<p>&notanentity; x</p>"), "p.html", "text/html");
  assert.equal(text, "&notanentity; x");
});

test("extractText renders CSV rows as pipe-separated lines", async () => {
  const text = await extractText(
    Buffer.from("name,role\nada,eng\n", "utf-8"),
    "people.csv",
    "text/csv"
  );
  assert.equal(text, "name | role\nada | eng");
});

const csv = (body: string) =>
  extractText(Buffer.from(body, "utf-8"), "people.csv", "text/csv");

test("extractText keeps a comma inside a quoted CSV cell out of the split", async () => {
  assert.equal(
    await csv('name,role\n"Smith, John",Engineer\n'),
    "name | role\nSmith, John | Engineer"
  );
});

test("extractText keeps a CSV record whose cell spans lines on one line", async () => {
  assert.equal(
    await csv('name,notes\nAda,"Joined 2021\nPromoted 2023"\n'),
    "name | notes\nAda | Joined 2021 Promoted 2023"
  );
});

test("extractText unwraps CSV quotes and unescapes a doubled quote", async () => {
  assert.equal(await csv('quote\n"She said ""hi"""\n'), "quote\nShe said \"hi\"");
});

test("extractText reads a CSV record with no trailing newline", async () => {
  assert.equal(await csv("a,b\nc,d"), "a | b\nc | d");
});

test("extractText drops blank CSV lines and handles CRLF", async () => {
  assert.equal(await csv("a,b\r\n\r\nc,d\r\n"), "a | b\nc | d");
});

test("extractText pretty-prints JSON and falls back to raw text when invalid", async () => {
  const valid = await extractText(Buffer.from('{"a":1}', "utf-8"), "d.json", "application/json");
  assert.equal(valid, '{\n  "a": 1\n}');

  const invalid = await extractText(Buffer.from("{not json", "utf-8"), "d.json", "application/json");
  assert.equal(invalid, "{not json");
});

test("extractText treats an unknown extension as plain text", async () => {
  const text = await extractText(Buffer.from("# Title", "utf-8"), "notes.md", "text/markdown");
  assert.equal(text, "# Title");
});
