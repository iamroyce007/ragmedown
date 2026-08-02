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
 * Split CSV into records, honouring RFC 4180 quoting.
 *
 * Splitting on newlines and then on commas treated both characters as
 * structural wherever they appeared, but inside a quoted field they are
 * ordinary text. A cell like "Smith, John" became two cells, and a cell
 * holding a line break ended the record in the middle of itself and started
 * a phantom one - so a spreadsheet with any prose in it was indexed as rows
 * that never existed, with the columns after the quote shifted out of place.
 *
 * A single pass over the characters, tracking whether it is inside quotes, is
 * the whole of the fix. It also unwraps the surrounding quotes and turns a
 * doubled "" back into one quote, neither of which belongs in indexed text.
 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"'; // an escaped quote, not the end of the field
        i++;
      } else {
        quoted = false;
      }
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === ",") endField();
    else if (char === "\n") endRow();
    else if (char === "\r") {
      if (text[i + 1] === "\n") i++;
      endRow();
    } else field += char;
  }

  // A file that does not end in a newline still has a last record.
  if (field || row.length > 0) endRow();
  return rows;
}

function extractCsv(text: string): string {
  return parseCsv(text)
    .filter((row) => row.some((cell) => cell.trim() !== ""))
    .map((row) =>
      // A line break inside a cell is kept as a space: chunking treats a
      // newline as a boundary between records, and a cell that spanned lines
      // would be split away from the row it belongs to.
      row.map((cell) => cell.replace(/\s+/g, " ").trim()).join(" | ")
    )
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
