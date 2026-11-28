import { getEnv } from "@/shared/env";
import { stripJsonFences } from "@/shared/adapters/gemini";
import type { ParsedDocument } from "./grobid";

const MAX_OCR_BYTES = 15 * 1024 * 1024; // 15 MB inline PDF cap for Gemini Flash

/**
 * Zero-Docker Scanned PDF OCR Fallback powered by Google Gemini Multimodal API.
 * Triggered automatically when pdfjs-dist extracts minimal/no text (e.g. image-only scanned PDFs).
 */
export async function parseScannedPdfWithGeminiOcr(
  pdfBuffer: Buffer,
  originalName: string,
): Promise<ParsedDocument | null> {
  const env = getEnv();
  if (!env.GEMINI_API_KEY || env.GEMINI_API_KEY.startsWith("sk-")) {
    return null;
  }
  if (pdfBuffer.length > MAX_OCR_BYTES) {
    return null;
  }

  const base64Pdf = pdfBuffer.toString("base64");
  const models = [env.GEMINI_MODEL || "gemini-3-flash-preview", "gemini-3.5-flash-lite"];

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: "application/pdf",
                    data: base64Pdf,
                  },
                },
                {
                  text: `Extract the academic content of this scanned PDF into valid JSON with schema:
{
  "title": "paper title",
  "abstract": "abstract text if present",
  "pageCount": number,
  "sections": [
    { "title": "Section heading", "pageStart": number, "pageEnd": number, "text": "verbatim extracted text" }
  ]
}
Preserve exact numbers, equations, and terminology. Return ONLY JSON.`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
          },
        }),
      });
      clearTimeout(timer);

      if (!res.ok) continue;

      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText =
        data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!rawText.trim()) continue;

      const parsed = JSON.parse(stripJsonFences(rawText)) as {
        title?: string;
        abstract?: string;
        pageCount?: number;
        sections?: Array<{ title?: string; pageStart?: number; pageEnd?: number; text?: string }>;
      };

      const sections = (parsed.sections ?? [])
        .filter((s) => typeof s.text === "string" && s.text.trim().length > 20)
        .map((s) => ({
          title: s.title?.trim() || "Document Body",
          pageStart: Math.max(1, Number(s.pageStart) || 1),
          pageEnd: Math.max(1, Number(s.pageEnd) || Number(s.pageStart) || 1),
          text: s.text!.trim(),
          kind: "TEXT" as const,
        }));

      if (sections.length === 0) continue;

      return {
        title: parsed.title?.trim() || originalName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "),
        authors: [],
        abstract: parsed.abstract?.trim(),
        pageCount: Math.max(1, Number(parsed.pageCount) || sections.length),
        parserUsed: "ocr-fallback",
        parseQuality: 0.85,
        sections,
        references: [],
      };
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}
