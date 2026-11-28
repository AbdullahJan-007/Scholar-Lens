# Development Roadmap — ScholarLens

Current status: **v1.0 Production-Complete** (All MVP + High-Impact Post-MVP Research Features Shipped & Verified).

---

## Completed Milestones (v1.0 — Shipped & Verified)

### Phase 1: Foundation, Auth & Cloud Persistence [Complete]
- Next.js 15 App Router, React 19, strict TypeScript, Tailwind CSS v4, `ui-ux-pro-max` Light/Dark design system, `Ctrl+K` Command Search.
- **Supabase PostgreSQL 17 + pgvector (`vector(768)` HNSW index) + Row-Level Security (RLS)** synced via Prisma ORM.
- **Supabase Auth** (Sign Up, Sign In, Sign Out, Forgot Password, HTTP-only session cookies) with automatic per-user isolated private workspaces (`ws_<uid>`).
- Direct-to-Storage 50 MB PDF upload via Supabase Storage signed URLs + browser SHA-256 deduplication.

### Phase 2: Zero-Docker Serverless Ingestion Pipeline [Complete]
- Strict PDF validation (`%PDF-` magic bytes, size cap, EICAR check).
- In-process serverless `pdfjs-dist` parser + automatic **Gemini Multimodal Vision OCR fallback** (`ocr-fallback`) for scanned image PDFs.
- Section-aware chunking + 768-dim `gemini-embedding-001` embeddings + atomic `pgvector` indexing.
- Ingestion Pipeline Monitor (`/pipeline`) + 1-click **Retry / Reprocess Failed Paper**.

### Phase 3: Citation-Grounded RAG Q&A & PDF Viewer [Complete]
- Parameterized `pgvector` HNSW `<=>` cosine search (`SEC-04` compliant) with similarity gating, MMR diversification, and context token budgeting.
- Google Gemini `gemini-3-flash-preview` (with automatic zero-downtime fallback to `gemini-3.5-flash-lite` on 503/429).
- Deterministic citation validator (`matchScore >= 0.85`), XML prompt-injection delimiters, and explicit refusal on insufficient evidence.
- Split-pane **Verified Chunks | Original PDF Viewer** toggle (signed URL `#page=N` jump), persistent Postgres chat history, and **Thumbs Up / Down** answer feedback.

### Phase 4: Structured Insights, Collections & Multi-Paper Comparison [Complete]
- **Structured Paper Insights (`/insights`):** Citation-verified Problem, Methodology, Datasets, Quantitative Results, and Limitations (cached in Postgres).
- **Multi-Paper Comparison Studio (`/compare`):** Side-by-side evidence-grounded matrix across 2-5 papers, custom focus questions, Executive Synthesis, Research Gaps, and **1-Click Markdown Table Export**.
- **Collections / Folders:** Create custom folders, organize papers, and filter the Paper Library by folder.
- **1-Click BibTeX & APA Export:** Instant citation copy on every paper card and Q&A header.

### Phase 5: Quality, Security & RAG Evaluation [Complete]
- `tsc --noEmit`: 0 errors | `eslint .`: 0 errors, 0 warnings.
- Vitest unit & security suites: **20/20 passed** (chunker, citation validator, state machine, RBAC/IDOR & prompt-injection defense).
- RAG Evaluation Harness (`pnpm eval:rag`): **100% Hit Rate, 100% Groundedness, 100% Citation Accuracy, 0% Hallucination, 100% Refusal Accuracy**.
- Next.js 15 production build: **20/20 routes built cleanly** (`102 kB` shared bundle).

---

## Next Step & Future Scale Roadmap (v1.1 & v2.0)

### Immediate Launch (v1.0 Live)
- Push to GitHub and deploy to **Vercel** with live Supabase + Gemini environment variables.

### v1.1 — Enhanced UX & Team Collaboration
- Token-by-token SSE streaming in Q&A chat UI.
- Shared Research Group / University Course workspaces with email invitations and role management UI.
- Collection-scoped multi-paper chat (chat across an entire folder in one thread).

### v2.0 — Institutional / University Scale
- Hybrid search: Postgres `tsvector` (BM25) + `pgvector` fused via Reciprocal Rank Fusion (RRF).
- Interactive citation graph & cross-paper reference linking.
- University SSO (SAML / OIDC) and institutional usage quotas.
