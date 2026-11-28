/**
 * Stage 5: Text Normalization for academic PDFs.
 * - Unicode NFKC normalization
 * - Ligature expansion (ﬁ -> fi, ﬂ -> fl, etc.)
 * - Line-break de-hyphenation ("trans-\nformer" -> "transformer")
 * - Control character removal
 * - Whitespace cleanup
 */
const LIGATURE_MAP: Record<string, string> = {
  "\uFB00": "ff",
  "\uFB01": "fi",
  "\uFB02": "fl",
  "\uFB03": "ffi",
  "\uFB04": "ffl",
  "\uFB05": "st",
  "\uFB06": "st",
};

export function normalizeAcademicText(raw: string): string {
  let text = raw.normalize("NFKC");

  for (const [ligature, replacement] of Object.entries(LIGATURE_MAP)) {
    text = text.replaceAll(ligature, replacement);
  }

  // Remove non-printable ASCII control chars except newline and tab
  text = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");

  // Normalize CRLF -> LF
  text = text.replace(/\r\n?/g, "\n");

  // De-hyphenate words split across line breaks: "trans-\nformer" -> "transformer"
  text = text.replace(/([A-Za-z])-\n([a-z])/g, "$1$2");

  // Collapse excess spaces/tabs on each line while preserving paragraph breaks
  text = text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n");

  // Collapse 3+ consecutive newlines into 2
  text = text.replace(/\n{3,}/g, "\n\n");

  return text.trim();
}
