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

test("extractText keeps a quoted CSV field containing a comma in one column", async () => {
  // Splitting on "," made this three columns and put a pipe inside the name.
  const text = await extractText(
    Buffer.from('name,role\n"Smith, John",eng\n', "utf-8"),
    "people.csv",
    "text/csv"
  );
  assert.equal(text, "name | role\nSmith, John | eng");
});

test("extractText keeps a quoted CSV field containing a newline in one row", async () => {
  const text = await extractText(
    Buffer.from('note,author\n"line one\nline two",ada\n', "utf-8"),
    "notes.csv",
    "text/csv"
  );
  assert.equal(text, "note | author\nline one\nline two | ada");
});

test("extractText unescapes doubled quotes in a CSV field", async () => {
  const text = await extractText(
    Buffer.from('quote\n"she said ""hi"""\n', "utf-8"),
    "quotes.csv",
    "text/csv"
  );
  assert.equal(text, 'quote\nshe said "hi"');
});

test("extractText handles CRLF rows and a missing trailing newline", async () => {
  const text = await extractText(
    Buffer.from("a,b\r\nc,d", "utf-8"),
    "crlf.csv",
    "text/csv"
  );
  assert.equal(text, "a | b\nc | d");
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
