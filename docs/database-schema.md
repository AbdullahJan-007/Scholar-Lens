# Database Schema — ScholarLens

PostgreSQL 16 + pgvector. Prisma manages relational schema; vector columns and indexes are managed by raw SQL migrations. Canonical source: [prisma/schema.prisma](../prisma/schema.prisma).

## 1. Changes vs. the Initial Draft (and why)

| Change | Reason |
|---|---|
| `onDelete: Cascade` on all child relations | Hard delete of a paper must remove sections, chunks, vectors, references, chats |
| `Chat.workspaceId` + `Chat.collectionId` relation | Every row must be scoped to a workspace for authorization |
| `PaperChunk.pageStart/pageEnd/sectionTitle/workspaceId` | Citations come from chunk metadata; denormalized `workspaceId` enables filtered vector search without joins |
| `PaperChunk.embeddingModel`, `chunkerVersion`, `contentHash` | Safe re-embedding and chunker migrations |
| `IngestionJob` table | Resumable stage checkpoints, attempts, error history |
| `PaperSummary` table | Cache structured summaries (cost control) |
| `AuditLog` table | Required for upload/delete/share/export auditing |
| `ProcessingStage` + richer `PaperStatus` | Granular dashboard and failure reasons (`FAILED_PARSING`, etc.) |
| `Workspace.type`, `Paper.visibility` | Personal vs. group workspaces; private-by-default sharing |
| `ChatMessage.groundednessScore`, `feedback` | RAG quality monitoring |
| `deletedAt` not used | Deletion is **hard** by policy (privacy); audit log keeps the event, not the content |

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ WorkspaceMember : has
    Workspace ||--o{ WorkspaceMember : has
    Workspace ||--o{ Paper : contains
    Workspace ||--o{ Collection : contains
    Workspace ||--o{ Chat : contains
    User ||--o{ Paper : uploads
    Paper ||--o{ PaperSection : has
    Paper ||--o{ PaperChunk : has
    Paper ||--o{ PaperReference : has
    Paper ||--o{ IngestionJob : processed_by
    Paper ||--o| PaperSummary : summarized_as
    PaperSection ||--o{ PaperChunk : groups
    Collection ||--o{ CollectionPaper : includes
    Paper ||--o{ CollectionPaper : in
    Chat ||--o{ ChatMessage : has
    User ||--o{ Chat : owns
    Workspace ||--o{ AuditLog : records
```

## 3. Tables (summary)

| Table | Purpose | Key constraints / indexes |
|---|---|---|
| `users` | Mirror of Clerk identity | `clerk_id` unique, `email` unique |
| `workspaces` | Tenancy boundary | `owner_id` FK |
| `workspace_members` | Role membership | unique(`workspace_id`,`user_id`); index(`user_id`) |
| `papers` | Paper metadata + status | unique(`workspace_id`,`file_hash`); index(`workspace_id`,`status`); index(`workspace_id`,`created_at desc`) |
| `paper_sections` | Detected sections | index(`paper_id`,`order`) |
| `paper_chunks` | Text chunks + vector | unique(`paper_id`,`chunk_index`); HNSW(`embedding vector_cosine_ops`); index(`workspace_id`,`paper_id`); GIN(`content_tsv`) post-MVP |
| `paper_references` | Extracted bibliography | index(`paper_id`) |
| `paper_summaries` | Cached structured summary | unique(`paper_id`,`prompt_version`) |
| `ingestion_jobs` | Pipeline checkpoints | index(`paper_id`); index(`status`) |
| `collections`, `collection_papers` | Grouping | composite PK |
| `chats`, `chat_messages` | Conversations | index(`workspace_id`,`user_id`,`created_at`); index(`chat_id`,`created_at`) |
| `audit_logs` | Security events | index(`workspace_id`,`created_at`); append-only |

## 4. pgvector Setup (raw SQL migration)

Prisma cannot fully express vector types/indexes. Create a dedicated migration:

```sql
-- prisma/migrations/0002_pgvector/migration.sql
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE paper_chunks
  ADD COLUMN IF NOT EXISTS embedding vector(1536);

-- HNSW index for cosine distance
CREATE INDEX IF NOT EXISTS paper_chunks_embedding_hnsw
  ON paper_chunks USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Filter helpers
CREATE INDEX IF NOT EXISTS paper_chunks_ws_paper_idx
  ON paper_chunks (workspace_id, paper_id);
```

Prisma model declares `embedding Unsupported("vector(1536)")?` so it does not drop the column.

### 4.1 Retrieval query (workspace-scoped, parameterized)

```sql
SET LOCAL hnsw.ef_search = 100;
SELECT c.id, c.paper_id, c.page_start, c.page_end, c.section_title, c.content,
       1 - (c.embedding <=> $1::vector) AS similarity
FROM paper_chunks c
WHERE c.workspace_id = $2
  AND c.paper_id = ANY($3::text[])
  AND c.embedding IS NOT NULL
ORDER BY c.embedding <=> $1::vector
LIMIT $4;              -- over-fetch (e.g. 24), threshold + MMR in app
```

**Rules:** always use `$queryRaw` with tagged template parameters (never `$queryRawUnsafe` with string concatenation); `workspace_id` filter is mandatory and is supplied from the authorization context, never from the client body.

### 4.2 Index choice

| Index | Build speed | Recall | Memory | Use |
|---|---|---|---|---|
| None (exact) | — | 100% | low | < 50k chunks, per-paper queries |
| IVFFlat | fast | good after `ANALYZE`, needs data first | low | bulk-loaded static corpora |
| **HNSW** | slower | excellent, incremental inserts | higher | **default** — continuous uploads |

## 5. Data Isolation Model

1. **Application layer (primary):** every repository function takes `workspaceId` as a required argument; the policy layer derives it from membership.
2. **Database layer (defence-in-depth, Phase 5):** Row-Level Security.

```sql
ALTER TABLE papers ENABLE ROW LEVEL SECURITY;
CREATE POLICY papers_ws_isolation ON papers
  USING (workspace_id = current_setting('app.workspace_id', true));
-- Set per transaction: SELECT set_config('app.workspace_id', $1, true);
```

3. **Storage layer:** object keys `ws/{workspaceId}/papers/{paperId}/original.pdf`; bucket private; access only via short-lived signed URLs issued after authorization.

## 6. Deletion Semantics

`DELETE /api/papers/:id` performs, in order:

1. Authorization (OWNER/ADMIN or uploader with MEMBER).
2. Mark `status = DELETING` (prevents concurrent ingestion), cancel queued jobs.
3. Transaction: delete paper → cascades to sections, chunks (+vectors), references, summaries, jobs, collection links, chats, messages.
4. Delete S3 objects (`original.pdf`, derived artifacts). On failure → enqueue `storage-cleanup` retry job.
5. Write `AuditLog(PAPER_DELETED)` with ids only (no content).

## 7. Migrations Policy

- Every schema change = Prisma migration committed to Git; never `db push` in shared environments.
- Destructive changes use **expand → migrate → contract** across two releases.
- Embedding model change: add `embedding_v2` column + index, backfill via worker, switch reads with feature flag, drop old column.
- Migrations run in CI against an ephemeral Postgres (Testcontainers) before merge.

## 8. Capacity Estimates

| Item | Estimate |
|---|---|
| Avg chunks per paper (20 pages) | ~80 |
| Vector size (1536 × float4) | ~6 KB |
| 10k papers → 800k chunks | ~5 GB vectors + ~2 GB HNSW + text |
| Recommended PG RAM for this scale | 16 GB (index fits in memory) |

Use `halfvec(1536)` (pgvector ≥ 0.7) to halve memory if eval shows no recall loss.
