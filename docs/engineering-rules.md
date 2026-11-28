# Engineering Rules & Strict Boundaries — ScholarLens

These rules are **mandatory and non-negotiable**. They exist so ScholarLens stays user-friendly, reliable, secure, scalable, and optimized end-to-end as the codebase grows. Every rule has an explicit enforcement mechanism (CI, ESLint, TypeScript, database, or code review).

---

## 1. Non-Negotiable Product & AI Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **AI-01** | **No uncited factual answers.** Every factual claim in Q&A, summaries, and comparisons must map to ≥ 1 verified retrieved chunk. | Citation validator + unit tests + RAG eval gate |
| **AI-02** | **No unverified citations.** Every citation quote must fuzzy-match (≥ 0.85) its retrieved chunk text; page and section must come from the DB record, never the LLM. | `citationValidator.ts` + mutation tests |
| **AI-03** | **Explicit refusal over guessing.** When no chunk meets `similarityThreshold` or all citations fail validation, return `"Insufficient evidence in the provided document(s)."` | Refusal gate + E2E-04 + RAG eval |
| **AI-04** | **Document text is untrusted input.** Retrieved chunks must be wrapped in XML delimiters with closing tags escaped, never interpolated into system instructions. | `promptBuilder.ts` + injection test suite |
| **AI-05** | **No external knowledge by default.** System prompt forbids answering from model memory or web. | Prompt version lock + RAG eval |
| **AI-06** | **No model training on user data.** LLM/embedding providers must be configured with zero-retention / no-training policies. | Provider config audit + env check |
| **AI-07** | **Versioned prompts & chunkers.** Changes to prompts, chunking logic, retrieval thresholds, or embedding models require bumping version constants and passing the RAG eval gate with ≤ 2-point regression. | CI RAG eval gate + CODEOWNERS |

---

## 2. Security & Data Isolation Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **SEC-01** | **Workspace isolation everywhere.** Every repository read/write (including raw vector SQL) MUST accept a server-verified `workspaceId` derived from membership, never from client input. | Repository signature convention + IDOR test matrix + Postgres RLS (Phase 5) |
| **SEC-02** | **Foreign resources return 404, not 403.** Never reveal whether an ID exists in another workspace. | Central error handler + IDOR tests |
| **SEC-03** | **Private chats.** A user may only read/write/delete their own chats, even inside shared workspaces. | `identity/policy.ts` + IDOR matrix |
| **SEC-04** | **No `$queryRawUnsafe`.** All raw SQL (e.g., pgvector queries) must use Prisma tagged templates (`$queryRaw`) with parameterized inputs. | ESLint `no-restricted-syntax` |
| **SEC-05** | **Strict upload validation.** Validate magic bytes (`%PDF-`), size (≤ 50 MB), page count (≤ 300), encryption status, and ClamAV scan before parsing. Never use original filenames in storage paths. | `ingestion/validate.ts` + security tests |
| **SEC-06** | **Zero secrets in code or logs.** Never commit `.env` files, API keys, or tokens. Never log PDF content, prompts, answers, or raw emails. | `gitleaks` pre-commit/CI + Pino redaction |
| **SEC-07** | **Sanitized UI rendering.** AI answers and paper metadata must be rendered through sanitized Markdown (`rehype-sanitize`), never `dangerouslySetInnerHTML`. | ESLint rule + XSS tests |
| **SEC-08** | **Hard delete means gone.** Deleting a paper must delete DB rows (cascade), vectors, S3 objects, and cancel queued jobs, and write an append-only `AuditLog` entry. | Integration test `deletion.test.ts` |

---

## 3. Architecture & Module Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **ARCH-01** | **Modular monolith, not microservices.** Keep web and worker in one repo; do not split into separate services without a written ADR proving an independent scaling bottleneck. | PR review + ADR policy |
| **ARCH-02** | **Strict module encapsulation.** Modules under `src/modules/<name>` may only import another module via its public barrel `src/modules/<name>/index.ts`. Direct cross-module internal or repository imports are forbidden. | `eslint-plugin-boundaries` |
| **ARCH-03** | **Thin route handlers.** Route handlers (`src/app/api/**`) only parse/validate input with Zod, resolve auth context, call a module service, and format HTTP responses. Zero business logic or direct Prisma calls in routes. | ESLint + code review |
| **ARCH-04** | **Framework-agnostic services.** Domain services must not import `next/server`, `next/headers`, or React. They must be unit-testable with in-memory fakes. | `eslint-plugin-boundaries` |
| **ARCH-05** | **Provider abstraction.** OpenAI / Anthropic / S3 / GROBID SDKs are only imported inside `src/shared/adapters/**` or `src/modules/ingestion/parsers/**`. Never call provider SDKs from services or UI. | `eslint-plugin-boundaries` |
| **ARCH-06** | **Async heavy work.** PDF parsing, OCR, chunking, embedding, and indexing must never run inside HTTP request handlers — always enqueue via BullMQ. | Code review + route timeout (30 s) |
| **ARCH-07** | **No circular dependencies.** Module dependency graph must remain a DAG. | `madge --circular` in CI |

---

## 4. Code Quality & TypeScript Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **CODE-01** | **TypeScript strict mode.** `strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`. Zero `@ts-ignore` (use `@ts-expect-error` with an explanatory comment only in tests). | `tsconfig.json` + ESLint |
| **CODE-02** | **No `any` in production code.** Use `unknown` + Zod parsing at external boundaries. | `@typescript-eslint/no-explicit-any: error` |
| **CODE-03** | **Zod at every boundary.** Validate HTTP bodies/params/queries, env vars (`src/shared/env.ts`), webhook payloads, and LLM JSON outputs with Zod `.strict()`. | Contract tests + runtime validation |
| **CODE-04** | **Explicit error types.** Throw typed domain errors (`AppError` subclasses), never raw strings or untyped objects. Never swallow errors in empty `catch {}` blocks. | ESLint + code review |
| **CODE-05** | **File & function discipline.** Target functions ≤ 50 lines and files ≤ 300 lines; split cohesive helpers when logic grows. | Review guideline |
| **CODE-06** | **Deterministic tests.** No `setTimeout` sleeps, no real network calls in unit tests, fixed seeds for fake data. | Vitest config + review |

---

## 5. Performance, Reliability & Cost Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **PERF-01** | **Bounded everything.** Every list endpoint uses cursor pagination (max 100); every retrieval query caps `topK` and `maxContextTokens`; every LLM call caps `maxTokens` and `timeoutMs`. | Zod schemas + adapter defaults |
| **PERF-02** | **Idempotent background jobs.** Every ingestion stage must be safely re-runnable without creating duplicate chunks, sections, or references. | Integration tests (`worker-resume.test.ts`) |
| **PERF-03** | **No N+1 queries.** Use Prisma `include`/`select` or batched queries; never query inside a loop. | Review + query logging in dev |
| **PERF-04** | **Client bundle budget.** Route client JS must stay ≤ 200 KB gzipped; prefer React Server Components by default, adding `"use client"` only for interactive leaves. | Bundle analyzer in CI |
| **PERF-05** | **Graceful degradation.** If GROBID fails → fallback to pdfjs; if LLM/embedding provider trips circuit breaker → return 503 with clear message, never hang or crash. | Resilience tests |
| **PERF-06** | **Cost guardrails.** Cache structured summaries per `(paperId, promptVersion)`; enforce per-user and per-workspace rate limits and daily quotas; track token usage on every `ChatMessage`. | Rate limiter + observability alerts |

---

## 6. UX & Accessibility Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **UX-01** | **Every async state handled.** Every data-fetching view must explicitly implement Loading (skeleton), Empty, Error (with retry), and Success states. | Component tests + review |
| **UX-02** | **Live feedback on slow operations.** Uploads show progress; ingestion shows stage-by-stage progress; Q&A streams tokens or shows clear status. | E2E tests |
| **UX-03** | **Clickable verifiable citations.** Every citation chip opens the PDF viewer at the exact page and highlights the quote. | E2E-03 |
| **UX-04** | **WCAG 2.2 AA compliance.** Keyboard navigation, focus management, ARIA labels, ≥ 4.5:1 contrast, no serious `axe-core` violations. | Playwright `axe` check in CI |
| **UX-05** | **Clear, honest copy.** Never hide refusals or errors behind vague spinners; display actionable failure reasons (e.g., encrypted PDF, size limit). | UX review |

---

## 7. Database & Migration Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **DB-01** | **Migrations only.** Never run `prisma db push` in staging or production. Every schema change is a committed SQL migration. | CI check + deploy script |
| **DB-02** | **Expand → Migrate → Contract.** Destructive column/table removals require two releases so rollbacks remain safe. | Review checklist |
| **DB-03** | **Cascading deletes on paper children.** All tables referencing `Paper` must specify `onDelete: Cascade`. | Schema review + integration test |
| **DB-04** | **Append-only audit logs.** The app DB user has `INSERT` and `SELECT` on `audit_logs` only — never `UPDATE` or `DELETE`. | Postgres role grants |

---

## 8. Git, PR & Release Process Boundaries

| ID | Rule | Enforcement |
|---|---|---|
| **GIT-01** | **Protected `main`.** No direct pushes to `main`. All changes go through PRs with passing CI gates. | GitHub branch protection |
| **GIT-02** | **Conventional commits.** `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `perf:`, `sec:`. | Commitlint |
| **GIT-03** | **Small, focused PRs.** Target ≤ 400 lines changed (excluding lockfiles/migrations/fixtures). | PR template |
| **GIT-04** | **CODEOWNERS for high-risk paths.** Changes to `src/modules/identity/`, `src/modules/retrieval/`, `src/modules/chat/validation/`, `prisma/`, or `docs/ai-policy.md` require 2 approvals. | `.github/CODEOWNERS` |
| **GIT-05** | **Every bug fix needs a regression test.** No S1/S2 fix merges without a failing-before/passing-after test. | PR checklist |
| **GIT-06** | **ADR for major changes.** Any change to architecture, database engine, auth provider, vector index, or AI provider requires an ADR in `docs/adr/`. | PR review |

---

## 9. Definition of Done (DoD)

A task is **Done** only when ALL of the following are true:

1. Implementation follows module, security, and AI boundaries above.
2. Unit, component, integration, and (where applicable) E2E/security tests are written and passing.
3. Coverage thresholds and static analysis (`typecheck`, `lint`, `format`, `madge`, `gitleaks`) pass.
4. RAG smoke eval passes with no regression (if ingestion, retrieval, or chat touched).
5. Accessibility check (`axe-core`) passes (if UI touched).
6. Docs (`api-design.md`, `database-schema.md`, etc.) updated if contracts changed.
7. PR reviewed and approved by required owners.
