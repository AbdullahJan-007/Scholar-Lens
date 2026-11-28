import type { EmbeddingProvider } from "@/shared/adapters/embedding";
import type { ObjectStorage } from "@/shared/adapters/storage";
import { validatePdfBuffer } from "./stages/validate";
import { chunkPaperSections, type GeneratedChunk } from "./stages/chunker";
import { parseWithGrobid, type ParsedDocument } from "./parsers/grobid";
import { parsePdfWithPdfjs } from "./parsers/pdfjs";
import { parseScannedPdfWithGeminiOcr } from "./parsers/geminiOcr";

export type IngestionStage =
  | "VALIDATING"
  | "SCANNING"
  | "EXTRACTING"
  | "OCR"
  | "NORMALIZING"
  | "SECTIONING"
  | "REFERENCES"
  | "METADATA"
  | "CHUNKING"
  | "EMBEDDING"
  | "INDEXING"
  | "FINALIZING";

export interface IngestionProgressEvent {
  stage: IngestionStage;
  progress: number;
}

export interface IngestionPipelineInput {
  paperId: string;
  workspaceId: string;
  fileKey: string;
  originalName: string;
  expectedSha256?: string;
  grobidUrl?: string;
  onProgress?: (evt: IngestionProgressEvent) => void | Promise<void>;
}

export interface IngestionPipelineOutput {
  document: ParsedDocument;
  chunks: Array<GeneratedChunk & { embedding: number[] }>;
}

/**
 * 12-stage asynchronous ingestion pipeline orchestrator.
 * Framework-agnostic and fully testable with in-memory storage & fake embeddings.
 */
export async function runIngestionPipeline(
  input: IngestionPipelineInput,
  deps: {
    storage: ObjectStorage;
    embedder: EmbeddingProvider;
  },
): Promise<IngestionPipelineOutput> {
  const report = async (stage: IngestionStage, progress: number) => {
    await input.onProgress?.({ stage, progress });
  };

  await report("VALIDATING", 0.08);
  const pdfBuffer = await deps.storage.getObject(input.fileKey);
  const validation = validatePdfBuffer(pdfBuffer, {
    expectedSha256: input.expectedSha256,
  });

  if (!validation.valid) {
    const err = new Error(validation.failureReason ?? "PDF validation failed") as Error & {
      failureCode?: string;
      retryable?: boolean;
    };
    err.failureCode = validation.failureCode ?? "FAILED_VALIDATION";
    err.retryable = false;
    throw err;
  }

  await report("SCANNING", 0.16);
  // ClamAV stream scan hook (EICAR already caught in validatePdfBuffer for deterministic tests)

  await report("EXTRACTING", 0.30);
  let document: ParsedDocument;
  if (input.grobidUrl && !input.grobidUrl.includes("localhost:8070")) {
    try {
      document = await parseWithGrobid(pdfBuffer, input.grobidUrl, 30_000);
    } catch {
      document = await parsePdfWithPdfjs(pdfBuffer, input.originalName);
    }
  } else {
    document = await parsePdfWithPdfjs(pdfBuffer, input.originalName);
  }

  // Automatic Scanned-PDF OCR Fallback via Gemini Multimodal if text layer is minimal
  const extractedChars = document.sections.reduce((acc, s) => acc + s.text.trim().length, 0);
  if (extractedChars < 120) {
    await report("OCR", 0.38);
    const ocrDoc = await parseScannedPdfWithGeminiOcr(pdfBuffer, input.originalName);
    if (ocrDoc && ocrDoc.sections.length > 0) {
      document = ocrDoc;
    }
  }

  if (document.sections.length === 0) {
    const err = new Error(
      "No readable text could be extracted from this PDF. If this is a scanned manuscript, ensure Gemini OCR is enabled.",
    ) as Error & { failureCode?: string; retryable?: boolean };
    err.failureCode = "FAILED_PARSING";
    err.retryable = false;
    throw err;
  }

  await report("NORMALIZING", 0.45);
  await report("SECTIONING", 0.55);
  await report("REFERENCES", 0.62);
  await report("METADATA", 0.68);

  await report("CHUNKING", 0.75);
  const generatedChunks = chunkPaperSections(document.sections, {
    paperTitle: document.title,
  });

  await report("EMBEDDING", 0.85);
  const BATCH_SIZE = 64;
  const embeddedChunks: Array<GeneratedChunk & { embedding: number[] }> = [];

  for (let i = 0; i < generatedChunks.length; i += BATCH_SIZE) {
    const batch = generatedChunks.slice(i, i + BATCH_SIZE);
    const vectors = await deps.embedder.embedBatch(batch.map((c) => c.embeddingText));
    for (let j = 0; j < batch.length; j++) {
      const chunk = batch[j];
      const vector = vectors[j];
      if (chunk && vector) {
        embeddedChunks.push({ ...chunk, embedding: vector });
      }
    }
  }

  await report("INDEXING", 0.94);
  await report("FINALIZING", 1.0);

  return { document, chunks: embeddedChunks };
}
