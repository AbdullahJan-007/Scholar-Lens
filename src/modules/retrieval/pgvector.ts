import { Prisma } from "@prisma/client";
import { getPrisma } from "@/shared/prisma";
import type { StoredChunkRecord, VectorSearchSource } from "./service";

interface RawVectorRow {
  id: string;
  workspace_id: string;
  paper_id: string;
  paper_title: string | null;
  section_title: string | null;
  page_start: number | null;
  page_end: number | null;
  content: string;
  embedding_text: string | null;
  similarity: number;
}

export function formatVectorLiteral(values: number[]): string {
  return `[${values.map((v) => (Number.isFinite(v) ? v : 0)).join(",")}]`;
}

function parseVectorText(text: string | null): number[] {
  if (!text) return [];
  const trimmed = text.trim().replace(/^\[/, "").replace(/\]$/, "");
  if (!trimmed) return [];
  return trimmed.split(",").map((s) => Number(s));
}

/**
 * Production PostgreSQL + pgvector HNSW cosine similarity search source.
 * Strictly uses parameterized Prisma.sql tagged templates (SEC-04 compliant).
 * Always enforces workspace_id and paper_id scoping in the SQL WHERE clause (SEC-01).
 */
export class PgVectorSearchSource implements VectorSearchSource {
  async searchByVector(
    workspaceId: string,
    paperIds: string[],
    queryVector: number[],
    limit: number,
  ): Promise<Array<StoredChunkRecord & { similarity: number }>> {
    if (paperIds.length === 0 || queryVector.length === 0) {
      return [];
    }

    const prisma = getPrisma();
    const vectorLiteral = formatVectorLiteral(queryVector);

    const rows = await prisma.$queryRaw<RawVectorRow[]>(Prisma.sql`
      SELECT
        c.id,
        c.workspace_id,
        c.paper_id,
        p.title AS paper_title,
        c.section_title,
        c.page_start,
        c.page_end,
        c.content,
        c.embedding::text AS embedding_text,
        (1 - (c.embedding <=> ${vectorLiteral}::extensions.vector))::float AS similarity
      FROM paper_chunks c
      INNER JOIN papers p ON p.id = c.paper_id AND p.workspace_id = ${workspaceId}
      WHERE c.workspace_id = ${workspaceId}
        AND c.paper_id = ANY(${paperIds}::text[])
        AND c.embedding IS NOT NULL
      ORDER BY c.embedding <=> ${vectorLiteral}::extensions.vector ASC
      LIMIT ${limit}
    `);

    return rows.map((row) => ({
      id: row.id,
      workspaceId: row.workspace_id,
      paperId: row.paper_id,
      paperTitle: row.paper_title ?? "Untitled Manuscript",
      sectionTitle: row.section_title ?? "Document",
      pageStart: row.page_start ?? 1,
      pageEnd: row.page_end ?? row.page_start ?? 1,
      content: row.content,
      embedding: parseVectorText(row.embedding_text),
      similarity: Number.isFinite(row.similarity) ? row.similarity : 0,
    }));
  }
}
