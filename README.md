# ScholarLens

> **Understand research papers with evidence, not guesses.**

ScholarLens is a production-grade, citation-grounded **Retrieval-Augmented Generation (RAG)** platform for academic research papers. Users upload PDFs; ScholarLens parses them into structured sections (with automatic Gemini Vision OCR fallback for scanned PDFs), chunks and embeds them into `pgvector`, and answers questions **only** from retrieved evidence — every claim carries a DB-verified page/section citation and a verbatim quote.

If the evidence is not in the uploaded papers, ScholarLens says so explicitly:

> *"Insufficient evidence in the provided document(s)."*

---

## Why ScholarLens

| Generic chatbot | ScholarLens |
|---|---|
| Answers from model memory | Answers only from your uploaded papers |
| Citations may be invented | Every citation is verified against retrieved chunks (`matchScore ≥ 0.85`) |
| No page / section reference | DB-sourced page, section, and verbatim quoted evidence on every claim |
| Your documents may be used elsewhere | Private by default, workspace-isolated (RLS), never used for training |
| Confident even when wrong | Explicit refusal when evidence is insufficient |

## Implemented Capabilities (Production v1.0)

- **Supabase Auth & Isolated Workspaces:** Email/password Sign-Up, Sign-In, Sign-Out, Forgot Password, HTTP-only session cookies, automatic per-user private workspace provisioning, RBAC (`OWNER / ADMIN / MEMBER / VIEWER`), PostgreSQL Row-Level Security (RLS), and a zero-friction Demo Mode banner for visitors.
- **Direct-to-Storage 50 MB PDF Uploads:** Browser SHA-256 deduplication + Supabase Storage presigned upload URLs (completely bypassing Vercel's 4.5 MB payload limit) with MIME/magic-byte/EICAR validation.
- **Zero-Docker Ingestion Pipeline:** In-process `pdfjs-dist` parser -> automatic **Gemini Multimodal Vision OCR fallback** for scanned image PDFs -> sectioning -> semantic chunking -> 768-dim `gemini-embedding-001` embeddings -> Supabase `pgvector` HNSW indexing, plus 1-click **Retry Ingestion** for failed papers.
- **Paper Library & Collections:** Search/category filtering, custom **Collections / Folders** organization, live ingestion status, hard delete (DB + vectors + storage + audit log), and **1-Click BibTeX & APA citation copy**.
- **Split-Pane Evidence Q&A & Original PDF Viewer:** Toggle between **Verified Chunks** (with quote highlights) and **Original PDF** (`<iframe>` with signed URL that jumps directly to `#page=N` when clicking a citation), persistent Postgres chat history, and **Thumbs Up / Down** answer feedback.
- **Structured Paper Insights:** Automated, citation-verified breakdown of Problem, Methodology, Datasets, Quantitative Results, and Limitations (cached in Postgres).
- **Multi-Paper Comparison Studio (`/compare`):** Side-by-side evidence-grounded comparison matrix across 2-5 papers, custom focus questions, Executive Literature Synthesis, Identified Research Gaps, and **1-Click Markdown Table Export**.
- **Design System (`ui-ux-pro-max`):** Full Light & Dark mode parity, `Ctrl+K` / `Cmd+K` Command Search modal, Space Grotesk + Inter + JetBrains Mono typography, responsive accessible UI.

## Architecture at a Glance (Zero-Docker Serverless)

```
Browser (Next.js 15 App Router UI + Light/Dark Theme + Direct PDF PUT)
  ├── Direct Upload ──► Supabase Private Storage (`scholarlens-papers`, up to 50 MB)
  └── API Requests ───► Vercel Serverless Route Handlers (`maxDuration = 60`)
                          ├── Supabase Auth (JWT + HTTP-only cookies)
                          ├── Ingestion Service (`pdfjs-dist` + Gemini Vision OCR)
                          ├── Retrieval Service (`pgvector` HNSW `<=>` + MMR)
                          ├── Grounded Q&A, Summary & Multi-Paper Comparison Services
                          └── Citation Validator (`matchScore ≥ 0.85`, XML defense)
                                    │
                  ┌─────────────────┴─────────────────┐
                  ▼                                   ▼
   Supabase PostgreSQL 17 + pgvector        Google Gemini API
   (Prisma ORM, HNSW vector(768), RLS)      (`gemini-3-flash-preview` +
                                             `gemini-3.5-flash-lite` fallback +
                                             `gemini-embedding-001` 768-dim)
```

## Tech Stack

| Layer | Production Choice |
|---|---|
| Frontend | Next.js 15 App Router, React 19, TypeScript (strict), Tailwind CSS v4, Lucide Icons |
| Backend | Next.js Route Handlers (`maxDuration = 60`) + modular service layer |
| Database & Vectors | **Supabase PostgreSQL 17** + **pgvector** (`vector(768)` HNSW index) + **Prisma ORM** + **RLS** |
| Object Storage | **Supabase Private Storage** (`scholarlens-papers`) via short-lived signed URLs |
| PDF & OCR Parsing | `pdfjs-dist` in-process serverless parser + **Gemini Multimodal Vision OCR** fallback |
| AI LLM & Embeddings | **Google Gemini API** (`gemini-3-flash-preview`, auto-fallback `gemini-3.5-flash-lite`, `gemini-embedding-001`) behind provider abstractions |
| Authentication | **Supabase Auth** (Email/Password + Reset Password + HTTP-only cookies) |
| Validation & Security | Zod `.strict()` at every boundary, parameterized SQL (`SEC-04`), XML prompt-injection delimiters, rate limiting |
| Testing & Eval | Vitest (20 unit & security tests), custom RAG evaluation harness (100% groundedness, 0% hallucination) |
| Hosting | **Vercel** (Free Hobby or Pro) + **Supabase** + **Google AI Studio** |

## Quick Start (Local Development)

**Prerequisites:** Node.js 20+, pnpm 9+ (No Docker required!).

```bash
git clone <your-repo-url>
cd ScholarLens
pnpm install
cp .env.example .env.local   # Add your Supabase + Gemini API keys (or leave blank for offline demo mode)
pnpm exec prisma db push     # Sync schema to Supabase PostgreSQL
pnpm dev                     # Web app live on http://localhost:3000
```

> **Dual-Mode Resilience:** If Supabase or Gemini keys are omitted, ScholarLens automatically runs in deterministic offline mode so unit tests, RAG evals, and UI development work with zero external dependencies.

## Verification & Common Scripts

| Command | Purpose | Verified Status |
|---|---|---|
| `pnpm dev` | Start Next.js Turbopack dev server | Active |
| `pnpm typecheck` | Strict TypeScript check (`tsc --noEmit`) | PASS (0 Errors) |
| `pnpm lint` | ESLint (`no-explicit-any` + `SEC-04` SQL safety) | PASS (0 Errors, 0 Warnings) |
| `pnpm test` | Unit + Security test suites (Vitest) | PASS (20/20 Passed) |
| `pnpm eval:rag` | RAG Grounding & Citation Evaluation Harness | PASS (6/6, 100% Grounded, 0% Hallucination) |
| `pnpm build` | Next.js 15 optimized production build | PASS (20/20 Routes Built) |

## Documentation Index

| Document | Contents |
|---|---|
| [Product Brief](docs/product-brief.md) | Problem, users, value proposition, scope, success metrics |
| [Architecture](docs/architecture.md) | Modular monolith, modules, data flow, design decisions |
| [Database Schema](docs/database-schema.md) | ERD, tables, pgvector `vector(768)`, HNSW index, RLS isolation |
| [API Design](docs/api-design.md) | Complete REST API contracts for all 17 endpoints |
| [Workflows](docs/workflows.md) | Direct upload, ingestion + OCR, RAG Q&A, summary, comparison, deletion |
| [AI Policy](docs/ai-policy.md) | Grounding rules, prompts, citation validation, refusals |
| [Security Threat Model](docs/security-threat-model.md) | STRIDE, controls, prompt injection, privacy |
| [Testing Strategy](docs/testing-strategy.md) | Unit, security, and RAG evaluation gates |
| [Engineering Rules & Boundaries](docs/engineering-rules.md) | Strict, enforceable rules for code, AI, data, and process |
| [Deployment](docs/deployment.md) | Zero-Docker Vercel + Supabase + Gemini production deployment guide |
| [Observability](docs/observability.md) | Logs, metrics, latency, audit logs |
| [Roadmap](docs/roadmap.md) | Completed v1.0 milestones and future v2 scale roadmap |
| [Repository Structure](docs/repository-structure.md) | Folder layout and module boundaries |
| [FYP Defense Script](docs/fyp-defense-script.md) | Presentation script + viva Q&A |
| [CV Bullets](docs/cv-bullets.md) | Resume-ready achievements |

## Non-Negotiable Principles

1. **No answer without evidence.**
2. **Citations must be real** — verified against retrieved chunk text, not just present.
3. **AI is assistive** — it never replaces supervisor or reviewer judgment.
4. **User data isolation** — every query is scoped by workspace membership and PostgreSQL RLS.
5. **Copyright-safe by default** — PDFs are private in Supabase Storage; sharing is explicit opt-in.
