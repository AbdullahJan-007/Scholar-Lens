# Architecture — ScholarLens

## 1. Architectural Style: Modular Monolith

One codebase, one deployable web app, plus a separately deployed **worker process** built from the same codebase. Modules communicate through explicit TypeScript service interfaces — never by reaching into another module's tables or internals.

```mermaid
flowchart TD
    B["Browser"] --> UI["Next.js App Router UI (RSC + Client Components)"]
    UI --> API["Route Handlers / Server Actions"]
    API --> MW["Middleware: Auth · Rate limit · Request ID · Zod validation"]
    MW --> SVC["Application Services"]
    subgraph SVC_G["Modular Monolith (src/modules)"]
      AUTH["identity (Auth & AuthZ)"]
      PAP["papers (Library)"]
      ING["ingestion (Pipeline orchestration)"]
      RET["retrieval (Vector search + rerank)"]
      CHAT["chat (Q&A)"]
      SUM["summary"]
      CMP["comparison (post-MVP)"]
      AUD["audit"]
    end
    SVC --> SVC_G
    SVC_G --> PG[("PostgreSQL 16 + pgvector")]
    SVC_G --> S3[("S3 / MinIO (SSE)")]
    SVC_G --> RQ[("Redis: BullMQ + rate limits")]
    RQ --> W["Worker process"]
    W --> GROBID["GROBID"]
    W --> OCR["Tesseract OCR"]
    W --> AV["ClamAV"]
    W --> EMB["Embedding Provider"]
    W --> PG
    W --> S3
    CHAT --> LLM["LLM Provider (OpenAI-compatible)"]
    RET --> EMB
```

### 1.1 Runtime Processes

| Process | Responsibility | Scaling |
|---|---|---|
| `web` (Next.js) | UI, API, auth, Q&A streaming, enqueue jobs | Horizontal, stateless |
| `worker` (Node + BullMQ) | Scan, parse, OCR, chunk, embed, index | Horizontal by queue concurrency |
| `postgres` | Relational data + vectors | Vertical first, then read replicas |
| `redis` | Queues, rate limiting, short-lived cache | Single node → managed Redis |
| `minio`/S3 | Encrypted PDF storage | Managed |
| `grobid` | Academic structure extraction (TEI XML) | 1–N containers behind worker |
| `clamav` | Malware scanning | Sidecar |

## 2. Module Boundaries

| Module | Owns tables | Public interface (examples) | May depend on |
|---|---|---|---|
| `identity` | User, Workspace, WorkspaceMember | `getCurrentUser()`, `requireWorkspaceRole(wsId, role)`, `assertPaperAccess()` | — |
| `papers` | Paper, PaperSection, PaperReference, Collection* | `createPaperFromUpload()`, `listPapers()`, `deletePaper()` | identity, storage, audit |
| `ingestion` | IngestionJob | `enqueueIngestion()`, stage handlers | papers, storage, ai |
| `retrieval` | PaperChunk (read) | `retrieve(query, scope)` | ai, identity |
| `chat` | Chat, ChatMessage | `askQuestion()`, `getHistory()` | retrieval, ai, identity |
| `summary` | PaperSummary | `generateSummary(paperId)` | retrieval, ai |
| `audit` | AuditLog | `record(event)` | — |
| `shared/ai` | — | `LlmProvider`, `EmbeddingProvider`, `TokenCounter` | — |
| `shared/storage` | — | `ObjectStorage` (signed URLs, put/get/delete) | — |

**Rule:** cross-module calls only through `src/modules/<module>/index.ts`. Enforced by `eslint-plugin-boundaries` (see [engineering-rules.md](engineering-rules.md)).

### 2.1 Layering inside each module

```
route handler (HTTP, Zod parse, auth context)
   → service (business logic, authorization, transactions)
       → repository (Prisma / raw SQL, always workspace-scoped)
       → adapters (LLM, embeddings, storage, queue)
```

Route handlers contain **no** business logic. Services are framework-agnostic and unit-testable with fakes.

## 3. Key Data Flows

### 3.1 Upload & Ingestion (async)

```mermaid
sequenceDiagram
    participant U as User
    participant W as Web API
    participant S as S3/MinIO
    participant DB as Postgres
    participant Q as BullMQ
    participant K as Worker
    U->>W: POST /api/papers/upload-url (name, size, sha256)
    W->>DB: duplicate check (workspaceId, fileHash)
    W-->>U: signed PUT URL (5 min) + paperId
    U->>S: PUT pdf
    U->>W: POST /api/papers/:id/complete
    W->>S: HEAD object (size, content-type)
    W->>DB: Paper status=UPLOADED
    W->>Q: enqueue ingest(paperId)
    K->>Q: pick job
    K->>K: scan → extract → (OCR) → clean → sections → refs → chunk → embed → index
    K->>DB: chunks + vectors, status=READY
    U->>W: GET /api/papers/:id/status (poll / SSE)
```

### 3.2 Grounded Q&A (sync, streamed)

```mermaid
sequenceDiagram
    participant U as User
    participant C as Chat Service
    participant R as Retrieval
    participant L as LLM
    participant V as Citation Validator
    U->>C: question + scope
    C->>C: authorize, rate-limit, load last N turns
    C->>R: rewrite query → embed → vector search (scoped) → threshold → rerank
    R-->>C: top-k chunks (≤ 4 per paper)
    alt no chunk ≥ threshold
      C-->>U: "Insufficient evidence in the provided document(s)."
    else
      C->>L: grounded prompt (system rules + delimited untrusted context)
      L-->>C: JSON {answer, claims[], citations[]}
      C->>V: validate each citation vs retrieved chunk text
      V-->>C: verified / stripped citations, groundedness score
      C-->>U: answer + verified citations + confidence
    end
```

## 4. Design Decisions (ADR Summary)

Each decision documents three maturity levels, trade-offs, risks, and the chosen production solution.

### ADR-001 — Overall architecture

| Level | Approach |
|---|---|
| Junior | Everything inside Next.js API routes; PDF parsing runs in the request. |
| Senior | Modular monolith with a separate worker process and queue. |
| Staff | Modular monolith with enforced boundaries, outbox-style job enqueueing, interfaces designed so `ingestion` could be extracted into a service later without rewriting callers. |

- **Trade-offs:** Microservices give independent scaling but add network calls, distributed transactions, and ops burden a small team cannot afford.
- **Risks:** Boundaries erode over time ("big ball of mud").
- **Recommended:** Modular monolith + worker; lint-enforced module boundaries; extract only when a module has a proven independent scaling need.

### ADR-002 — Vector store

| Level | Approach |
|---|---|
| Junior | Store embeddings as JSON arrays and compute cosine similarity in Node. |
| Senior | PostgreSQL + pgvector with HNSW index. |
| Staff | pgvector with HNSW (`vector_cosine_ops`), workspace filter applied **inside** the SQL query, `hnsw.ef_search` tuned, embedding model/version stored per chunk for safe re-embedding, abstraction (`VectorIndex`) to migrate to a dedicated store (Qdrant/pgvecto.rs) if > ~10M chunks. |

- **Trade-offs:** A dedicated vector DB scales further but splits data, permissions, and transactions across systems.
- **Risks:** Filtered HNSW search can return fewer than k rows when the filter is selective.
- **Recommended:** pgvector + HNSW; enable `hnsw.iterative_scan = relaxed_order` (pgvector ≥ 0.8) or over-fetch (k × 4) then filter; per-paper scope uses B-tree on `paper_id` and may use exact search for small papers.

### ADR-003 — PDF parsing

| Level | Approach |
|---|---|
| Junior | `pdf-parse` → one big string. |
| Senior | GROBID for structure, pdfjs fallback. |
| Staff | Parser chain with a **quality score**: GROBID TEI → pdfjs (positional text, column detection) → OCR (Tesseract) when text density < threshold. Each output normalized into a common `ParsedDocument` model with page mapping, so downstream stages are parser-agnostic. |

- **Trade-offs:** GROBID adds a JVM container (~2–4 GB RAM) but gives sections, references, and metadata.
- **Risks:** GROBID page mapping can be imprecise; OCR is slow.
- **Recommended:** Parser chain with quality scoring; page numbers derived from pdfjs coordinates when GROBID coordinates are missing; OCR capped by page count in MVP.

### ADR-004 — Chunking

| Level | Approach |
|---|---|
| Junior | Fixed 1000-character splits. |
| Senior | Token-based recursive splitting with overlap. |
| Staff | **Section-aware, sentence-boundary** chunking: 350–500 tokens, 15% overlap, never crossing section boundaries, each chunk carries `page_start/page_end`, `section_title`, and a contextual header ("Paper title › Section") prepended for embedding only. Tables/figure captions become separate chunks. |

- **Trade-offs:** Smaller chunks → precise citations, but less context per chunk.
- **Risks:** Chunk config changes silently degrade quality.
- **Recommended:** Section-aware chunking with versioned config (`chunker_version`); any change must pass the RAG eval gate in CI.

### ADR-005 — Retrieval & reranking

| Level | Approach |
|---|---|
| Junior | Top-5 vector search, everything goes into the prompt. |
| Senior | Top-k + similarity threshold + max chunks per paper. |
| Staff | Query rewriting (conversation → standalone question) → vector top-40 → MMR diversification → cross-encoder or LLM reranker → top-8 within token budget; hybrid BM25 (Postgres `tsvector`) + vector fused via Reciprocal Rank Fusion post-MVP. |

- **Trade-offs:** Reranking adds 150–600 ms latency and cost.
- **Risks:** Threshold too high → false refusals; too low → noisy context.
- **Recommended:** MVP: rewrite → top-24 → threshold 0.60 → MMR → top-8 (≤ 4 per paper). Reranker behind a feature flag; enable when eval shows ≥ 5% precision@5 gain.

### ADR-006 — Citation validation

| Level | Approach |
|---|---|
| Junior | Trust model citations as returned. |
| Senior | Check cited chunk ID exists in retrieved set. |
| Staff | Structured JSON output; each citation references a retrieved `chunkRef` **and** a verbatim quote; validator checks (1) chunkRef ∈ retrieved set, (2) normalized quote fuzzy-matches chunk text (token-set ratio ≥ 0.85), (3) page/section are taken **from the chunk record**, never from the model. Optional NLI/LLM-judge entailment check for claim↔quote. |

- **Trade-offs:** Strict validation increases refusals.
- **Risks:** Over-stripping produces answers without citations.
- **Recommended:** Staff approach; if any factual claim loses all citations, the claim is removed; if the answer loses all citations, return insufficient-evidence.

### ADR-007 — Async processing

| Level | Approach |
|---|---|
| Junior | Process in request; user waits. |
| Senior | BullMQ job per paper with retries. |
| Staff | Stage-based job with persisted checkpoints (`IngestionJob.stage`), idempotent stages, exponential backoff with jitter, dead-letter queue, per-workspace concurrency limits to prevent noisy neighbours. |

- **Recommended:** Staff approach. Enqueue after DB commit (transactional outbox table or `afterCommit` hook) to avoid orphan jobs.

### ADR-008 — Authorization

| Level | Approach |
|---|---|
| Junior | Check `userId` in some routes. |
| Senior | Middleware auth + ownership checks in services. |
| Staff | Central policy module (`can(user, action, resource)`), every repository method requires `workspaceId`, Postgres Row-Level Security as defence-in-depth, automated IDOR test matrix for every endpoint. |

- **Recommended:** Central policy + workspace-scoped repositories (MVP); RLS enabled in Phase 5.

### ADR-009 — LLM provider abstraction

| Level | Approach |
|---|---|
| Junior | Call OpenAI SDK directly from route handlers. |
| Senior | Wrapper service. |
| Staff | `LlmProvider` / `EmbeddingProvider` interfaces, model registry with context size + pricing, timeouts, retries, circuit breaker, token accounting, deterministic fake provider for tests. |

- **Recommended:** Staff approach; Vercel AI SDK or OpenAI SDK used **inside** the adapter only.

### ADR-010 — Status updates to UI

| Level | Approach |
|---|---|
| Junior | Manual page refresh. |
| Senior | Polling every 3 s. |
| Staff | SSE stream fed by Redis pub/sub, polling fallback with backoff. |

- **Recommended:** Polling (TanStack Query, 2 s → 10 s backoff) in MVP; SSE post-MVP.

## 5. Quality Attributes

| Attribute | Target | Mechanism |
|---|---|---|
| Availability | 99.5% (MVP) | Health checks, restart policies, backups |
| Latency | p95 first token ≤ 3 s | Streaming, HNSW, bounded context |
| Scalability | 10k papers / 5M chunks on single PG | HNSW, partition-ready schema |
| Security | Zero cross-tenant access | Policy layer, RLS, IDOR tests |
| Reliability | Ingestion resumable | Stage checkpoints, idempotent stages |
| Maintainability | Module boundaries enforced | ESLint boundaries, ADRs, coverage gates |
| Cost | ≤ \$0.01 per Q&A (avg) | Token budgets, caching, model routing |

## 6. Scaling Path

1. **Single VPS** (MVP): all containers via Compose.
2. **Split workers** to separate host; managed Postgres + Redis + S3.
3. **Horizontal web** behind load balancer; read replica for retrieval.
4. **Partition `paper_chunks`** by hash(workspace_id) when > 20M rows.
5. **Extract ingestion** as an independent service only if its scaling profile diverges.
