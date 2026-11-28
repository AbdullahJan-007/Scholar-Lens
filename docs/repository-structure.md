# GitHub Repository Structure — ScholarLens

Modular monolith layout designed for strict boundary enforcement (`eslint-plugin-boundaries`), clean testing at every level, and shared code between the `web` and `worker` processes.

```text
scholarlens/
├── .github/
│   ├── CODEOWNERS                       # 2-reviewer rule on identity, retrieval, validation, prisma
│   ├── pull_request_template.md         # DoD + RAG eval + security checklist
│   └── workflows/
│       ├── ci.yml                       # Static, unit, integration, security, RAG smoke, E2E, build
│       ├── nightly.yml                  # Full RAG eval, full E2E matrix, k6, ZAP baseline
│       └── deploy.yml                   # Staging auto-deploy, production tag deploy + smoke rollback
│
├── docker/
│   ├── Dockerfile                       # Multi-stage (deps → builder → runner) for web & worker
│   ├── docker-compose.dev.yml           # postgres(pgvector), redis, minio, grobid, clamav
│   ├── docker-compose.prod.yml          # caddy, web, worker, postgres, redis, grobid, clamav
│   └── Caddyfile                        # TLS, HSTS, security headers
│
├── docs/
│   ├── product-brief.md
│   ├── architecture.md
│   ├── database-schema.md
│   ├── api-design.md
│   ├── workflows.md
│   ├── ai-policy.md
│   ├── security-threat-model.md
│   ├── testing-strategy.md
│   ├── engineering-rules.md
│   ├── deployment.md
│   ├── observability.md
│   ├── roadmap.md
│   ├── repository-structure.md
│   ├── fyp-defense-script.md
│   ├── cv-bullets.md
│   └── adr/                             # Architecture Decision Records (ADR-001..N)
│
├── prisma/
│   ├── schema.prisma                    # Relational schema + Unsupported("vector(1536)")
│   ├── seed.ts                          # Local demo workspace & open-access sample paper
│   └── migrations/
│       ├── 0001_init/migration.sql
│       ├── 0002_pgvector/migration.sql  # CREATE EXTENSION vector + HNSW index
│       └── 0003_rls/migration.sql       # Phase 5 Row-Level Security policies
│
├── src/
│   ├── app/                             # Next.js App Router (thin UI & route handlers only)
│   │   ├── (auth)/                      # Sign-in / sign-up (Clerk)
│   │   ├── (dashboard)/
│   │   │   ├── layout.tsx
│   │   │   ├── library/                 # Paper library + upload dropzone + status dashboard
│   │   │   ├── papers/[id]/             # Split-pane PDF viewer + grounded Q&A + summary
│   │   │   └── settings/                # Workspace & members
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── health/ready/route.ts
│   │       ├── webhooks/clerk/route.ts
│   │       ├── workspaces/...
│   │       ├── papers/...
│   │       ├── collections/...
│   │       ├── chats/...
│   │       └── compare/route.ts
│   │
│   ├── components/                      # Reusable UI components (shadcn/ui + domain widgets)
│   │   ├── ui/                          # shadcn/ui primitives
│   │   ├── upload/                      # UploadDropzone, DuplicateDialog
│   │   ├── papers/                      # PaperCard, PaperStatusBadge, PdfViewer
│   │   └── chat/                        # AnswerCard, CitationChip, ChatInput, RefusalNotice
│   │
│   ├── modules/                         # Domain modules (enforced public index.ts boundary)
│   │   ├── identity/
│   │   │   ├── index.ts                 # Public exports only
│   │   │   ├── policy.ts                # Central RBAC & ownership matrix
│   │   │   ├── service.ts
│   │   │   ├── repository.ts
│   │   │   └── contracts.ts             # Zod schemas
│   │   ├── papers/
│   │   │   ├── index.ts
│   │   │   ├── service.ts
│   │   │   ├── repository.ts
│   │   │   ├── stateMachine.ts
│   │   │   └── contracts.ts
│   │   ├── ingestion/
│   │   │   ├── index.ts
│   │   │   ├── queue.ts                 # BullMQ producer & consumer definitions
│   │   │   ├── pipeline.ts              # Stage orchestrator + checkpointing
│   │   │   ├── stages/                  # validate, scan, extract, ocr, normalize, section, chunk, embed, index
│   │   │   └── parsers/                 # grobid.ts, pdfjs.ts, tesseract.ts
│   │   ├── retrieval/
│   │   │   ├── index.ts
│   │   │   ├── service.ts               # Query rewrite, pgvector search, threshold, MMR, rerank
│   │   │   └── repository.ts            # Parameterized $queryRaw pgvector queries
│   │   ├── chat/
│   │   │   ├── index.ts
│   │   │   ├── service.ts
│   │   │   ├── repository.ts
│   │   │   ├── prompts/                 # Versioned prompts (qa.v1.ts, rewrite.v1.ts)
│   │   │   ├── validation/              # citationValidator.ts, normalizer.ts, confidence.ts
│   │   │   └── contracts.ts
│   │   ├── summary/
│   │   │   ├── index.ts
│   │   │   ├── service.ts
│   │   │   └── prompts/
│   │   ├── comparison/                  # Post-MVP
│   │   └── audit/
│   │       ├── index.ts
│   │       └── service.ts
│   │
│   ├── shared/                          # Cross-cutting infrastructure & adapters
│   │   ├── env.ts                       # Zod-validated environment config
│   │   ├── db.ts                        # Prisma singleton
│   │   ├── redis.ts                     # Redis client
│   │   ├── logger.ts                    # Pino with mandatory redaction
│   │   ├── telemetry.ts                 # OpenTelemetry setup
│   │   ├── errors.ts                    # Typed AppError hierarchy + HTTP mapper
│   │   ├── rateLimit.ts                 # Redis sliding window
│   │   └── adapters/
│   │       ├── llm.ts                   # LlmProvider interface + OpenAI-compatible impl + Fake
│   │       ├── embedding.ts             # EmbeddingProvider interface + impl + Fake
│   │       └── storage.ts               # ObjectStorage interface + S3/MinIO impl + Fake
│   │
│   └── worker/
│       └── main.ts                      # BullMQ worker entrypoint + graceful SIGTERM shutdown
│
├── eval/                                # RAG Evaluation Harness
│   ├── datasets/                        # Versioned open-access papers + 300+ labelled questions
│   ├── runner.ts                        # Retrieval + generation + judge evaluator
│   ├── compare.ts                       # Regression diff against main
│   └── reports/                         # Generated JSON/MD eval reports (gitignored except baselines)
│
├── tests/
│   ├── unit/                            # Mirrors src/modules/**
│   ├── component/                       # React Testing Library + MSW
│   ├── integration/                     # Testcontainers (pgvector, Redis, MinIO)
│   ├── contract/                        # Zod/OpenAPI endpoint contract checks
│   ├── security/                        # IDOR matrix, prompt-injection corpus, upload security
│   ├── e2e/                             # Playwright journeys + axe-core
│   ├── perf/                            # k6 scenarios + pgbench vector benchmark
│   └── fixtures/                        # Open-access PDFs & malicious/edge-case test files
│
├── .env.example
├── .gitleaks.toml
├── eslint.config.mjs                    # Includes eslint-plugin-boundaries & SQL safety rules
├── next.config.ts                       # output: "standalone", CSP/HSTS headers
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json                        # strict, noUncheckedIndexedAccess
└── vitest.config.ts
```
