import { describe, expect, it } from "vitest";
import {
  chunkPaperSections,
  normalizeAcademicText,
  splitAcademicSentences,
  CHUNKER_VERSION,
} from "@/modules/ingestion";

describe("normalizeAcademicText", () => {
  it("expands ligatures, de-hyphenates line breaks, and removes control chars", () => {
    const raw = "Trans-\nformers achieve ef\uFB01cient \uFB02ow\x07 across\r\n\r\n\r\nsections.";
    const norm = normalizeAcademicText(raw);
    expect(norm).toBe("Transformers achieve efficient flow across\n\nsections.");
  });
});

describe("splitAcademicSentences", () => {
  it("does not split on scholarly abbreviations like et al. or Fig.", () => {
    const text =
      "Vaswani et al. introduced the Transformer in Fig. 1. It achieved 28.4 BLEU on WMT 2014.";
    const sentences = splitAcademicSentences(text);
    expect(sentences).toHaveLength(2);
    expect(sentences[0]).toContain("Vaswani et al.");
    expect(sentences[1]).toContain("28.4 BLEU");
  });
});

describe("chunkPaperSections", () => {
  it("never crosses section boundaries and prepends contextual header to embeddingText only", () => {
    const chunks = chunkPaperSections(
      [
        {
          title: "Abstract",
          pageStart: 1,
          pageEnd: 1,
          text: "We propose a citation-grounded RAG architecture for academic research papers.",
        },
        {
          title: "Experiments",
          pageStart: 6,
          pageEnd: 7,
          text: "We evaluate our method on MIMIC-IV using AUROC and macro-F1.",
        },
      ],
      { paperTitle: "ScholarLens Paper" },
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.sectionTitle).toBe("Abstract");
    expect(chunks[0]?.embeddingText).toContain("ScholarLens Paper › Abstract");
    expect(chunks[0]?.content).not.toContain("ScholarLens Paper › Abstract");
    expect(chunks[1]?.pageStart).toBe(6);
    expect(chunks[1]?.chunkerVersion).toBe(CHUNKER_VERSION);
  });

  it("splits long sections with bounded tokens and deterministic hashes", () => {
    const longText = Array.from(
      { length: 45 },
      (_, i) => `Sentence number ${i + 1} evaluates multi-head attention on benchmark datasets.`,
    ).join(" ");

    const run1 = chunkPaperSections(
      [{ title: "Method", pageStart: 3, pageEnd: 5, text: longText }],
      { maxTokens: 200, minTokens: 60, overlapRatio: 0.15 },
    );
    const run2 = chunkPaperSections(
      [{ title: "Method", pageStart: 3, pageEnd: 5, text: longText }],
      { maxTokens: 200, minTokens: 60, overlapRatio: 0.15 },
    );

    expect(run1.length).toBeGreaterThan(2);
    expect(run1.map((c) => c.contentHash)).toEqual(run2.map((c) => c.contentHash));
  });
});
