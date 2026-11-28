# Workflows — ScholarLens

## 1. Paper Ingestion Pipeline

### 1.1 State Machine

```mermaid
stateDiagram-v2
    [*] --> UPLOADED: upload confirmed
    UPLOADED --> PROCESSING: worker picks job
    PROCESSING --> READY: all stages succeed
    PROCESSING --> FAILED: non-retryable error / retries exhausted
    FAILED --> PROCESSING: reprocess (resume from failed stage)
    READY --> PROCESSING: reprocess (force from start)
    UPLOADED --> DELETING
    READY --> DELETING
    FAILED --> DELETING
    DELETING --> [*]
```

Invalid transitions (e.g., `READY → UPLOADED`) are rejected by `PaperStateMachine.transition()` and unit-tested.

### 1.2 Stages

| # | Stage | Input → Output | Retryable? | Failure code |
|---|---|---|---|---|
| 1 | `VALIDATING` | S3 object → magic bytes `%PDF-`, size ≤ 50 MB, page count ≤ 300, not encrypted | No | `FAILED_VALIDATION` |
| 2 | `SCANNING` | ClamAV `INSTREAM` | Yes (infra) / No (infected) | `FAILED_MALWARE` |
| 3 | `EXTRACTING` | GROBID `processFulltextDocument` → TEI; pdfjs per-page text | Yes | `FAILED_PARSING` |
| 4 | `OCR` (conditional) | Pages with < 100 chars/page text density → Tesseract (MVP cap: 30 pages) | Yes | `FAILED_OCR` |
| 5 | `NORMALIZING` | Fix hyphenation, ligatures (ﬁ→fi), unicode NFKC, remove headers/footers & page numbers, strip control chars | No | `FAILED_PARSING` |
| 6 | `SECTIONING` | TEI `<div><head>` → sections; fallback heuristic (numbered headings, font size) | No | — (falls back to single "Body" section) |
| 7 | `REFERENCES` | TEI `<listBibl>` → PaperReference rows | No | — (non-fatal) |
| 8 | `METADATA` | Title, authors, abstract, DOI, year, venue from TEI header | No | — (non-fatal) |
| 9 | `CHUNKING` | Section-aware chunks (§1.4) | No | `FAILED_PARSING` |
| 10 | `EMBEDDING` | Batches of 64 chunks → EmbeddingProvider | Yes (backoff) | `FAILED_EMBEDDING` |
| 11 | `INDEXING` | Bulk insert chunks + vectors in one transaction per paper | Yes | `FAILED_UNKNOWN` |
| 12 | `FINALIZING` | status = READY, audit, notify | Yes | — |

### 1.3 Reliability Rules

- **Checkpointing:** after each stage, `IngestionJob.stage` and artifacts (`ws/{ws}/papers/{id}/derived/tei.xml`, `pages.json`, `chunks.json`) are persisted. Reprocess resumes from `lastSuccessfulStage + 1`.
- **Idempotency:** each stage deletes its own previous output before writing (e.g., `DELETE FROM paper_chunks WHERE paper_id = $1` inside the indexing transaction).
- **Retries:** BullMQ `attempts: 5`, exponential backoff `2^n × 5 s` with ±20% jitter; 429/5xx from providers retryable, 4xx not.
- **Timeouts:** GROBID 120 s, OCR 20 s/page, embedding batch 30 s, total job 15 min.
- **Dead-letter:** exhausted jobs move to `ingestion-dlq`; paper → FAILED with human-readable reason.
- **Concurrency:** worker concurrency 4; per-workspace max 2 in-flight papers (BullMQ group / rate limiter).
- **Duplicate upload:** client computes SHA-256 (Web Crypto); server re-computes during VALIDATING; mismatch → FAILED_VALIDATION; unique `(workspace_id, file_hash)` prevents duplicates.
- **Orphan protection:** papers stuck in UPLOADED > 15 min without an object → cleanup cron deletes record; PROCESSING > 30 min without heartbeat → re-enqueued.

### 1.4 Chunking Algorithm (v1)

```
for each section in document order:
    sentences = sentenceSplit(section.text)      // abbreviation-aware ("et al.", "Fig.")
    buffer = []
    for s in sentences:
        if tokens(buffer + s) > 480 and tokens(buffer) >= 120:
            emit chunk(buffer, section, pageRange(buffer))
            buffer = lastSentencesUpTo(buffer, 72 tokens)   // ~15% overlap
        buffer.append(s)
    emit remaining buffer (merge into previous if < 120 tokens)
tables & figure captions → separate chunks tagged kind=TABLE|FIGURE
embedding text = "{paperTitle} › {sectionTitle}\n\n{chunkText}"   // stored content excludes header
```

Chunk carries `pageStart`, `pageEnd`, `sectionTitle`, `tokenCount`, `contentHash`, `chunkerVersion = "v1"`.

## 2. Grounded Q&A Workflow

```mermaid
flowchart TD
    Q["User question"] --> A["AuthZ: chat owner + paper READY + rate limit"]
    A --> G["Input guard: length ≤ 2000 chars, strip control chars"]
    G --> RW["Query rewrite (last 4 turns → standalone question)"]
    RW --> E["Embed query"]
    E --> VS["Vector search: top-24, workspace + paper filter"]
    VS --> T{"Any chunk ≥ 0.60?"}
    T -- No --> REF["Return: Insufficient evidence"]
    T -- Yes --> MMR["MMR diversify, ≤ 4 chunks per paper"]
    MMR --> RR["Rerank (flag) → top-8 within token budget"]
    RR --> P["Build grounded prompt with delimited, labelled chunks"]
    P --> LLM["LLM → structured JSON"]
    LLM --> V["Citation validator"]
    V --> C{"≥ 1 verified citation per claim?"}
    C -- No --> REF
    C -- Yes --> S["Persist message + citations + retrievedChunkIds + usage"]
    S --> R["Return answer + evidence + confidence"]
```

Retrieval defaults (configurable per environment):

| Parameter | Default |
|---|---|
| `candidateK` | 24 |
| `topK` | 8 |
| `similarityThreshold` | 0.60 (cosine similarity) |
| `maxChunksPerPaper` | 4 |
| `maxContextTokens` | min(6000, 0.5 × model context) |
| `mmrLambda` | 0.7 |
| `historyTurns` | 4 |
| `citationRequired` | true |

## 3. Structured Summary Workflow

1. Check `PaperSummary` cache for `(paperId, promptVersion)` → return if present.
2. For each facet (`problem`, `method`, `datasets`, `results`, `limitations`, `futureWork`), run a facet-specific retrieval query, preferring matching sections (e.g., *Method*, *Experiments*, *Conclusion*).
3. Single LLM call with all facet contexts → JSON `{ facet: { text, citations[] } }`.
4. Validate citations per facet; a facet without verified evidence returns `"Not stated in the paper."`.
5. Cache result; invalidate on reprocess.

## 4. Multi-Paper Comparison (post-MVP)

1. Validate 2–5 papers, all READY, same workspace.
2. For each (paper × dimension), retrieve top-3 chunks scoped to that paper.
3. LLM fills a matrix; each cell must cite its paper's chunk; cross-paper citations are rejected by the validator.
4. Empty cells → "Not reported".

## 5. Deletion Workflow

See [database-schema.md §6](database-schema.md#6-deletion-semantics). Account deletion: delete all personal workspaces' papers (as above), remove memberships, delete chats, then delete the user; Clerk `user.deleted` webhook triggers the same job.

## 6. Onboarding Workflow

1. Clerk sign-up → webhook `user.created` (signature verified with Svix).
2. Create `User` + personal `Workspace` (type `PERSONAL`) + `WorkspaceMember(OWNER)` in one transaction (idempotent on `clerkId`).
3. Redirect to empty library with upload CTA and a sample-paper walkthrough.

## 7. Operational Workflows

| Workflow | Trigger | Action |
|---|---|---|
| Stuck job sweeper | Cron every 5 min | Re-enqueue PROCESSING papers without heartbeat > 30 min |
| Orphan upload cleanup | Cron hourly | Remove UPLOADED records with no S3 object > 15 min |
| Storage cleanup retry | DLQ | Retry failed S3 deletes |
| Chat retention | Cron daily | Delete chat messages older than retention (default 365 days, configurable) |
| RAG eval nightly | CI schedule | Run full eval set, post report |
| Backup | Cron daily | `pg_dump` + S3 versioning (see deployment) |
