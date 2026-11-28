# API Design — ScholarLens

REST over HTTPS, JSON, implemented as Next.js 15 Route Handlers under `src/app/api`. Every boundary is validated with strict Zod schemas (`.strict()`), enforces RBAC + workspace isolation via `resolveSession(req)`, and returns structured RFC 7807-style error responses with `X-Request-Id`.

---

## 1. Conventions

| Topic | Rule |
|---|---|
| Authentication | Supabase Auth JWT stored in `HttpOnly`, `SameSite=Lax` cookie (`sl_access_token`) or `Authorization: Bearer <jwt>`. Unauthenticated visitors fall back to the read-only/demo workspace (`ws_bio_ml_lab`). |
| Workspace Isolation | Derived server-side from the verified user session (`ws_<uid>`). Every Prisma query and `pgvector` SQL search filters by `workspace_id` + PostgreSQL RLS. |
| Validation | Zod `safeParse` with `.strict()` on all JSON bodies. |
| Execution Timeout | Heavy routes (`upload`, `complete`, `reprocess`, `messages`, `summary`, `compare`) set `export const maxDuration = 60;` for Vercel serverless execution. |
| Rate Limiting | Per-user sliding-window rate limits enforced across uploads, Q&A, summaries, reprocessing, and comparisons. |

---

## 2. Live Endpoints Reference (17 Route Handlers)

### 2.1 Health
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness & runtime configuration check |

### 2.2 Authentication (Supabase Auth)
| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/signup` | Create user account, provision isolated Prisma workspace, set HTTP-only session cookie |
| `POST` | `/api/auth/login` | Sign in with email/password, set HTTP-only session cookie |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `GET` | `/api/auth/me` | Return current authenticated user & workspace metadata |
| `POST` | `/api/auth/reset-password` | Trigger Supabase password reset email |

### 2.3 Papers & Ingestion
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/papers` | List workspace papers (supports `?status=READY&q=...`) |
| `POST` | `/api/papers/upload-url` | Check SHA-256 duplicate & return short-lived Supabase Storage signed upload URL (bypasses 4.5 MB limit) |
| `POST` | `/api/papers/complete` | Confirm direct browser upload & run serverless ingestion (`pdfjs-dist` → Gemini OCR fallback → chunk → embed → `pgvector`) |
| `POST` | `/api/papers/upload` | Direct multipart PDF upload fallback (local/small files) |
| `GET` | `/api/papers/:id` | Get paper metadata, sections, and canonical chunks |
| `DELETE` | `/api/papers/:id` | Hard-delete paper, chunks/vectors, chats, storage object, and record `AuditLog` |
| `GET` | `/api/papers/:id/status` | Live ingestion status, stage, progress, and failure diagnostics |
| `GET` | `/api/papers/:id/pdf-url` | Short-lived (5 min) Supabase Storage signed download URL for Original PDF Viewer |
| `POST` | `/api/papers/:id/reprocess` | Re-run ingestion pipeline on a failed or existing paper |
| `POST` | `/api/papers/:id/summary` | Generate or return Postgres-cached Structured Paper Insights (all facets cited) |
| `POST` | `/api/papers/compare` | Multi-paper citation-grounded comparison matrix (2–5 papers + optional `focusQuestion`) |

### 2.4 Collections (Folders)
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/collections` | List workspace collections and linked `paperIds` |
| `POST` | `/api/collections` | Create a new collection folder `{ name, description? }` |
| `POST` | `/api/collections/:id/papers` | Assign a paper `{ paperId }` to a collection |
| `DELETE` | `/api/collections/:id/papers?paperId=...` | Remove a paper from a collection |

### 2.5 Grounded Q&A & Feedback
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/chats/:id/messages` | Fetch persistent Postgres chat history for paper `:id` scoped to current user |
| `POST` | `/api/chats/:id/messages` | Ask a question → `pgvector` HNSW retrieval → Gemini grounded answer → deterministic citation verification (`matchScore ≥ 0.85`) |
| `POST` | `/api/chats/:id/feedback` | Save thumbs `UP` / `DOWN` rating and optional reason on an assistant message |

---

## 3. Sample Responses

### `POST /api/chats/:id/messages`
```json
{
  "messageId": "msg_a5a5dc6c",
  "answer": "The big Transformer model achieved a BLEU score of 28.4 on the WMT 2014 English-to-German translation task. [1]",
  "confidence": "HIGH",
  "insufficientEvidence": false,
  "citations": [
    {
      "marker": 1,
      "ref": "C1",
      "paperId": "pap_attention_2017",
      "paperTitle": "Attention Is All You Need",
      "chunkId": "chk_pap_attention_2017_3",
      "page": 8,
      "section": "6. Results",
      "quote": "On the WMT 2014 English-to-German translation task, the big Transformer model achieves 28.4 BLEU",
      "matchScore": 1,
      "verified": true
    }
  ],
  "metrics": {
    "claimsTotal": 1,
    "claimsVerified": 1,
    "citationsStripped": 0,
    "groundedness": 1,
    "refusalReason": "NONE"
  }
}
```

### `POST /api/papers/compare`
```json
{
  "comparison": {
    "generatedAt": "2026-11-28T04:00:00.000Z",
    "papers": [
      { "id": "pap_attention_2017", "title": "Attention Is All You Need" },
      { "id": "pap_rag_2020", "title": "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks" }
    ],
    "matrix": [
      {
        "dimension": "Core Methodology & Architecture",
        "cells": [
          {
            "paperId": "pap_attention_2017",
            "summary": "Replaces recurrence with multi-head self-attention encoder-decoder layers.",
            "insufficientEvidence": false,
            "citations": [{ "page": 3, "section": "3. Model Architecture", "quote": "..." }]
          }
        ]
      }
    ],
    "executiveSynthesis": "...",
    "researchGaps": ["..."],
    "latencyMs": 3120
  }
}
```
