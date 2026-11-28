# FYP Defense Script — ScholarLens

> **Presentation time:** 10–12 minutes + 5 minutes live demo + Viva Q&A  
> **Presenter:** Abdullah Jan  
> **Project:** ScholarLens — *Understand research papers with evidence, not guesses.*

---

## 1. Presentation Script (Slide-by-Slide)

### Slide 1 — Opening & Hook (1 min)
"Assalam-o-Alaikum respected panel. Every BS, MS, and FYP student here has spent nights reading 20-to-40-page academic PDFs just to answer simple questions: *What dataset did they use? What were their exact metrics? What are the limitations?*  
When students paste those questions into generic AI chatbots, they get fluent answers — often with **hallucinated numbers and fake citations**.  
**ScholarLens** solves this with one non-negotiable rule: **no answer without verified evidence**."

### Slide 2 — Problem & Gap (1.5 min)
"Research students spend significant time reading long papers, locating relevant sections, and manually preparing literature reviews. Existing chatbots provide general answers from model memory, but lack source-grounded evidence, page-level citations, and structured academic analysis. Even tools that show citations rarely *verify* whether the quoted text actually exists in the retrieved source."

### Slide 3 — Proposed Solution (1.5 min)
"ScholarLens is a production-grade, citation-grounded **Retrieval-Augmented Generation (RAG)** platform. Users upload research papers into private, role-based workspaces. ScholarLens asynchronously parses each PDF into structured sections, chunks and embeds the text in PostgreSQL with `pgvector`, and answers questions **strictly from retrieved chunks** — returning exact page numbers, section titles, and verbatim quotes. If the uploaded paper does not contain enough evidence, ScholarLens explicitly refuses: *'Insufficient evidence in the provided document(s).'* "

### Slide 4 — System Architecture (2 min)
"We designed ScholarLens as a **modular monolith** with a separate background worker process — avoiding premature microservices complexity while enforcing strict module boundaries via ESLint.
- **Frontend & API:** Next.js App Router, TypeScript strict mode, Zod validation at every boundary.
- **Database:** PostgreSQL 16 + `pgvector` with an HNSW cosine index — keeping relational data, permissions, audit logs, and vectors in a single transactional store.
- **Storage & Queue:** S3/MinIO with signed URLs and encryption at rest; Redis + BullMQ for resumable ingestion jobs.
- **Academic Parsing:** GROBID extracts TEI XML structure, sections, and references, with `pdfjs` and Tesseract OCR fallbacks."

### Slide 5 — Technical Contribution (2 min)
"Our core technical contribution is an end-to-end **evidence verification pipeline**:
1. **Resumable 12-stage ingestion:** magic-byte validation, ClamAV malware scan, SHA-256 duplicate detection, GROBID parsing, section-aware chunking (350–480 tokens, 15% overlap), batched embeddings, and atomic indexing.
2. **Scoped retrieval:** query rewriting, workspace-scoped `pgvector` HNSW search, similarity thresholding (0.60), and MMR diversification.
3. **Post-generation citation validation:** the LLM outputs structured JSON claims with chunk refs and quotes; our validator checks that every chunk ref was actually retrieved, fuzzy-matches the quote (≥ 0.85) against the chunk text, and overwrites page/section from the database — never trusting the LLM's metadata. Unverified claims are stripped; if none survive, the system refuses.
4. **Prompt-injection defense:** paper text is treated as untrusted data inside escaped XML delimiters with zero tool access."

### Slide 6 — Testing, Security & RAG Evaluation (2 min)
"We evaluated retrieval and generation **separately** on a fixed benchmark of open-access papers and 300+ labelled questions (including unanswerable and prompt-injection cases):
- **Retrieval:** Precision@5 (target ≥ 0.70), Recall@10 (≥ 0.85), MRR (≥ 0.75).
- **Generation:** Groundedness (≥ 0.90), Citation Accuracy (≥ 0.95), Hallucination Rate (≤ 3%), Correct Refusal Rate (≥ 90%).
- **Engineering & Security:** Unit, Testcontainers integration, Playwright E2E, k6 performance, and an automated IDOR authorization matrix verifying zero cross-workspace leakage."

### Slide 7 — Live Demo Flow (4–5 min)
1. Upload an open-access PDF → show live stage-by-stage ingestion (`EXTRACTING → CHUNKING → EMBEDDING → READY`).
2. Re-upload the same PDF → show instant SHA-256 duplicate detection (`409`).
3. Ask a factual question (*"What dataset and evaluation metrics did this paper use?"*) → show verified citation chips → click a chip to jump the PDF viewer to the exact page.
4. Ask an unanswerable question (*"What was the GPU training cost in USD?"* or *"Who won the 2018 World Cup?"*) → show explicit `"Insufficient evidence"` refusal.
5. Open Structured Summary → show cited problem, method, results, and limitations.

### Slide 8 — Limitations & Future Work (1 min)
"ScholarLens depends on PDF text quality and embedding/retrieval settings; heavily scanned or complex multi-column archival PDFs rely on OCR, which we capped at 30 pages in MVP. Post-MVP work includes hybrid BM25 + vector search, cross-encoder reranking, multi-paper comparison matrices, and university SSO."

---

## 2. Anticipated Viva Q&A (Examiner Questions & Crisp Answers)

| # | Examiner Question | Strong Answer |
|---|---|---|
| 1 | **How is this not just a ChatGPT wrapper?** | Four reasons: (1) an asynchronous 12-stage academic PDF ingestion pipeline (GROBID + section-aware chunking + pgvector), (2) workspace-scoped semantic retrieval with MMR and similarity gating, (3) deterministic post-generation citation validation that verifies quotes against retrieved chunks and enforces refusal, and (4) a quantitative RAG evaluation harness separating retrieval from generation. |
| 2 | **Why PostgreSQL + pgvector instead of Pinecone or Qdrant?** | For MVP and up to ~5–10M chunks, keeping relational data, workspace permissions, audit logs, and vectors in one ACID database eliminates cross-system sync bugs and guarantees workspace-scoped filtering inside SQL. We also placed retrieval behind a `VectorIndex` abstraction so migrating later is isolated. |
| 3 | **Why a modular monolith instead of microservices?** | Microservices add network latency, distributed transactions, and operational overhead without benefit for a small team. A modular monolith with ESLint-enforced module boundaries and a separate BullMQ worker process gives clean separation and independent ingestion scaling, with an easy extraction path later. |
| 4 | **What if the LLM hallucinates a citation that looks real?** | Our citation validator never trusts model output. It verifies: (1) the chunk ID was in the retrieved set for that request, (2) the verbatim quote fuzzy-matches the chunk text (≥ 0.85), and (3) page/section come strictly from the DB chunk row. Failed citations are stripped; if no verified claim remains, the user gets `"Insufficient evidence"`. |
| 5 | **How do you prevent prompt injection hidden inside an uploaded PDF?** | Defence-in-depth: PDF text is treated as untrusted data inside escaped XML delimiters, system instructions have explicit priority, the LLM has no tool/function-calling permissions, output is constrained to strict JSON, and our citation validator rejects fabricated claims. We also test against a 50-case injection corpus in CI. |
| 6 | **How do you guarantee User A cannot see User B's papers or vectors?** | Every query—including raw pgvector SQL—requires a server-verified `workspaceId` derived from membership. Foreign IDs return `404` (not `403`) to prevent enumeration. Postgres Row-Level Security adds DB-level defence-in-depth, and our CI runs an automated IDOR matrix across every endpoint. |
| 7 | **Why did you use GROBID instead of just `pdf-parse`?** | `pdf-parse` flattens two-column academic PDFs into noisy text and loses section boundaries and references. GROBID is purpose-built for scholarly PDFs and outputs structured TEI XML (title, authors, sections, bibliography). We still keep `pdfjs` and Tesseract OCR as automatic fallbacks. |
| 8 | **What happens if the worker crashes halfway through embedding a 200-page paper?** | Each stage checkpoints progress in `IngestionJob` and saves intermediate artifacts in object storage. All stages are idempotent (e.g., indexing replaces chunks atomically in a transaction), so retries resume from the last successful stage without duplicate chunks. |
| 9 | **How did you evaluate RAG quality objectively?** | We separate retrieval (Precision@5, Recall@10, MRR against human-annotated evidence spans) from generation (groundedness, citation accuracy, hallucination rate, refusal accuracy) and run a smoke suite in CI on every PR to block quality regressions. |
