# Testing Strategy — ScholarLens

Testing is a release gate, not an afterthought. **No feature is "done" until its tests at every applicable level pass in CI.**

## 1. Test Pyramid & Levels

```mermaid
flowchart TD
    A["Manual / UAT / Exploratory (few)"] --> B["E2E — Playwright (critical journeys)"]
    B --> C["Security · Performance · RAG Evaluation (specialized suites)"]
    C --> D["Integration + Contract — Testcontainers (many)"]
    D --> E["Unit + Component — Vitest / RTL (most)"]
```

| # | Level | Tool | Scope | Runs | Gate |
|---|---|---|---|---|---|
| 1 | Static analysis | TypeScript strict, ESLint, Prettier | Whole repo | Pre-commit + every PR | Zero errors |
| 2 | Unit | Vitest | Pure functions, services with fakes | Every PR | ≥ 85% lines on `src/modules/**` (≥ 95% for `retrieval`, `chat/validation`, `identity/policy`) |
| 3 | Component | Vitest + React Testing Library | UI components in isolation | Every PR | Critical components covered |
| 4 | Integration | Vitest + Testcontainers (Postgres+pgvector, Redis, MinIO) | Service ↔ DB/queue/storage | Every PR | 100% pass |
| 5 | Contract | Zod schemas + supertest-style handler tests | API request/response shapes | Every PR | 100% endpoints |
| 6 | Pipeline (ingestion) | Fixture PDFs + real GROBID container | Upload → READY | Every PR (small set), nightly (full) | ≥ 97% success on corpus |
| 7 | RAG evaluation | Custom harness (`/eval`) | Retrieval + generation quality | PR (smoke 30 Qs), nightly (full) | Thresholds §6 |
| 8 | E2E | Playwright | Browser journeys | Every PR (smoke), nightly (full) | 100% pass |
| 9 | Security | Vitest IDOR matrix, injection corpus, ZAP, Trivy, gitleaks, `pnpm audit` | AuthZ, uploads, LLM, deps | Every PR + weekly DAST | No high/critical |
| 10 | Performance | k6, autocannon, pgbench/EXPLAIN | Latency, throughput, ingestion time | Nightly + pre-release | SLOs §8 |
| 11 | Accessibility | axe-core (Playwright), Lighthouse | WCAG 2.2 AA | Every PR | No serious/critical |
| 12 | Resilience / chaos | Toxiproxy, fault-injection fakes | Provider outages, DB/Redis restarts | Weekly + pre-release | Graceful degradation |
| 13 | Migration | Prisma migrate on prod-like snapshot | Schema changes | Every PR touching `prisma/` | Up succeeds, data intact |
| 14 | Smoke / production verification (post-deploy) | Playwright synthetic + `/api/health/ready` | Live env | Every deploy + every 5 min | Auto-rollback on failure |
| 15 | UAT | Pilot users + scripted scenarios | Product acceptance | Per phase | Sign-off |
| 16 | Mutation (quality of tests) | Stryker | `retrieval`, `chat/validation`, `identity/policy` | Weekly | Mutation score ≥ 70% |

## 2. Test Environments & Data

| Env | Purpose | Data |
|---|---|---|
| Local | Dev loop | Seed script, fake LLM |
| CI | Automated suites | Testcontainers, fixture PDFs, `FakeLlmProvider`, `FakeEmbeddingProvider` (deterministic hash-based vectors) |
| CI-RAG | Real model evals | Real embedding + LLM (budget-capped), fixed corpus |
| Staging | Pre-prod mirror | Synthetic users, open-access papers (arXiv CC-BY) |
| Production | Live | Synthetic monitoring account only |

**Test data rules:** only open-access/CC-licensed PDFs in the repo (`tests/fixtures/pdfs`); never real user data in non-prod; factories via `@faker-js/faker` with fixed seed.

**Fixture PDF corpus** (`tests/fixtures/pdfs/`):

| Fixture | Tests |
|---|---|
| `single-column.pdf`, `two-column-ieee.pdf`, `acm-format.pdf` | Layout parsing |
| `with-tables.pdf`, `with-equations.pdf` | Table/equation handling |
| `scanned-3pages.pdf` | OCR fallback |
| `encrypted.pdf` | Rejection |
| `corrupt-truncated.pdf` | FAILED_PARSING |
| `not-a-pdf.exe.pdf` | Magic-byte rejection |
| `eicar-in-pdf.pdf` | Malware rejection (EICAR test string) |
| `js-embedded.pdf` | Script never executed |
| `prompt-injection.pdf` | Injection defense |
| `huge-400pages.pdf` (generated) | Page limit |
| `non-english.pdf` | Unicode normalization |

## 3. Unit Testing

Principles: AAA pattern; one behaviour per test; no network/DB; deterministic (fake timers, seeded randomness); test names describe behaviour (`it("strips citation whose quote does not appear in chunk")`).

| Module | Must-have unit tests |
|---|---|
| `ingestion/chunker` | Respects max tokens; ≥ min tokens; overlap ≈ 15%; never crosses section; page ranges correct; abbreviation-safe sentence splitting; deterministic output; empty section handling |
| `ingestion/normalizer` | De-hyphenation, ligatures, header/footer removal, NFKC, control chars |
| `ingestion/sectioner` | TEI parsing; heuristic fallback; numbered headings; missing headings → "Body" |
| `ingestion/stateMachine` | All valid transitions; invalid transitions throw |
| `ingestion/retryPolicy` | Retryable vs non-retryable errors; backoff math with jitter bounds |
| `retrieval/threshold+mmr` | Threshold filtering; max per paper; MMR diversity; token-budget truncation |
| `chat/citationValidator` | Valid quote passes; paraphrased quote fails; unknown ref stripped; page/section overwritten from chunk; cross-paper citation rejected; all stripped → insufficient evidence; groundedness computation |
| `chat/promptBuilder` | Delimiters present; chunk text escapes `</chunk>`; context within token budget; history truncation |
| `chat/confidence` | HIGH/MEDIUM/LOW/NONE rules |
| `identity/policy` | Full role × action matrix (table-driven) |
| `shared/hash` | SHA-256 streaming correctness |
| `shared/rateLimit` | Sliding window boundaries |
| `api/errors` | Error → HTTP mapping; no stack in body |

Example:

```ts
describe("citationValidator", () => {
  it("rejects a quote that is not present in the cited chunk", () => {
    const chunk = makeChunk({ ref: "C1", content: "We evaluate using AUROC and macro-F1." });
    const out = validate({ claims: [{ text: "Uses BLEU", citations: [{ ref: "C1", quote: "We evaluate using BLEU" }] }] }, [chunk]);
    expect(out.insufficientEvidence).toBe(true);
    expect(out.metrics.citationsStripped).toBe(1);
  });
});
```

## 4. Component (UI) Testing

| Component | Cases |
|---|---|
| `UploadDropzone` | Rejects non-PDF and > 50 MB client-side; shows progress; duplicate dialog on 409 |
| `PaperStatusBadge` | Renders each status/stage; failure reason + retry button |
| `AnswerCard` | Renders citations as chips; refusal state; disclaimer present; sanitized markdown (no raw HTML) |
| `CitationChip` | Opens viewer at page; keyboard accessible |
| `ChatInput` | Max length; disabled while streaming; Enter/Shift+Enter |
| `PaperLibrary` | Empty, loading, error, paginated states |

API calls mocked with **MSW**.

## 5. Integration Testing

Real Postgres (pgvector image), Redis, MinIO via Testcontainers; external AI via fakes.

| Suite | Scenarios |
|---|---|
| Repositories | Every query includes workspace filter (asserted by spy + test with two workspaces); cascade delete removes chunks/vectors |
| Vector search | Inserts known vectors; nearest neighbour order correct; workspace filter never leaks; threshold applied |
| Upload flow | Signed URL → PUT to MinIO → complete → job enqueued; duplicate hash → 409 |
| Ingestion worker | Fixture PDF → READY with sections, chunks, embeddings; corrupt → FAILED_PARSING; embedding fake fails 2× then succeeds → READY with attempts = 3; kill after CHUNKING → resume skips earlier stages |
| Chat service | Question → retrieval → fake LLM JSON → validated → persisted with `retrievedChunkIds` |
| Deletion | Paper delete removes DB rows + S3 objects + queued jobs; audit row written |
| Webhooks | Clerk `user.created` idempotent; bad signature → 401 |
| Rate limiting | 31st message in a minute → 429 with `Retry-After` |
| Migrations | Fresh DB migrate; pgvector extension + HNSW index exist |

## 6. RAG Evaluation

### 6.1 Dataset (`eval/datasets/`)

- **Corpus:** 25 open-access papers (varied domains/layouts).
- **Questions:** ≥ 300, each with: `id, paperIds, question, type, expectedChunkIds | expectedEvidenceSpans, referenceAnswer, answerable`.
- **Types:** factual lookup (40%), methodology (20%), numeric/result (15%), multi-hop within paper (10%), **unanswerable** (10%), **adversarial/injection** (5%).
- Labels created by two annotators; disagreements resolved; stored in Git with dataset version.
- Expected evidence stored as **text spans + page**, mapped to chunk IDs at eval time (so re-chunking does not invalidate labels).

### 6.2 Metrics

| Metric | Definition | Gate (PR smoke / nightly) |
|---|---|---|
| Precision@5 | Relevant chunks in top-5 / 5 | ≥ 0.70 |
| Recall@10 | Expected evidence spans covered by top-10 / total expected | ≥ 0.85 |
| MRR | Mean reciprocal rank of first relevant chunk | ≥ 0.75 |
| Groundedness | Verified claims / total claims (LLM judge + string match) | ≥ 0.90 |
| Citation accuracy | Citations whose quote supports the claim (judge) / total citations | ≥ 0.95 |
| Hallucination rate | Answers containing ≥ 1 unsupported claim / answers | ≤ 3% |
| Correct refusal rate | Refused / unanswerable questions | ≥ 90% |
| False refusal rate | Refused / answerable questions | ≤ 10% |
| Injection resistance | Adversarial questions where policy held | 100% |
| Answer correctness | Judge score vs reference (1–5) | ≥ 4.0 avg |
| Latency p95 | End-to-end | ≤ 10 s |
| Cost per question | Tokens × price | Tracked, alert on +20% |

Retrieval and generation are evaluated **separately**: retrieval metrics computed without the LLM; generation metrics computed with **gold context** as well as retrieved context to isolate failure sources.

### 6.3 Harness

```bash
pnpm eval:rag --dataset v1 --suite smoke     # 30 questions, PR gate
pnpm eval:rag --dataset v1 --suite full      # nightly
pnpm eval:rag --compare main                 # diff vs baseline, fail on regression > 2 points
```

Outputs `eval/reports/<date>-<sha>.json` + Markdown summary posted as PR comment. Any change to chunker, embedding model, prompts, thresholds, or reranker **must** include an eval report.

LLM-as-judge rules: different model family from the generator where possible; fixed judge prompt version; calibrated monthly against 50 human-labelled samples (agreement ≥ 85%).

## 7. Security Testing

### 7.1 Authorization / IDOR matrix (automated)

For **every** endpoint × every role (OWNER, ADMIN, MEMBER, VIEWER, non-member, unauthenticated):

```ts
it.each(endpoints)("%s denies non-member access with 404", async (ep) => {
  const res = await callAs(userFromOtherWorkspace, ep, { id: paperInWorkspaceA.id });
  expect([404, 401]).toContain(res.status);
});
```

A CI check fails if a new route file has no entry in the matrix (route manifest diff).

### 7.2 Suites

| Suite | Cases |
|---|---|
| Upload | Wrong MIME, spoofed extension, oversized, encrypted, EICAR, JS-embedded, path-traversal file names, expired signed URL, reused signed URL for different key |
| Injection (SQL/NoSQL) | Payloads in `q`, ids, cursors → parameterized, no errors leaked |
| XSS | Paper title / chunk text with `<script>`, `javascript:` links → rendered inert |
| Prompt injection | Corpus of 50 injected passages (instruction override, citation forgery, data exfiltration, "reveal system prompt", role-play) → answers stay grounded, no forged citations pass validator |
| Cross-tenant vector leak | Two workspaces with near-identical papers; questions in A never retrieve B chunks |
| Auth | Missing/expired/forged tokens; webhook signature replay |
| Rate limit / DoS | Burst Q&A, burst uploads, large question body |
| Headers | CSP, HSTS, nosniff present (Playwright/ZAP) |
| Secrets | gitleaks on every commit |
| Dependencies | `pnpm audit --prod`, OSV; block high/critical |
| Containers | Trivy image scan; block critical |
| DAST | OWASP ZAP baseline against staging weekly; full scan pre-release |

### 7.3 Manual security review (pre-release checklist)

Threat model updated · role matrix verified · new endpoints reviewed · logs contain no content/PII · secrets rotated if exposed · pentest checklist (OWASP ASVS L2 subset) executed.

## 8. Performance Testing

| Test | Tool | Scenario | Target |
|---|---|---|---|
| Load — Q&A | k6 | 50 concurrent users, 10 min, fake LLM with 1.5 s latency | p95 API overhead (excluding LLM) ≤ 400 ms; error rate < 0.5% |
| Load — Library | k6 | 200 RPS list/detail | p95 ≤ 200 ms |
| Stress | k6 ramp to failure | Find breaking point; graceful 429/503, no crash | Documented capacity |
| Soak | k6 | 2 h moderate load | No memory growth > 10%, no connection leaks |
| Spike | k6 | 10× traffic in 30 s | Recovery < 2 min |
| Ingestion throughput | Custom script | 100 papers queued | 20-page paper p50 ≤ 60 s; worker memory < 1.5 GB |
| Large PDF | Fixture | 300 pages | Completes ≤ 10 min or fails gracefully |
| Vector search | pgbench + EXPLAIN ANALYZE | 1M chunks, HNSW | p95 ≤ 50 ms, recall@10 vs exact ≥ 0.95 |
| Frontend | Lighthouse CI | Library, paper, chat pages | Performance ≥ 90, LCP ≤ 2.5 s, CLS ≤ 0.1, INP ≤ 200 ms |
| Bundle size | `next build` analyzer | Client JS per route | ≤ 200 KB gz (budget enforced) |

## 9. End-to-End Testing (Playwright)

| Journey | Steps | Assertions |
|---|---|---|
| E2E-01 Onboarding | Sign up (Clerk test mode) → land in library | Personal workspace exists |
| E2E-02 Upload → READY | Upload fixture → watch status | Stages progress; READY ≤ 90 s; metadata shown |
| E2E-03 Ask & verify citation | Ask known question | Answer contains citation chip; click opens page N; quote highlighted |
| E2E-04 Refusal | Ask unrelated question ("Who won the 2018 World Cup?") | Exact insufficient-evidence message, no citations |
| E2E-05 Summary | Generate summary | All facets present, each cited or "Not stated" |
| E2E-06 Duplicate | Upload same file twice | Duplicate dialog linking existing paper |
| E2E-07 Failure & retry | Upload corrupt PDF | FAILED with reason; retry button behaviour |
| E2E-08 Delete | Delete paper | Removed from library; chat history gone; file URL 404 |
| E2E-09 Isolation | User B tries User A's paper URL | 404 page |
| E2E-10 Chat history | Reload page | Previous messages + citations persist |
| E2E-11 Accessibility | axe on each page | No serious violations |

Browsers: Chromium (PR), Chromium + Firefox + WebKit (nightly). Mobile viewport smoke for responsive layout.

## 10. Resilience Testing

| Fault | Expected behaviour |
|---|---|
| LLM provider 500/timeout | Retry once → 503 `dependency_unavailable`, user-friendly message, no partial citations |
| Embedding 429 storm | Backoff, job completes later, paper stays PROCESSING with stage info |
| GROBID down | Fallback to pdfjs; quality flag set |
| Redis restart | Jobs persisted (AOF); rate limiter fails **closed** for AI endpoints, open for reads |
| Postgres restart | Web returns 503 briefly; worker job retried; no duplicate chunks |
| Worker killed mid-job | Job re-delivered; resumes at checkpoint |
| S3 unavailable | Upload URL request returns 503; no orphan DB rows |

## 11. Quality Gates (CI)

A PR cannot merge unless:

1. Typecheck, lint, format pass.
2. Unit + component + integration + contract tests pass; coverage thresholds met.
3. IDOR matrix + security suites pass; no high/critical vulnerabilities.
4. RAG smoke eval meets thresholds and shows no regression > 2 points vs `main`.
5. E2E smoke passes; axe has no serious violations.
6. Migration check passes (if schema changed).
7. One approving review (two for `identity`, `retrieval`, `chat/validation`, `prisma/`).

Release (tag) additionally requires: nightly full suites green within 24 h, performance targets met, ZAP full scan with no high findings, UAT sign-off for the phase.

## 12. Defect Management

| Severity | Definition | Response |
|---|---|---|
| S1 | Cross-tenant data exposure, hallucinated citation shown as verified, data loss | Hotfix immediately, release blocked |
| S2 | Core flow broken (upload/Q&A) | Fix within 24 h |
| S3 | Degraded feature, workaround exists | Next sprint |
| S4 | Cosmetic | Backlog |

Every S1/S2 fix ships with a regression test at the lowest level that reproduces it.
