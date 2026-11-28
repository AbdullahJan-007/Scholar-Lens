# Deployment — ScholarLens (Zero-Docker Serverless Production)

ScholarLens is architected for **zero-ops, zero-Docker serverless deployment** on **Vercel + Supabase + Google Gemini API**, running professionally even on 100% Free Tiers with zero cold-start sleep issues and full support for 50 MB academic PDFs.

---

## 1. Production Architecture Topology

```mermaid
flowchart LR
    U["Researcher Browser"] -->|"1. Signed Upload (up to 50 MB PDF)"| ST[("Supabase Storage\n(scholarlens-papers, Private)")]
    U -->|"2. UI & API (HTTPS)"| V["Vercel Serverless\n(Next.js 15, maxDuration=60s)"]
    V -->|"Auth JWT"| SA["Supabase Auth"]
    V -->|"Transaction Pooler :6543\n(Prisma + pgvector HNSW)"| PG[("Supabase PostgreSQL 17\n+ pgvector vector(768) + RLS")]
    V -->|"Download PDF for Parsing"| ST
    V -->|"LLM + Embeddings + Vision OCR"| G["Google Gemini API\n(gemini-3-flash-preview,\ngemini-embedding-001)"]
```

### Why Vercel + Supabase + Gemini (Instead of Render Free Tier)?
- **Zero Sleep / Cold Start:** Vercel never sleeps; pages load in ~50–100 ms globally (Render free tier sleeps after 15 min with 50 s cold boots).
- **No 4.5 MB Payload Limit Issue:** Large PDFs (up to 50 MB) upload **directly from the browser to Supabase Storage** via presigned URLs (`/api/papers/upload-url`), completely bypassing Vercel's request body limit.
- **1 GB Serverless RAM + 60 s Execution (`maxDuration = 60`):** Heavy PDF parsing (`pdfjs-dist`), Gemini OCR fallback, and 768-dim embedding generation execute reliably without OOM crashes.

---

## 2. Supabase Cloud Setup (2 Minutes)

1. Create a Supabase project (PostgreSQL 17).
2. Enable `pgvector` and `pg_trgm`, and create the private storage bucket `scholarlens-papers`:
   ```sql
   CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
   CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

   INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
   VALUES ('scholarlens-papers', 'scholarlens-papers', false, 52428800, ARRAY['application/pdf'])
   ON CONFLICT (id) DO NOTHING;
   ```
3. Push the Prisma schema and apply the HNSW cosine index + Row-Level Security policies:
   ```bash
   pnpm exec prisma db push
   ```
   Then run `prisma/migrations/0002_pgvector/migration.sql` (using `extensions.vector_cosine_ops`) in the Supabase SQL Editor.

---

## 3. Environment Variables (Vercel Dashboard & `.env.local`)

> **Important:** If your Supabase database password contains special characters like `#`, URL-encode them in `DATABASE_URL` and `DIRECT_URL` (e.g., `#` → `%23`). Never commit `.env.local` to Git (protected by `.gitignore`).

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Supabase **Transaction Pooler** (port `6543`, `?pgbouncer=true&connection_limit=1`) used by Vercel serverless functions |
| `DIRECT_URL` | Supabase **Session Pooler / Direct** (port `5432`) used by Prisma CLI migrations |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL (`https://<ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable / Anon key for Auth |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Secret key (`sb_secret_...` / service role) for server-side Storage signed URLs |
| `SUPABASE_STORAGE_BUCKET` | `scholarlens-papers` |
| `GEMINI_API_KEY` | Google AI Studio API Key |
| `GEMINI_MODEL` | `gemini-3-flash-preview` (auto-falls back to `gemini-3.5-flash-lite` on 503/429) |
| `GEMINI_EMBEDDING_MODEL` | `gemini-embedding-001` |
| `GEMINI_EMBEDDING_DIMENSIONS` | `768` |
| `APP_URL` | Your production URL (e.g., `https://scholarlens.vercel.app`) for password-reset redirect links |

---

## 4. Deploying to Vercel (1-Click GitHub Flow)

1. Push repository to GitHub (`git push origin main`).
2. Import the repository in [Vercel](https://vercel.com/new) (Framework Preset: **Next.js**).
3. Paste the environment variables from Section 3 into Vercel Project Settings → Environment Variables.
4. Click **Deploy**. Vercel automatically runs `prisma generate && next build` and deploys all 20 routes globally over HTTPS.

---

## 5. Verification Checklist Post-Deploy

1. `GET /api/health` returns `{ status: "ok" }`.
2. Open `/` — Demo Lab loads with seeded papers and Light/Dark theme toggle works.
3. Open `/sign-in` — Create a real account, confirm isolated private workspace loads in header.
4. Upload a real PDF — Verify direct upload to Supabase Storage, `READY` status, Original PDF preview toggle, BibTeX/APA copy, and citation-grounded Q&A.
5. Open `/compare` — Select 2+ papers, verify side-by-side matrix and Markdown export.
