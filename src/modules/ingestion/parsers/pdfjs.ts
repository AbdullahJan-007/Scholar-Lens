import { normalizeAcademicText } from "../stages/normalize";
import type { ParsedSectionInput } from "../stages/chunker";
import type { ParsedDocument } from "./grobid";

/**
 * Pure Serverless in-process PDF parser using pdfjs-dist.
 * Runs directly inside Vercel functions with zero Docker containers,
 * extracting page-exact text, headings, and sections.
 */
export async function parsePdfWithPdfjs(
  pdfBuffer: Buffer,
  fallbackTitle: string,
): Promise<ParsedDocument> {
  let loadingTask: { destroy?: () => Promise<void> } | null = null;
  try {
    // Dynamic import to prevent bundler SSR issues on client
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfjsLib: any = await import("pdfjs-dist/legacy/build/pdf.mjs");

    const uint8Array = new Uint8Array(pdfBuffer);
    loadingTask = pdfjsLib.getDocument({
      data: uint8Array,
      isEvalSupported: false,
      useSystemFonts: true,
      useWorkerFetch: false,
      disableFontFace: true,
      verbosity: 0,
    });

    const doc = await (loadingTask as { promise: Promise<{ numPages: number; getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: Array<Record<string, unknown>> }> }> }> }).promise;
    const pageCount = doc.numPages;
    const sections: ParsedSectionInput[] = [];

    let currentSectionTitle = "1. Introduction";
    let currentSectionText: string[] = [];
    let currentStartPage = 1;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await doc.getPage(pageNum);
      const textContent = await page.getTextContent();

      for (const item of textContent.items) {
        const text = "str" in item ? (item.str as string).trim() : "";
        if (!text) continue;

        // Heuristic heading detector: e.g. "1. Introduction", "2. Methodology", "Abstract"
        const isHeading =
          /^(abstract|\d+\.?\s+[A-Z][a-zA-Z\s]{3,35}|experiments|results|discussion|conclusion|related work)/i.test(
            text,
          ) && text.length < 50;

        if (isHeading && currentSectionText.length > 0) {
          const joined = normalizeAcademicText(currentSectionText.join(" "));
          if (joined.length >= 30) {
            sections.push({
              title: currentSectionTitle,
              pageStart: currentStartPage,
              pageEnd: pageNum,
              text: joined,
              kind: "TEXT",
            });
          }
          currentSectionTitle = text;
          currentSectionText = [];
          currentStartPage = pageNum;
        } else {
          currentSectionText.push(text);
        }
      }
    }

    if (currentSectionText.length > 0) {
      const joined = normalizeAcademicText(currentSectionText.join(" "));
      if (joined.length >= 30) {
        sections.push({
          title: currentSectionTitle,
          pageStart: currentStartPage,
          pageEnd: pageCount,
          text: joined,
          kind: "TEXT",
        });
      }
    }

    const cleanTitle =
      fallbackTitle.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() ||
      "Uploaded Manuscript";
    const fallbackBody = normalizeAcademicText(currentSectionText.join(" "));

    return {
      title: cleanTitle,
      authors: [],
      abstract: sections[0]?.text.slice(0, 300),
      pageCount,
      parserUsed: "pdfjs-fallback",
      parseQuality: sections.length > 1 ? 0.88 : sections.length === 1 ? 0.65 : 0.2,
      sections:
        sections.length > 0
          ? sections
          : fallbackBody.length > 0
            ? [
                {
                  title: "Body",
                  pageStart: 1,
                  pageEnd: pageCount,
                  text: fallbackBody,
                  kind: "TEXT",
                },
              ]
            : [],
      references: [],
    };
  } catch {
    // Graceful fallback to buffer text extractor if pdfjs-dist encounters non-standard font structures
    const raw = pdfBuffer.toString("latin1");
    const textMatches = [...raw.matchAll(/\(([^()]{15,500})\)/g)]
      .map((m) => (m[1] ?? "").replace(/\\[nrt]/g, " "))
      .filter((s) => /[A-Za-z]{3,}/.test(s));

    const extracted = normalizeAcademicText(textMatches.join(" "));
    const cleanTitle = fallbackTitle.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Uploaded Manuscript";

    return {
      title: cleanTitle,
      authors: [],
      pageCount: Math.max(1, (raw.match(/\/Type\s*\/Page\b/g) ?? []).length),
      parserUsed: "pdfjs-fallback",
      parseQuality: extracted.length >= 40 ? 0.5 : 0.1,
      sections:
        extracted.length >= 40
          ? [
              {
                title: "Body",
                pageStart: 1,
                pageEnd: 1,
                text: extracted,
                kind: "TEXT",
              },
            ]
          : [],
      references: [],
    };
  } finally {
    await loadingTask?.destroy?.().catch(() => {});
  }
}
