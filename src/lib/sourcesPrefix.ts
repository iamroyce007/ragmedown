/**
 * Wire format for the citations that precede an answer on the chat stream.
 *
 * Split out from `chat.ts` because both ends of the stream need it and only
 * one of them can have `chat.ts`: that module reaches for the database and the
 * Gemini client at import time, which a client component cannot pull in and a
 * unit test should not have to stand up. The browser reader used to carry its
 * own copy of the decoder, so the two drifted apart on their own schedule.
 *
 * The prefix is `MARKER<json>\n`. A newline ends it rather than a closing
 * marker: the payload quotes the user's own documents, and a document
 * containing the marker text would otherwise close the prefix early.
 * `JSON.stringify` escapes a literal newline to a two-character `\n`, so no
 * excerpt can produce the terminator whatever it contains.
 */

export const SOURCES_MARKER = "__RAGMEDOWN_SOURCES__";

/** How much of a chunk travels with the citation, as a preview. */
const EXCERPT_CHARS = 200;

export interface DecodedSource {
  id: string;
  documentId: string;
  filename?: string;
  score: number;
  excerpt: string;
}

/** The fields of a scored chunk this codec actually reads. */
interface EncodableSource {
  id: string;
  documentId: string;
  filename?: string;
  content: string;
  score: number;
}

export function encodeSourcesPrefix(sources: EncodableSource[]): string {
  const payload: DecodedSource[] = sources.map((s) => ({
    id: s.id,
    documentId: s.documentId,
    filename: s.filename,
    score: Math.round(s.score * 1000) / 1000,
    excerpt: s.content.slice(0, EXCERPT_CHARS),
  }));
  return `${SOURCES_MARKER}${JSON.stringify(payload)}\n`;
}

export interface SplitResult {
  sources: DecodedSource[];
  /** The answer text so far, with the prefix removed. */
  rest: string;
  /**
   * False only while a prefix is still arriving. A reader streaming the
   * response can show `rest` on every pass and rely on this to know that
   * `sources` is not simply an answer that had no citations.
   */
  complete: boolean;
}

export function splitSourcesPrefix(raw: string): SplitResult {
  if (!raw.startsWith(SOURCES_MARKER)) {
    // A short read can be a genuine answer that opens with other text, or the
    // first bytes of the marker itself. Withhold the text in the second case
    // rather than painting the marker on screen and taking it back.
    if (SOURCES_MARKER.startsWith(raw)) {
      return { sources: [], rest: "", complete: false };
    }
    return { sources: [], rest: raw, complete: true };
  }

  const end = raw.indexOf("\n", SOURCES_MARKER.length);
  if (end === -1) return { sources: [], rest: "", complete: false };

  const rest = raw.slice(end + 1);
  try {
    return {
      sources: JSON.parse(raw.slice(SOURCES_MARKER.length, end)),
      rest,
      complete: true,
    };
  } catch {
    // Malformed JSON costs the citations, not the answer.
    return { sources: [], rest, complete: true };
  }
}
