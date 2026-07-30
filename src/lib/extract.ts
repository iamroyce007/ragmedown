import mammoth from "mammoth";

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractCsv(text: string): string {
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.split(",").join(" | "))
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
