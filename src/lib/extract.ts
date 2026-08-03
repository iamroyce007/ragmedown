import mammoth from "mammoth";

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * Decode HTML entities in a single pass.
 *
 * Sequential `.replace()` calls could not do this correctly: expanding
 * `&amp;` before `&lt;` meant the literal text "&lt;" - written in the
 * source as "&amp;lt;" - decoded twice and came out as "<". Whatever order
 * they run in, one entity is always re-scanned as part of another's output.
 * Matching each entity once and mapping it directly has no such ordering.
 *
 * An unrecognised entity is left as written rather than dropped: it is more
 * useful in the indexed text than a hole is.
 */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body.startsWith("#")) {
      const hex = body[1] === "x" || body[1] === "X";
      const code = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match;
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

function stripHtml(html: string): string {
  const withoutTags = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  // Entities are decoded after the tags are gone, so "&lt;script&gt;" in the
  // document text can never turn into a tag this function then strips.
  return decodeEntities(withoutTags)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Split CSV into rows of fields, following RFC 4180 quoting.
 *
 * Splitting on "," and then on newlines could not do this: a quoted field is
 * allowed to contain both. `"Smith, John",eng` came out as three columns, and
 * a field with an embedded newline broke one record across two lines - so the
 * indexed text disagreed with the document for exactly the rows that carry
 * prose, which are the ones worth retrieving.
 *
 * A doubled "" inside a quoted field is the escape for one literal quote. The
 * delimiting quotes themselves are dropped; they are the file's syntax, not
 * part of the value being indexed.
 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
      }
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++; // CRLF is one break
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }

  // Anything still buffered is a final record with no trailing newline. A file
  // that ended on a row terminator leaves nothing behind and adds no row.
  if (field !== "" || quoted || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function extractCsv(text: string): string {
  return parseCsv(text)
    .filter((row) => row.some((field) => field.trim() !== ""))
    .map((row) => row.join(" | "))
    .join("\n");
}

export async function extractText(
  buffer: Buffer,
  filename: string,
  mimeType: string
): Promise<string> {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";

  if (ext === "pdf" || mimeType === "application/pdf") {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return result.text;
    } finally {
      await parser.destroy();
    }
  }

  if (
    ext === "docx" ||
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  if (ext === "html" || ext === "htm" || mimeType === "text/html") {
    return stripHtml(buffer.toString("utf-8"));
  }

  if (ext === "csv" || mimeType === "text/csv") {
    return extractCsv(buffer.toString("utf-8"));
  }

  if (ext === "json" || mimeType === "application/json") {
    try {
      return JSON.stringify(JSON.parse(buffer.toString("utf-8")), null, 2);
    } catch {
      return buffer.toString("utf-8");
    }
  }

  // txt, md, and anything else text-like
  return buffer.toString("utf-8");
}

export const SUPPORTED_EXTENSIONS = [
  "pdf",
  "docx",
  "txt",
  "md",
  "markdown",
  "html",
  "htm",
  "csv",
  "json",
];
