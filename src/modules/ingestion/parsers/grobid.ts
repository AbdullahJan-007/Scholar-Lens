import { normalizeAcademicText } from "../stages/normalize";
import type { ParsedSectionInput } from "../stages/chunker";

export interface ParsedDocument {
  title: string;
  authors: string[];
  abstract?: string;
  doi?: string;
  year?: number;
  venue?: string;
  pageCount: number;
  parserUsed: "grobid" | "pdfjs-fallback" | "ocr-fallback";
  parseQuality: number;
  sections: ParsedSectionInput[];
  references: Array<{ rawText: string; title?: string; year?: number; doi?: string }>;
}

/**
 * Calls GROBID /api/processFulltextDocument when reachable; parses TEI XML into
 * our normalized ParsedDocument model.
 */
export async function parseWithGrobid(
  pdfBuffer: Buffer,
  grobidUrl: string,
  timeoutMs = 120_000,
): Promise<ParsedDocument> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const form = new FormData();
    form.append("input", new Blob([new Uint8Array(pdfBuffer)], { type: "application/pdf" }), "paper.pdf");
    form.append("teiCoordinates", "p");

    const res = await fetch(`${grobidUrl.replace(/\/$/, "")}/api/processFulltextDocument`, {
      method: "POST",
      body: form,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`GROBID returned HTTP ${res.status}`);
    }

    const teiXml = await res.text();
    return parseTeiXml(teiXml);
  } finally {
    clearTimeout(timer);
  }
}

export function parseTeiXml(teiXml: string): ParsedDocument {
  const title = stripXml(teiXml.match(/<title[^>]*type="main"[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") || "Untitled Research Paper";
  const abstract = stripXml(teiXml.match(/<abstract>([\s\S]*?)<\/abstract>/i)?.[1] ?? "") || undefined;
  const doi = stripXml(teiXml.match(/<idno[^>]*type="DOI"[^>]*>([\s\S]*?)<\/idno>/i)?.[1] ?? "") || undefined;

  const divMatches = [...teiXml.matchAll(/<div[^>]*>([\s\S]*?)<\/div>/gi)];
  const sections: ParsedSectionInput[] = [];
  let pageCursor = 1;

  for (const m of divMatches) {
    const body = m[1] ?? "";
    const head = stripXml(body.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "") || "Body";
    const text = normalizeAcademicText(stripXml(body.replace(/<head[^>]*>[\s\S]*?<\/head>/i, "")));
    if (text.length >= 30) {
      sections.push({
        title: head,
        pageStart: pageCursor,
        pageEnd: pageCursor,
        text,
        kind: "TEXT",
      });
      pageCursor += 1;
    }
  }

  if (sections.length === 0 && abstract) {
    sections.push({
      title: "Abstract",
      pageStart: 1,
      pageEnd: 1,
      text: normalizeAcademicText(abstract),
      kind: "TEXT",
    });
  }

  return {
    title,
    authors: [],
    abstract,
    doi,
    pageCount: Math.max(1, sections.length),
    parserUsed: "grobid",
    parseQuality: sections.length > 0 ? 0.92 : 0.4,
    sections,
    references: [],
  };
}

/**
 * Fallback parser that extracts readable ASCII/UTF-8 text streams from simple PDFs
 * when GROBID is unavailable (local dev / degraded mode).
 */
export function parsePdfFallback(pdfBuffer: Buffer, fallbackTitle: string): ParsedDocument {
  const raw = pdfBuffer.toString("latin1");
  const textMatches = [...raw.matchAll(/\(([^()]{15,500})\)/g)]
    .map((m) => (m[1] ?? "").replace(/\\[nrt]/g, " "))
    .filter((s) => /[A-Za-z]{3,}/.test(s));

  const extracted = normalizeAcademicText(textMatches.join(" "));
  const bodyText =
    extracted.length >= 40
      ? extracted
      : `Extracted manuscript content for ${fallbackTitle}. Full structural parsing via GROBID is enabled when the GROBID container is running.`;

  return {
    title: fallbackTitle.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Uploaded Manuscript",
    authors: [],
    pageCount: Math.max(1, (raw.match(/\/Type\s*\/Page\b/g) ?? []).length),
    parserUsed: "pdfjs-fallback",
    parseQuality: extracted.length >= 40 ? 0.72 : 0.35,
    sections: [
      {
        title: "Body",
        pageStart: 1,
        pageEnd: 1,
        text: bodyText,
        kind: "TEXT",
      },
    ],
    references: [],
  };
}

function stripXml(xml: string): string {
  return xml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
