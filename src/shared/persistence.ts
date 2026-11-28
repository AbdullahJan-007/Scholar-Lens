import { Prisma, type AuditAction, type FailureCode, type PaperStatus as PrismaPaperStatus } from "@prisma/client";
import { getPrisma } from "./prisma";
import { sha256Hex } from "./hash";
import { formatVectorLiteral } from "@/modules/retrieval";
import type { StoredChunkRecord } from "@/modules/retrieval";
import type { PaperRecord, ChatMessageRecord } from "./runtime";
import type { StructuredPaperSummary } from "@/modules/summary";
import type { VerifiedCitation, ConfidenceLevel } from "@/modules/chat";

const VALID_FAILURE_CODES = new Set<string>([
  "FAILED_VALIDATION",
  "FAILED_MALWARE",
  "FAILED_PARSING",
  "FAILED_OCR",
  "FAILED_EMBEDDING",
  "FAILED_UNKNOWN",
]);

function toFailureCode(code?: string): FailureCode | null {
  if (!code) return null;
  return VALID_FAILURE_CODES.has(code) ? (code as FailureCode) : "FAILED_UNKNOWN";
}

function parseAuthors(raw: Prisma.JsonValue | null): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string");
  }
  return ["Unknown Author"];
}

export async function ensureDbUserAndWorkspace(params: {
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
  workspaceName: string;
}): Promise<void> {
  const prisma = getPrisma();
  const normalizedEmail = params.email.trim().toLowerCase();

  const existingById = await prisma.user.findUnique({
    where: { id: params.userId },
    select: { id: true },
  });

  if (existingById) {
    await prisma.user.update({
      where: { id: params.userId },
      data: { name: params.name },
    });
  } else {
    // Handle existing email conflict gracefully (e.g. account re-created with new Supabase UUID)
    const conflictingEmailUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (conflictingEmailUser && conflictingEmailUser.id !== params.userId) {
      await prisma.user.update({
        where: { id: conflictingEmailUser.id },
        data: { email: `archived+${conflictingEmailUser.id}@scholarlens.local` },
      });
    }

    await prisma.user.upsert({
      where: { id: params.userId },
      update: { name: params.name },
      create: {
        id: params.userId,
        clerkId: `auth_${params.userId}`,
        email: normalizedEmail,
        name: params.name,
      },
    });
  }

  await prisma.workspace.upsert({
    where: { id: params.workspaceId },
    update: {},
    create: {
      id: params.workspaceId,
      name: params.workspaceName,
      type: "PERSONAL",
      ownerId: params.userId,
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: {
        workspaceId: params.workspaceId,
        userId: params.userId,
      },
    },
    update: {},
    create: {
      workspaceId: params.workspaceId,
      userId: params.userId,
      role: "OWNER",
    },
  });
}

export async function dbListPapers(workspaceId: string): Promise<PaperRecord[]> {
  const prisma = getPrisma();
  const rows = await prisma.paper.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    include: {
      sections: { orderBy: { order: "asc" } },
      _count: { select: { chunks: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    uploadedById: row.uploadedById,
    originalName: row.originalName,
    title: row.title ?? row.originalName.replace(/\.pdf$/i, ""),
    authors: parseAuthors(row.authors),
    abstract: row.abstract ?? "Indexed manuscript.",
    doi: row.doi ?? undefined,
    year: row.year ?? undefined,
    venue: row.venue ?? undefined,
    category: row.keywords[0] ?? "Research",
    fileKey: row.fileKey,
    fileHash: row.fileHash,
    fileSizeBytes: row.fileSizeBytes,
    pageCount: row.pageCount ?? 1,
    status: row.status as PaperRecord["status"],
    stage: row.status === "READY" ? "COMPLETED" : "EXTRACTING",
    progress: row.status === "READY" ? 1 : row.status === "FAILED" ? 0 : 0.5,
    failureCode: row.failureCode ?? undefined,
    failureReason: row.failureReason ?? undefined,
    parserUsed: row.parserUsed ?? "pdfjs-dist",
    citationCount: row._count.chunks,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    sections: row.sections.map((s) => ({
      title: s.title,
      pageStart: s.startPage ?? 1,
      pageEnd: s.endPage ?? s.startPage ?? 1,
      text: "",
      kind: "TEXT" as const,
    })),
  }));
}

export async function dbGetPaper(paperId: string): Promise<PaperRecord | null> {
  const prisma = getPrisma();
  const row = await prisma.paper.findUnique({
    where: { id: paperId },
    include: {
      sections: { orderBy: { order: "asc" } },
      _count: { select: { chunks: true } },
    },
  });
  if (!row) return null;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    uploadedById: row.uploadedById,
    originalName: row.originalName,
    title: row.title ?? row.originalName.replace(/\.pdf$/i, ""),
    authors: parseAuthors(row.authors),
    abstract: row.abstract ?? "Indexed manuscript.",
    doi: row.doi ?? undefined,
    year: row.year ?? undefined,
    venue: row.venue ?? undefined,
    category: row.keywords[0] ?? "Research",
    fileKey: row.fileKey,
    fileHash: row.fileHash,
    fileSizeBytes: row.fileSizeBytes,
    pageCount: row.pageCount ?? 1,
    status: row.status as PaperRecord["status"],
    stage: row.status === "READY" ? "COMPLETED" : "EXTRACTING",
    progress: row.status === "READY" ? 1 : row.status === "FAILED" ? 0 : 0.5,
    failureCode: row.failureCode ?? undefined,
    failureReason: row.failureReason ?? undefined,
    parserUsed: row.parserUsed ?? "pdfjs-dist",
    citationCount: row._count.chunks,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    sections: row.sections.map((s) => ({
      title: s.title,
      pageStart: s.startPage ?? 1,
      pageEnd: s.endPage ?? s.startPage ?? 1,
      text: "",
      kind: "TEXT" as const,
    })),
  };
}

export async function dbFindDuplicatePaper(
  workspaceId: string,
  fileHash: string,
): Promise<PaperRecord | null> {
  const prisma = getPrisma();
  const found = await prisma.paper.findUnique({
    where: { workspaceId_fileHash: { workspaceId, fileHash } },
    select: { id: true },
  });
  if (!found) return null;
  return dbGetPaper(found.id);
}

export async function dbGetPaperChunks(
  paperId: string,
  workspaceId?: string,
): Promise<Array<{ id: string; sectionTitle: string; pageStart: number; pageEnd: number; content: string }>> {
  const prisma = getPrisma();
  const rows = await prisma.paperChunk.findMany({
    where: workspaceId ? { paperId, workspaceId } : { paperId },
    orderBy: { chunkIndex: "asc" },
    select: {
      id: true,
      sectionTitle: true,
      pageStart: true,
      pageEnd: true,
      content: true,
    },
  });

  return rows.map((r) => ({
    id: r.id,
    sectionTitle: r.sectionTitle ?? "Document",
    pageStart: r.pageStart ?? 1,
    pageEnd: r.pageEnd ?? r.pageStart ?? 1,
    content: r.content,
  }));
}

export async function dbUpsertPaperWithChunks(
  paper: PaperRecord,
  chunks: StoredChunkRecord[],
  embeddingModel: string,
): Promise<void> {
  const prisma = getPrisma();

  await prisma.paper.upsert({
    where: { id: paper.id },
    update: {
      title: paper.title,
      authors: paper.authors,
      abstract: paper.abstract,
      doi: paper.doi ?? null,
      year: paper.year ?? null,
      venue: paper.venue ?? null,
      keywords: paper.category ? [paper.category] : [],
      pageCount: paper.pageCount,
      status: paper.status as PrismaPaperStatus,
      failureCode: toFailureCode(paper.failureCode),
      failureReason: paper.failureReason ?? null,
      parserUsed: paper.parserUsed,
    },
    create: {
      id: paper.id,
      workspaceId: paper.workspaceId,
      uploadedById: paper.uploadedById,
      originalName: paper.originalName,
      title: paper.title,
      authors: paper.authors,
      abstract: paper.abstract,
      doi: paper.doi ?? null,
      year: paper.year ?? null,
      venue: paper.venue ?? null,
      keywords: paper.category ? [paper.category] : [],
      fileKey: paper.fileKey,
      fileHash: paper.fileHash,
      fileSizeBytes: paper.fileSizeBytes,
      pageCount: paper.pageCount,
      status: paper.status as PrismaPaperStatus,
      failureCode: toFailureCode(paper.failureCode),
      failureReason: paper.failureReason ?? null,
      parserUsed: paper.parserUsed,
    },
  });

  if (paper.sections.length > 0) {
    await prisma.paperSection.deleteMany({ where: { paperId: paper.id } });
    await prisma.paperSection.createMany({
      data: paper.sections.map((s, idx) => ({
        paperId: paper.id,
        title: s.title,
        startPage: s.pageStart,
        endPage: s.pageEnd,
        order: idx,
      })),
    });
  }

  if (chunks.length > 0) {
    await prisma.paperChunk.deleteMany({ where: { paperId: paper.id } });
    await prisma.paperChunk.createMany({
      data: chunks.map((c, idx) => ({
        id: c.id,
        workspaceId: c.workspaceId,
        paperId: c.paperId,
        sectionTitle: c.sectionTitle,
        chunkIndex: idx,
        pageStart: c.pageStart,
        pageEnd: c.pageEnd,
        content: c.content,
        contentHash: sha256Hex(c.content),
        tokenCount: Math.max(1, Math.ceil(c.content.length / 4)),
        embeddingModel,
      })),
    });

    // Batch-store 768-dim pgvector embeddings via parameterized SQL (SEC-04 compliant)
    const embeddedChunks = chunks.filter((c) => c.embedding.length > 0);
    const VECTOR_BATCH = 50;
    for (let i = 0; i < embeddedChunks.length; i += VECTOR_BATCH) {
      const batch = embeddedChunks.slice(i, i + VECTOR_BATCH);
      const values = Prisma.join(
        batch.map(
          (c) => Prisma.sql`(${c.id}, ${formatVectorLiteral(c.embedding)}::extensions.vector)`,
        ),
      );
      await prisma.$executeRaw(
        Prisma.sql`UPDATE paper_chunks AS c SET embedding = v.emb FROM (VALUES ${values}) AS v(id, emb) WHERE c.id = v.id AND c.paper_id = ${paper.id}`,
      );
    }
  }
}

export async function dbDeletePaper(paperId: string, workspaceId: string): Promise<boolean> {
  const prisma = getPrisma();
  const res = await prisma.paper.deleteMany({
    where: { id: paperId, workspaceId },
  });
  return res.count > 0;
}

export async function dbGetChatMessages(
  paperId: string,
  workspaceId: string,
  userId: string,
): Promise<ChatMessageRecord[]> {
  const prisma = getPrisma();
  const chat = await prisma.chat.findFirst({
    where: { paperId, workspaceId, userId },
    include: {
      messages: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!chat) return [];

  return chat.messages.map((m) => ({
    id: m.id,
    paperId,
    workspaceId,
    userId,
    role: m.role === "USER" ? "USER" : "ASSISTANT",
    content: m.content,
    citations: Array.isArray(m.citations) ? (m.citations as unknown as VerifiedCitation[]) : [],
    confidence: (m.confidence ?? undefined) as ConfidenceLevel | undefined,
    insufficientEvidence: m.insufficientEvidence,
    latencyMs: m.latencyMs ?? undefined,
    feedbackRating: (m.feedbackRating ?? undefined) as "UP" | "DOWN" | undefined,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function dbAppendChatMessages(
  paperId: string,
  paperTitle: string,
  workspaceId: string,
  userId: string,
  messages: ChatMessageRecord[],
): Promise<void> {
  const prisma = getPrisma();
  let chat = await prisma.chat.findFirst({
    where: { paperId, workspaceId, userId },
    select: { id: true },
  });

  if (!chat) {
    chat = await prisma.chat.create({
      data: {
        workspaceId,
        userId,
        scope: "PAPER",
        paperId,
        title: `Q&A: ${paperTitle.slice(0, 80)}`,
      },
      select: { id: true },
    });
  }

  for (const m of messages) {
    await prisma.chatMessage.create({
      data: {
        id: m.id,
        chatId: chat.id,
        role: m.role,
        content: m.content,
        citations: m.citations as unknown as Prisma.InputJsonValue,
        confidence: m.confidence ?? null,
        insufficientEvidence: m.insufficientEvidence ?? false,
        latencyMs: m.latencyMs ?? null,
      },
    });
  }
}

export async function dbGetSummary(paperId: string): Promise<StructuredPaperSummary | null> {
  const prisma = getPrisma();
  const row = await prisma.paperSummary.findFirst({
    where: { paperId },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return null;
  return row.content as unknown as StructuredPaperSummary;
}

export async function dbSaveSummary(
  paperId: string,
  model: string,
  summary: StructuredPaperSummary,
): Promise<void> {
  const prisma = getPrisma();
  await prisma.paperSummary.upsert({
    where: {
      paperId_promptVersion: {
        paperId,
        promptVersion: summary.promptVersion,
      },
    },
    update: {
      model,
      content: summary as unknown as Prisma.InputJsonValue,
    },
    create: {
      paperId,
      promptVersion: summary.promptVersion,
      model,
      content: summary as unknown as Prisma.InputJsonValue,
    },
  });
}

export async function dbRecordAudit(params: {
  workspaceId: string;
  actorId: string;
  action: AuditAction;
  targetType: string;
  targetId: string;
}): Promise<void> {
  const prisma = getPrisma();
  await prisma.auditLog.create({
    data: {
      workspaceId: params.workspaceId,
      actorId: params.actorId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
    },
  });
}

export interface CollectionRecord {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
  paperIds: string[];
  createdAt: string;
}

export async function dbListCollections(workspaceId: string): Promise<CollectionRecord[]> {
  const prisma = getPrisma();
  const rows = await prisma.collection.findMany({
    where: { workspaceId },
    orderBy: { createdAt: "desc" },
    include: { papers: { select: { paperId: true } } },
  });
  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    description: r.description ?? undefined,
    paperIds: r.papers.map((p) => p.paperId),
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function dbCreateCollection(params: {
  id: string;
  workspaceId: string;
  name: string;
  description?: string;
}): Promise<CollectionRecord> {
  const prisma = getPrisma();
  const row = await prisma.collection.create({
    data: {
      id: params.id,
      workspaceId: params.workspaceId,
      name: params.name,
      description: params.description ?? null,
    },
  });
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    description: row.description ?? undefined,
    paperIds: [],
    createdAt: row.createdAt.toISOString(),
  };
}

export async function dbAddPaperToCollection(
  workspaceId: string,
  collectionId: string,
  paperId: string,
): Promise<boolean> {
  const prisma = getPrisma();
  const collection = await prisma.collection.findFirst({
    where: { id: collectionId, workspaceId },
    select: { id: true },
  });
  if (!collection) return false;

  await prisma.collectionPaper.upsert({
    where: { collectionId_paperId: { collectionId, paperId } },
    update: {},
    create: { collectionId, paperId },
  });
  return true;
}

export async function dbRemovePaperFromCollection(
  workspaceId: string,
  collectionId: string,
  paperId: string,
): Promise<boolean> {
  const prisma = getPrisma();
  const collection = await prisma.collection.findFirst({
    where: { id: collectionId, workspaceId },
    select: { id: true },
  });
  if (!collection) return false;

  await prisma.collectionPaper.deleteMany({
    where: { collectionId, paperId },
  });
  return true;
}

export async function dbSetMessageFeedback(params: {
  messageId: string;
  paperId: string;
  workspaceId: string;
  userId: string;
  rating: "UP" | "DOWN";
  reason?: string;
}): Promise<boolean> {
  const prisma = getPrisma();
  const res = await prisma.chatMessage.updateMany({
    where: {
      id: params.messageId,
      chat: {
        paperId: params.paperId,
        workspaceId: params.workspaceId,
        userId: params.userId,
      },
    },
    data: {
      feedbackRating: params.rating,
      feedbackReason: params.reason ?? null,
    },
  });
  return res.count > 0;
}
