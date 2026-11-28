import { randomUUID } from "node:crypto";
import { getEnv } from "./env";
import { sha256Hex } from "./hash";
import {
  DeterministicGroundedLlmProvider,
  OpenAiCompatibleLlmProvider,
  type LlmProvider,
} from "./adapters/llm";
import { GeminiLlmProvider, GeminiEmbeddingProvider } from "./adapters/gemini";
import {
  DeterministicHashEmbeddingProvider,
  OpenAiCompatibleEmbeddingProvider,
  type EmbeddingProvider,
} from "./adapters/embedding";
import {
  buildPaperStorageKey,
  InMemoryObjectStorage,
  type ObjectStorage,
} from "./adapters/storage";
import { SupabaseObjectStorage } from "./adapters/supabaseStorage";
import type { WorkspaceMembership } from "@/modules/identity";
import type { PaperStatus } from "@/modules/papers/stateMachine";
import {
  chunkPaperSections,
  runIngestionPipeline,
  type IngestionStage,
  type ParsedSectionInput,
} from "@/modules/ingestion";
import {
  InMemoryVectorSearchSource,
  PgVectorSearchSource,
  type StoredChunkRecord,
  type VectorSearchSource,
} from "@/modules/retrieval";
import type { VerifiedCitation, ConfidenceLevel } from "@/modules/chat";
import type { StructuredPaperSummary } from "@/modules/summary";
import { isDatabaseConfigured } from "./prisma";
import {
  dbAddPaperToCollection,
  dbAppendChatMessages,
  dbCreateCollection,
  dbDeletePaper,
  dbFindDuplicatePaper,
  dbGetChatMessages,
  dbGetPaper,
  dbGetPaperChunks,
  dbGetSummary,
  dbListCollections,
  dbListPapers,
  dbRecordAudit,
  dbRemovePaperFromCollection,
  dbSaveSummary,
  dbSetMessageFeedback,
  dbUpsertPaperWithChunks,
  type CollectionRecord,
} from "./persistence";

export interface PaperRecord {
  id: string;
  workspaceId: string;
  uploadedById: string;
  originalName: string;
  title: string;
  authors: string[];
  abstract: string;
  doi?: string;
  year?: number;
  venue?: string;
  category: string;
  fileKey: string;
  fileHash: string;
  fileSizeBytes: number;
  pageCount: number;
  status: PaperStatus;
  stage: IngestionStage | "COMPLETED";
  progress: number;
  failureCode?: string;
  failureReason?: string;
  parserUsed: string;
  citationCount: number;
  createdAt: string;
  updatedAt: string;
  sections: ParsedSectionInput[];
}

export interface ChatMessageRecord {
  id: string;
  paperId: string;
  workspaceId: string;
  userId: string;
  role: "USER" | "ASSISTANT";
  content: string;
  citations: VerifiedCitation[];
  confidence?: ConfidenceLevel;
  insufficientEvidence?: boolean;
  latencyMs?: number;
  feedbackRating?: "UP" | "DOWN";
  createdAt: string;
}

const SAFE_FAILURE_CODES = new Set([
  "FAILED_VALIDATION",
  "FAILED_MALWARE",
  "FAILED_PARSING",
  "FAILED_OCR",
  "FAILED_EMBEDDING",
]);

function sanitizeFailureReason(err: unknown): { failureCode: string; failureReason: string } {
  const typed = err as (Error & { failureCode?: string }) | undefined;
  if (typed?.failureCode && SAFE_FAILURE_CODES.has(typed.failureCode)) {
    return {
      failureCode: typed.failureCode,
      failureReason: typed.message || "Document processing failed.",
    };
  }
  return {
    failureCode: "FAILED_PARSING",
    failureReason: "Document processing failed due to an internal error. Please retry.",
  };
}

export interface AuditRecord {
  id: string;
  workspaceId: string;
  actorId: string;
  action: string;
  targetId: string;
  createdAt: string;
}

export const DEFAULT_USER_ID = "usr_abdullah_jan";
export const DEFAULT_WORKSPACE_ID = "ws_bio_ml_lab";

export function getDefaultMembership(workspaceId = DEFAULT_WORKSPACE_ID): WorkspaceMembership {
  return {
    workspaceId,
    userId: DEFAULT_USER_ID,
    role: "OWNER",
  };
}

class ScholarLensRuntime {
  public readonly llm: LlmProvider;
  public readonly embedder: EmbeddingProvider;
  public readonly storage: ObjectStorage;
  public readonly vectorSource: VectorSearchSource;
  public readonly dbEnabled: boolean;

  public papers = new Map<string, PaperRecord>();
  public chunks: StoredChunkRecord[] = [];
  public messages = new Map<string, ChatMessageRecord[]>();
  public summaries = new Map<string, StructuredPaperSummary>();
  public collections = new Map<string, CollectionRecord>();
  public auditLogs: AuditRecord[] = [];

  private initialized = false;

  constructor() {
    const env = getEnv();
    this.dbEnabled = isDatabaseConfigured();

    if (env.GEMINI_API_KEY && !env.GEMINI_API_KEY.startsWith("sk-")) {
      this.llm = new GeminiLlmProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL, env.LLM_TIMEOUT_MS);
      this.embedder = new GeminiEmbeddingProvider(
        env.GEMINI_API_KEY,
        env.GEMINI_EMBEDDING_MODEL,
        env.GEMINI_EMBEDDING_DIMENSIONS,
      );
    } else if (env.LLM_API_KEY && !env.LLM_API_KEY.startsWith("sk-replace")) {
      this.llm = new OpenAiCompatibleLlmProvider(env.LLM_API_BASE_URL, env.LLM_API_KEY, env.LLM_TIMEOUT_MS);
      this.embedder = new OpenAiCompatibleEmbeddingProvider(
        env.EMBEDDING_API_BASE_URL,
        env.EMBEDDING_API_KEY,
        env.EMBEDDING_MODEL,
        env.EMBEDDING_DIMENSIONS,
      );
    } else {
      this.llm = new DeterministicGroundedLlmProvider();
      this.embedder = new DeterministicHashEmbeddingProvider(env.GEMINI_EMBEDDING_DIMENSIONS || 768);
    }

    if (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
      this.storage = new SupabaseObjectStorage(
        env.NEXT_PUBLIC_SUPABASE_URL,
        env.SUPABASE_SERVICE_ROLE_KEY,
        env.SUPABASE_STORAGE_BUCKET,
      );
    } else {
      this.storage = new InMemoryObjectStorage();
    }

    this.vectorSource = this.dbEnabled
      ? new PgVectorSearchSource()
      : new InMemoryVectorSearchSource(() => this.chunks);
  }

  async ensureSeeded(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;

    // Never seed dummy papers or run extra startup upserts when backed by live Postgres or production
    if (this.dbEnabled || process.env.NODE_ENV === "production") {
      return;
    }

    const seedPapers: Array<Omit<PaperRecord, "fileKey" | "fileHash" | "createdAt" | "updatedAt">> = [
      {
        id: "pap_attention_2017",
        workspaceId: DEFAULT_WORKSPACE_ID,
        uploadedById: DEFAULT_USER_ID,
        originalName: "Attention_Is_All_You_Need.pdf",
        title: "Attention Is All You Need",
        authors: [
          "Ashish Vaswani",
          "Noam Shazeer",
          "Niki Parmar",
          "Jakob Uszkoreit",
          "Llion Jones",
          "Aidan N. Gomez",
          "Lukasz Kaiser",
          "Illia Polosukhin",
        ],
        abstract:
          "We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.",
        doi: "10.48550/arXiv.1706.03762",
        year: 2017,
        venue: "NeurIPS 2017",
        category: "Foundation Models & Transformers",
        fileSizeBytes: 2_215_244,
        pageCount: 15,
        status: "READY",
        stage: "COMPLETED",
        progress: 1.0,
        parserUsed: "grobid",
        citationCount: 98400,
        sections: [
          {
            title: "1. Introduction",
            pageStart: 1,
            pageEnd: 2,
            text: "Recurrent neural networks, long short-term memory and gated recurrent neural networks in particular, have been firmly established as state of the art approaches in sequence modeling and transduction problems. Recurrent models inherently preclude parallelization within training examples, which becomes critical at longer sequence lengths. We propose the Transformer, a model architecture eschewing recurrence and instead relying entirely on an attention mechanism to draw global dependencies between input and output.",
          },
          {
            title: "3. Model Architecture",
            pageStart: 3,
            pageEnd: 5,
            text: "The Transformer follows an encoder-decoder structure using stacked self-attention and point-wise, fully connected layers. We compute Scaled Dot-Product Attention on a set of queries packed into a matrix Q, keys K, and values V, scaling by 1 over the square root of d_k. Multi-head attention allows the model to jointly attend to information from different representation subspaces at different positions using 8 parallel attention layers with d_model = 512.",
          },
          {
            title: "5. Training & Datasets",
            pageStart: 7,
            pageEnd: 8,
            text: "We trained on the standard WMT 2014 English-German dataset consisting of about 4.5 million sentence pairs and the WMT 2014 English-French dataset consisting of 36M sentences. We used the Adam optimizer with beta1 = 0.9, beta2 = 0.98 and epsilon = 1e-9, trained on 8 NVIDIA P100 GPUs for 3.5 days.",
          },
          {
            title: "6. Results",
            pageStart: 8,
            pageEnd: 9,
            text: "On the WMT 2014 English-to-German translation task, the big Transformer model achieves 28.4 BLEU, improving over the existing best results including ensembles by over 2.0 BLEU. On the WMT 2014 English-to-French translation task, our big model achieves a BLEU score of 41.8 after training for 3.5 days on eight GPUs, at a small fraction of the training costs of the best models from the literature.",
          },
          {
            title: "7. Limitations & Future Work",
            pageStart: 10,
            pageEnd: 10,
            text: "Self-attention has quadratic computational complexity O(n^2 * d) with respect to sequence length n, which can be prohibitive for very long inputs such as images, audio, and video. In future work we plan to investigate local, restricted attention mechanisms to efficiently handle large inputs and outputs.",
          },
        ],
      },
      {
        id: "pap_verifiable_rag_2024",
        workspaceId: DEFAULT_WORKSPACE_ID,
        uploadedById: DEFAULT_USER_ID,
        originalName: "Verifiable_RAG_Deterministic_Chunk_Grounding.pdf",
        title: "Verifiable Retrieval-Augmented Generation via Deterministic Chunk Grounding",
        authors: ["Dr. Elena Vance", "Marcus Thorne", "Prof. Julian K. Davies"],
        abstract:
          "We present a provable citation framework binding claim generation directly to exact positional chunk boundaries in canonical PDF files, suppressing hallucination rate below 1.2% on clinical benchmarks.",
        doi: "10.48550/arXiv.2409.11892",
        year: 2024,
        venue: "arXiv:2409.11892",
        category: "Biomedical AI",
        fileSizeBytes: 4_812_900,
        pageCount: 28,
        status: "READY",
        stage: "COMPLETED",
        progress: 1.0,
        parserUsed: "grobid",
        citationCount: 48,
        sections: [
          {
            title: "1. Abstract & Problem",
            pageStart: 1,
            pageEnd: 2,
            text: "Large language models frequently fabricate plausible-looking citations even when provided with retrieved passages. We introduce deterministic post-generation citation validation to enforce strict claim-to-chunk verification in high-stakes biomedical literature synthesis.",
          },
          {
            title: "3. Methodology",
            pageStart: 4,
            pageEnd: 5,
            text: "Our pipeline combines GROBID structural sectioning, 480-token sentence-aligned chunking with 15% overlap, and pgvector HNSW cosine retrieval filtered by workspace isolation. Every generated claim must carry a verbatim quote achieving at least 0.85 normalized token-set similarity against its retrieved source chunk; otherwise the claim is stripped or refused.",
          },
          {
            title: "5. Experiments & Metrics",
            pageStart: 6,
            pageEnd: 7,
            text: "All experiments are conducted on the MIMIC-IV clinical notes dataset and PubMedQA benchmark. We evaluate our approach using AUROC, macro-F1, expected calibration error, Precision@5, Recall@10, and citation accuracy. Deterministic verification raised citation accuracy from 78.4% to 97.6% while reducing hallucination rate to 1.1%.",
          },
          {
            title: "6. Limitations",
            pageStart: 9,
            pageEnd: 9,
            text: "Strict quote matching increases false refusals by 4.2% on scanned historical PDFs with OCR artifacts and multi-column tables. Future work should integrate layout-aware vision encoders for dense table extraction.",
          },
        ],
      },
      {
        id: "pap_sparse_autoencoders_2024",
        workspaceId: DEFAULT_WORKSPACE_ID,
        uploadedById: DEFAULT_USER_ID,
        originalName: "Sparse_Autoencoders_Mechanistic_Interpretability.pdf",
        title: "Sparse Autoencoders for Mechanistic Interpretability",
        authors: ["Anthropic Research — Transformer Circuit Discovery Division"],
        abstract:
          "Scaling dictionary learning with sparse autoencoders extracts monosemantic, human-interpretable features from middle residual streams of large language models.",
        year: 2024,
        venue: "Technical Report",
        category: "Interpretability",
        fileSizeBytes: 12_994_200,
        pageCount: 42,
        status: "PROCESSING",
        stage: "EMBEDDING",
        progress: 0.74,
        parserUsed: "grobid",
        citationCount: 312,
        sections: [],
      },
      {
        id: "pap_encrypted_survey_2024",
        workspaceId: DEFAULT_WORKSPACE_ID,
        uploadedById: DEFAULT_USER_ID,
        originalName: "Attention_Mechanisms_Survey_2024_Protected.pdf",
        title: "Attention_Mechanisms_Survey_2024_Protected.pdf",
        authors: ["Protected Manuscript"],
        abstract:
          "Standard chunk extraction failed due to PDF encryption constraints (AcroForm/DocMDP). Upload an unencrypted source to resume GROBID extraction.",
        year: 2024,
        venue: "Uploaded Manuscript",
        category: "Foundation Models & Transformers",
        fileSizeBytes: 9_122_611,
        pageCount: 0,
        status: "FAILED",
        stage: "VALIDATING",
        progress: 0.08,
        failureCode: "FAILED_VALIDATION",
        failureReason:
          "PDF is password-protected or encrypted. Please upload an unencrypted manuscript.",
        parserUsed: "none",
        citationCount: 0,
        sections: [],
      },
    ];

    const now = new Date().toISOString();

    for (const p of seedPapers) {
      const fileKey = buildPaperStorageKey(p.workspaceId, p.id);
      const fileHash = sha256Hex(p.id + p.originalName);
      const record: PaperRecord = {
        ...p,
        fileKey,
        fileHash,
        createdAt: now,
        updatedAt: now,
      };
      this.papers.set(p.id, record);

      const paperChunks: StoredChunkRecord[] = [];
      if (p.status === "READY" && p.sections.length > 0) {
        const generated = chunkPaperSections(p.sections, { paperTitle: p.title });
        const vectors = await this.embedder.embedBatch(generated.map((c) => c.embeddingText));
        for (let i = 0; i < generated.length; i++) {
          const c = generated[i]!;
          const vec = vectors[i]!;
          const stored: StoredChunkRecord = {
            id: `chk_${p.id}_${i}`,
            workspaceId: p.workspaceId,
            paperId: p.id,
            paperTitle: p.title,
            sectionTitle: c.sectionTitle,
            pageStart: c.pageStart,
            pageEnd: c.pageEnd,
            content: c.content,
            embedding: vec,
          };
          this.chunks.push(stored);
          paperChunks.push(stored);
        }
      }

      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(record, paperChunks, this.embedder.model);
      }
    }
  }

  async listPapers(workspaceId: string): Promise<PaperRecord[]> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbListPapers(workspaceId);
    }
    return [...this.papers.values()].filter((p) => p.workspaceId === workspaceId);
  }

  async getPaper(paperId: string): Promise<PaperRecord | null> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbGetPaper(paperId);
    }
    return this.papers.get(paperId) ?? null;
  }

  async findDuplicatePaper(workspaceId: string, fileHash: string): Promise<PaperRecord | null> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbFindDuplicatePaper(workspaceId, fileHash);
    }
    for (const p of this.papers.values()) {
      if (p.workspaceId === workspaceId && p.fileHash === fileHash) {
        return p;
      }
    }
    return null;
  }

  async getPaperChunks(
    paperId: string,
    workspaceId?: string,
  ): Promise<Array<{ id: string; sectionTitle: string; pageStart: number; pageEnd: number; content: string }>> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbGetPaperChunks(paperId, workspaceId);
    }
    return this.chunks
      .filter((c) => c.paperId === paperId && (!workspaceId || c.workspaceId === workspaceId))
      .map((c) => ({
        id: c.id,
        sectionTitle: c.sectionTitle,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        content: c.content,
      }));
  }

  async getChatMessages(
    paperId: string,
    workspaceId: string,
    userId: string,
  ): Promise<ChatMessageRecord[]> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbGetChatMessages(paperId, workspaceId, userId);
    }
    return (this.messages.get(paperId) ?? []).filter((m) => m.userId === userId);
  }

  async appendChatMessages(
    paperId: string,
    paperTitle: string,
    workspaceId: string,
    userId: string,
    msgs: ChatMessageRecord[],
  ): Promise<void> {
    if (this.dbEnabled) {
      await dbAppendChatMessages(paperId, paperTitle, workspaceId, userId, msgs);
      return;
    }
    const existing = this.messages.get(paperId) ?? [];
    this.messages.set(paperId, [...existing, ...msgs]);
  }

  async getSummary(paperId: string): Promise<StructuredPaperSummary | null> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbGetSummary(paperId);
    }
    return this.summaries.get(paperId) ?? null;
  }

  async saveSummary(paperId: string, summary: StructuredPaperSummary): Promise<void> {
    if (this.dbEnabled) {
      await dbSaveSummary(paperId, this.llm.name, summary);
      return;
    }
    this.summaries.set(paperId, summary);
  }

  async listCollections(workspaceId: string): Promise<CollectionRecord[]> {
    await this.ensureSeeded();
    if (this.dbEnabled) {
      return dbListCollections(workspaceId);
    }
    return [...this.collections.values()].filter((c) => c.workspaceId === workspaceId);
  }

  async createCollection(params: {
    workspaceId: string;
    name: string;
    description?: string;
  }): Promise<CollectionRecord> {
    await this.ensureSeeded();
    const id = `col_${randomUUID().slice(0, 10)}`;
    if (this.dbEnabled) {
      return dbCreateCollection({ id, ...params });
    }
    const record: CollectionRecord = {
      id,
      workspaceId: params.workspaceId,
      name: params.name,
      description: params.description,
      paperIds: [],
      createdAt: new Date().toISOString(),
    };
    this.collections.set(id, record);
    return record;
  }

  async addPaperToCollection(
    workspaceId: string,
    collectionId: string,
    paperId: string,
  ): Promise<boolean> {
    if (this.dbEnabled) {
      return dbAddPaperToCollection(workspaceId, collectionId, paperId);
    }
    const col = this.collections.get(collectionId);
    if (!col || col.workspaceId !== workspaceId) return false;
    if (!col.paperIds.includes(paperId)) {
      col.paperIds.push(paperId);
    }
    return true;
  }

  async removePaperFromCollection(
    workspaceId: string,
    collectionId: string,
    paperId: string,
  ): Promise<boolean> {
    if (this.dbEnabled) {
      return dbRemovePaperFromCollection(workspaceId, collectionId, paperId);
    }
    const col = this.collections.get(collectionId);
    if (!col || col.workspaceId !== workspaceId) return false;
    col.paperIds = col.paperIds.filter((id) => id !== paperId);
    return true;
  }

  async setMessageFeedback(params: {
    messageId: string;
    paperId: string;
    workspaceId: string;
    userId: string;
    rating: "UP" | "DOWN";
    reason?: string;
  }): Promise<boolean> {
    if (this.dbEnabled) {
      return dbSetMessageFeedback(params);
    }
    const list = this.messages.get(params.paperId) ?? [];
    const target = list.find(
      (m) =>
        m.id === params.messageId &&
        m.workspaceId === params.workspaceId &&
        m.userId === params.userId,
    );
    if (!target) return false;
    target.feedbackRating = params.rating;
    return true;
  }

  async reprocessPaper(paperId: string, userId: string): Promise<PaperRecord | null> {
    await this.ensureSeeded();
    const paper = await this.getPaper(paperId);
    if (!paper) return null;

    paper.status = "PROCESSING";
    paper.stage = "VALIDATING";
    paper.progress = 0.05;
    paper.failureCode = undefined;
    paper.failureReason = undefined;
    paper.updatedAt = new Date().toISOString();
    this.papers.set(paperId, paper);

    try {
      const result = await runIngestionPipeline(
        {
          paperId: paper.id,
          workspaceId: paper.workspaceId,
          fileKey: paper.fileKey,
          originalName: paper.originalName,
          expectedSha256: paper.fileHash,
          onProgress: ({ stage, progress }) => {
            paper.stage = stage;
            paper.progress = progress;
            paper.updatedAt = new Date().toISOString();
          },
        },
        { storage: this.storage, embedder: this.embedder },
      );

      paper.title = result.document.title;
      paper.abstract =
        result.document.abstract ?? result.chunks[0]?.content.slice(0, 240) ?? "Indexed manuscript.";
      paper.pageCount = result.document.pageCount;
      paper.parserUsed = result.document.parserUsed;
      paper.sections = result.document.sections;
      paper.citationCount = result.chunks.length;
      paper.status = "READY";
      paper.stage = "COMPLETED";
      paper.progress = 1.0;
      paper.updatedAt = new Date().toISOString();

      const newChunks: StoredChunkRecord[] = result.chunks.map((c) => ({
        id: `chk_${paper.id}_${c.chunkIndex}`,
        workspaceId: paper.workspaceId,
        paperId: paper.id,
        paperTitle: paper.title,
        sectionTitle: c.sectionTitle,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        content: c.content,
        embedding: c.embedding,
      }));

      this.chunks = this.chunks.filter((c) => c.paperId !== paper.id);
      this.chunks.push(...newChunks);

      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, newChunks, this.embedder.model);
        await dbRecordAudit({
          workspaceId: paper.workspaceId,
          actorId: userId,
          action: "PAPER_REPROCESSED",
          targetType: "PAPER",
          targetId: paper.id,
        }).catch(() => {});
      }
    } catch (err) {
      const safe = sanitizeFailureReason(err);
      paper.status = "FAILED";
      paper.failureCode = safe.failureCode;
      paper.failureReason = safe.failureReason;
      paper.updatedAt = new Date().toISOString();
      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, [], this.embedder.model).catch(() => {});
      }
    }

    return paper;
  }

  async ingestUploadedPdf(params: {
    workspaceId: string;
    userId: string;
    originalName: string;
    buffer: Buffer;
  }): Promise<{ paper: PaperRecord; duplicate?: PaperRecord }> {
    await this.ensureSeeded();
    const fileHash = sha256Hex(params.buffer);

    const existing = await this.findDuplicatePaper(params.workspaceId, fileHash);
    if (existing) {
      return { paper: existing, duplicate: existing };
    }

    const paperId = `pap_${randomUUID().slice(0, 10)}`;
    const fileKey = buildPaperStorageKey(params.workspaceId, paperId);
    const now = new Date().toISOString();

    await this.storage.putObject(fileKey, params.buffer, "application/pdf");

    const paper: PaperRecord = {
      id: paperId,
      workspaceId: params.workspaceId,
      uploadedById: params.userId,
      originalName: params.originalName,
      title: params.originalName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "),
      authors: ["Uploaded Author"],
      abstract: "Processing manuscript...",
      year: new Date().getFullYear(),
      venue: "Uploaded Manuscript",
      category: "Uploaded",
      fileKey,
      fileHash,
      fileSizeBytes: params.buffer.length,
      pageCount: 1,
      status: "PROCESSING",
      stage: "VALIDATING",
      progress: 0.05,
      parserUsed: "pending",
      citationCount: 0,
      createdAt: now,
      updatedAt: now,
      sections: [],
    };
    this.papers.set(paperId, paper);

    try {
      const result = await runIngestionPipeline(
        {
          paperId,
          workspaceId: params.workspaceId,
          fileKey,
          originalName: params.originalName,
          expectedSha256: fileHash,
          onProgress: ({ stage, progress }) => {
            paper.stage = stage;
            paper.progress = progress;
            paper.updatedAt = new Date().toISOString();
          },
        },
        { storage: this.storage, embedder: this.embedder },
      );

      paper.title = result.document.title;
      paper.abstract =
        result.document.abstract ??
        result.chunks[0]?.content.slice(0, 240) ??
        "Indexed manuscript.";
      paper.pageCount = result.document.pageCount;
      paper.parserUsed = result.document.parserUsed;
      paper.sections = result.document.sections;
      paper.citationCount = result.chunks.length;
      paper.status = "READY";
      paper.stage = "COMPLETED";
      paper.progress = 1.0;
      paper.updatedAt = new Date().toISOString();

      const newChunks: StoredChunkRecord[] = result.chunks.map((c) => ({
        id: `chk_${paperId}_${c.chunkIndex}`,
        workspaceId: params.workspaceId,
        paperId,
        paperTitle: paper.title,
        sectionTitle: c.sectionTitle,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        content: c.content,
        embedding: c.embedding,
      }));

      this.chunks = this.chunks.filter((c) => c.paperId !== paperId);
      this.chunks.push(...newChunks);

      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, newChunks, this.embedder.model);
        await dbRecordAudit({
          workspaceId: params.workspaceId,
          actorId: params.userId,
          action: "PAPER_UPLOADED",
          targetType: "PAPER",
          targetId: paperId,
        }).catch(() => {});
      }

      this.recordAudit(params.workspaceId, params.userId, "PAPER_UPLOADED", paperId);
    } catch (err) {
      const safe = sanitizeFailureReason(err);
      paper.status = "FAILED";
      paper.failureCode = safe.failureCode;
      paper.failureReason = safe.failureReason;
      paper.updatedAt = new Date().toISOString();
      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, [], this.embedder.model).catch(() => {});
      }
    }

    return { paper };
  }

  async ingestDirectUploadedPdf(params: {
    paperId: string;
    workspaceId: string;
    userId: string;
    originalName: string;
    fileKey: string;
    fileHash: string;
    fileSizeBytes: number;
  }): Promise<{ paper: PaperRecord; duplicate?: PaperRecord }> {
    await this.ensureSeeded();

    const existing = await this.findDuplicatePaper(params.workspaceId, params.fileHash);
    if (existing) {
      return { paper: existing, duplicate: existing };
    }

    const now = new Date().toISOString();
    const paper: PaperRecord = {
      id: params.paperId,
      workspaceId: params.workspaceId,
      uploadedById: params.userId,
      originalName: params.originalName,
      title: params.originalName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "),
      authors: ["Uploaded Author"],
      abstract: "Processing manuscript...",
      year: new Date().getFullYear(),
      venue: "Uploaded Manuscript",
      category: "Uploaded",
      fileKey: params.fileKey,
      fileHash: params.fileHash,
      fileSizeBytes: params.fileSizeBytes,
      pageCount: 1,
      status: "PROCESSING",
      stage: "VALIDATING",
      progress: 0.05,
      parserUsed: "pending",
      citationCount: 0,
      createdAt: now,
      updatedAt: now,
      sections: [],
    };
    this.papers.set(params.paperId, paper);

    try {
      const result = await runIngestionPipeline(
        {
          paperId: params.paperId,
          workspaceId: params.workspaceId,
          fileKey: params.fileKey,
          originalName: params.originalName,
          expectedSha256: params.fileHash,
          onProgress: ({ stage, progress }) => {
            paper.stage = stage;
            paper.progress = progress;
            paper.updatedAt = new Date().toISOString();
          },
        },
        { storage: this.storage, embedder: this.embedder },
      );

      paper.title = result.document.title;
      paper.abstract =
        result.document.abstract ??
        result.chunks[0]?.content.slice(0, 240) ??
        "Indexed manuscript.";
      paper.pageCount = result.document.pageCount;
      paper.parserUsed = result.document.parserUsed;
      paper.sections = result.document.sections;
      paper.citationCount = result.chunks.length;
      paper.status = "READY";
      paper.stage = "COMPLETED";
      paper.progress = 1.0;
      paper.updatedAt = new Date().toISOString();

      const newChunks: StoredChunkRecord[] = result.chunks.map((c) => ({
        id: `chk_${params.paperId}_${c.chunkIndex}`,
        workspaceId: params.workspaceId,
        paperId: params.paperId,
        paperTitle: paper.title,
        sectionTitle: c.sectionTitle,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        content: c.content,
        embedding: c.embedding,
      }));

      this.chunks = this.chunks.filter((c) => c.paperId !== params.paperId);
      this.chunks.push(...newChunks);

      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, newChunks, this.embedder.model);
        await dbRecordAudit({
          workspaceId: params.workspaceId,
          actorId: params.userId,
          action: "PAPER_UPLOADED",
          targetType: "PAPER",
          targetId: params.paperId,
        }).catch(() => {});
      }

      this.recordAudit(params.workspaceId, params.userId, "PAPER_UPLOADED", params.paperId);
    } catch (err) {
      const safe = sanitizeFailureReason(err);
      paper.status = "FAILED";
      paper.failureCode = safe.failureCode;
      paper.failureReason = safe.failureReason;
      paper.updatedAt = new Date().toISOString();
      if (this.dbEnabled) {
        await dbUpsertPaperWithChunks(paper, [], this.embedder.model).catch(() => {});
      }
    }

    return { paper };
  }

  async deletePaperHard(workspaceId: string, userId: string, paperId: string): Promise<boolean> {
    await this.ensureSeeded();
    const paper = await this.getPaper(paperId);
    if (!paper || paper.workspaceId !== workspaceId) return false;

    this.papers.delete(paperId);
    this.chunks = this.chunks.filter((c) => c.paperId !== paperId);
    this.messages.delete(paperId);
    this.summaries.delete(paperId);

    if (this.dbEnabled) {
      await dbDeletePaper(paperId, workspaceId);
      await dbRecordAudit({
        workspaceId,
        actorId: userId,
        action: "PAPER_DELETED",
        targetType: "PAPER",
        targetId: paperId,
      }).catch(() => {});
    }

    await this.storage.deleteObject(paper.fileKey).catch(() => {});
    this.recordAudit(workspaceId, userId, "PAPER_DELETED", paperId);
    return true;
  }

  recordAudit(workspaceId: string, actorId: string, action: string, targetId: string): void {
    this.auditLogs.unshift({
      id: `aud_${randomUUID().slice(0, 8)}`,
      workspaceId,
      actorId,
      action,
      targetId,
      createdAt: new Date().toISOString(),
    });
  }
}

const globalForRuntime = globalThis as unknown as {
  __scholarLensRuntime?: ScholarLensRuntime;
};

export function getRuntime(): ScholarLensRuntime {
  if (!globalForRuntime.__scholarLensRuntime) {
    globalForRuntime.__scholarLensRuntime = new ScholarLensRuntime();
  }
  return globalForRuntime.__scholarLensRuntime;
}
