# Product Brief — ScholarLens

| Field | Value |
|---|---|
| Product | ScholarLens — AI-Powered Research Paper RAG Platform |
| Tagline | Understand research papers with evidence, not guesses. |
| Status | MVP in development |
| Owner | Abdullah Jan (Product/Engineering Lead) |
| Last updated | 2026-11-27 |

---

## 1. Problem Statement

Students and researchers spend hours reading long academic PDFs to:

- locate a specific method, dataset, metric, or result;
- understand dense methodology sections;
- extract limitations and future work;
- compare multiple papers for a literature review.

Generic chatbots answer confidently but **do not verify** source page, section, or exact evidence. They frequently hallucinate results and citations — unacceptable in academic work where every claim must be traceable.

## 2. Solution

ScholarLens lets a user upload research papers and then:

1. Parses each paper into metadata, sections, and references.
2. Splits text into section-aware chunks and stores embeddings in pgvector.
3. Answers questions using **only retrieved chunks**, with page/section citations and verbatim quotes.
4. **Validates every citation** against the retrieved evidence before returning it.
5. Refuses explicitly when evidence is insufficient.

## 3. Target Users & Personas

| Persona | Context | Primary job-to-be-done | Key pain |
|---|---|---|---|
| **Ayesha — BS student** | Course assignments | "Explain this method in simple words, with where it's written." | Jargon, length |
| **Hamza — FYP student** | Building a literature review | "What datasets/metrics did these 10 papers use?" | Manual comparison takes days |
| **Sara — MS researcher** | Thesis | "What are the limitations and open gaps?" | Needs exact evidence to cite |
| **Dr. Khan — Faculty** | Supervising groups | "Share a curated collection with my group." | Students cite things papers never said |
| **Research group** | Shared reading list | "One workspace, shared papers, role-based access." | Scattered PDFs, no shared context |

## 4. Value Proposition

> **Ask any question about your uploaded papers and receive an answer with exact page/section citations and source evidence.**

Differentiators:

- **Verified grounding** — citation quote must fuzzy-match a retrieved chunk (≥ 0.85 similarity) or it is stripped.
- **Explicit refusal** — "Insufficient evidence" is a first-class product outcome, not a failure.
- **Academic structure aware** — GROBID-based section detection (Abstract, Method, Experiments, …).
- **Private by default** — workspace isolation, no model training on user documents.

## 5. Scope

### 5.1 MVP (In Scope)

| # | Feature | Acceptance criteria (summary) |
|---|---|---|
| F1 | Auth & personal workspace | Sign up/in via Clerk; personal workspace auto-created on first login |
| F2 | PDF upload | ≤ 50 MB, `application/pdf` + magic bytes `%PDF-`, malware scanned, duplicate detected by SHA-256 per workspace |
| F3 | Ingestion pipeline | Status transitions UPLOADED → PROCESSING → READY/FAILED with stage-level progress; resumable |
| F4 | Paper library | List, search by title, filter by status, view metadata, delete (hard), reprocess |
| F5 | Paper-level Q&A | Answer + citations (paper, page, section, quote) + confidence; refusal when evidence < threshold |
| F6 | Citation validation | No unverified citation ever reaches the UI |
| F7 | Structured summary | Problem, method, datasets, results, limitations — each item cited |
| F8 | Chat history | Persisted per user per paper; retrievable and deletable |
| F9 | Processing dashboard | Live status per paper (polling/SSE), failure reason, retry button |

### 5.2 Explicitly Out of Scope (MVP)

Multi-tenant billing · mobile app · collaborative editing · public paper marketplace · advanced agent workflows · full citation graph · OCR-heavy scanned-paper support (basic OCR fallback only) · answering from the open web.

### 5.3 Post-MVP

Collections & multi-paper Q&A · multi-paper comparison table · key findings & methodology breakdown · literature-review outline · research-gap suggestions · hybrid (BM25 + vector) search · cross-encoder reranking · research-group workspaces with invitations · university SSO · flashcards/study notes · export (Markdown/BibTeX).

## 6. Success Metrics

### 6.1 Product KPIs

| Metric | MVP target |
|---|---|
| Ingestion success rate (text-layer PDFs) | ≥ 97% |
| Median time upload → READY (20-page paper) | ≤ 60 s |
| Weekly active users / registered | ≥ 35% |
| Questions per active user per week | ≥ 10 |
| "Helpful" thumbs-up rate on answers | ≥ 75% |

### 6.2 Quality KPIs (RAG)

| Metric | MVP target |
|---|---|
| Retrieval precision@5 | ≥ 0.70 |
| Retrieval recall@10 | ≥ 0.85 |
| Groundedness (claims supported by context) | ≥ 0.90 |
| Citation accuracy (citation supports claim) | ≥ 0.95 |
| Hallucination rate | ≤ 3% |
| Correct refusal rate on unanswerable set | ≥ 90% |
| p95 answer latency (first token) | ≤ 3 s |
| p95 answer latency (complete) | ≤ 10 s |

## 7. Constraints & Assumptions

- Initial deployment on a single VPS (8 vCPU / 16 GB RAM) via Docker Compose.
- LLM and embedding providers are external, OpenAI-compatible, and swappable.
- Embedding dimension fixed per index (default 1536); changing the model requires a re-embedding migration.
- Most papers are born-digital PDFs with a text layer.

## 8. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Hallucinated citations | Loss of trust (fatal) | Post-generation citation validation; strip/refuse |
| Poor PDF quality / two-column layouts | Bad chunks → bad answers | GROBID primary, pdfjs fallback, OCR fallback, quality score |
| LLM cost overrun | Budget | Per-user quotas, token budgets, caching of summaries |
| Prompt injection inside papers | Policy bypass | Treat document text as untrusted data; delimiters; output validation |
| IDOR / data leak across workspaces | Severe | Central authorization guard; workspace-scoped queries; IDOR test suite |
| Copyright concerns | Legal | Private by default, no public sharing in MVP, hard delete |

## 9. Stakeholders

| Role | Responsibility |
|---|---|
| Product owner | Scope, priorities, acceptance |
| Tech lead / architect | Architecture, standards, reviews |
| Engineers | Implementation, tests |
| Supervisor | Academic evaluation, FYP sign-off |
| Pilot users | Feedback, RAG eval questions |
