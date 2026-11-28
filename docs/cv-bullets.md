# CV / Resume Bullet Points — ScholarLens

Tailored, impact-focused bullets you can adapt depending on the role (Full-Stack, Backend/Systems, or AI/ML Engineer).

---

## Core Resume Bullets (General / Full-Stack)

- **Architected and built ScholarLens**, a production-grade, citation-grounded research-paper RAG platform using **Next.js (App Router), TypeScript, PostgreSQL, pgvector, Prisma, Redis, BullMQ, and Docker**.
- **Engineered an asynchronous 12-stage PDF ingestion pipeline** with magic-byte validation, ClamAV malware scanning, SHA-256 duplicate detection, GROBID academic structure parsing, `pdfjs`/OCR fallbacks, section-aware chunking, and resumable stage checkpointing.
- **Implemented citation-verified Retrieval-Augmented Generation (RAG)** with query rewriting, workspace-scoped `pgvector` HNSW search, MMR diversification, deterministic quote-to-chunk validation, and explicit *"insufficient evidence"* refusal controls.
- **Built an automated RAG evaluation harness** measuring retrieval (Precision@5, Recall@10, MRR) and generation quality (groundedness, citation accuracy, hallucination rate, refusal accuracy) as a CI regression gate.
- **Designed multi-workspace RBAC & security controls** featuring workspace-scoped repositories, PostgreSQL Row-Level Security (RLS), encrypted S3/MinIO signed URLs, append-only audit logs, Redis rate limiting, and prompt-injection defenses.
- **Established end-to-end quality engineering** across unit (Vitest), integration (Testcontainers), E2E (Playwright + `axe-core`), security (IDOR matrix, OWASP ZAP, Trivy), and performance (k6, `pgbench`) test suites.

---

## Role-Specific Variations

### Backend / Systems Engineer Focus
- Designed a **modular monolith** with lint-enforced module boundaries and a separate **BullMQ worker process**, achieving idempotent, crash-resumable document ingestion and atomic hard-delete cascades across PostgreSQL, `pgvector`, and S3/MinIO.
- Optimized **PostgreSQL + `pgvector` HNSW** cosine retrieval with workspace-scoped parameterized SQL, over-fetch filtering, and `pgbench` benchmarking to sustain sub-50 ms vector search latency.

### AI / RAG Engineer Focus
- Eliminated hallucinated citations in academic Q&A by pairing structured JSON generation with a **post-generation citation validator** (chunk membership verification, ≥ 0.85 normalized quote matching, and DB-sourced page/section attribution).
- Hardened RAG pipelines against **indirect prompt injection** in untrusted PDFs via escaped XML context delimiters, strict output schemas, zero-tool isolation, and a 50-case adversarial CI test corpus.

---

## One-Line Project Summary (for Portfolio / LinkedIn / GitHub)

> **ScholarLens** — Citation-grounded research-paper RAG platform built with Next.js, TypeScript, PostgreSQL/pgvector, BullMQ, and GROBID; verifies every AI claim against retrieved PDF chunks with page-level citations and explicit refusal on insufficient evidence.
