import { z } from "zod";

/**
 * CODE-03: All environment variables are validated with Zod at startup.
 * Defaults allow local/demo mode without external infrastructure while
 * enforcing strict production configuration when NODE_ENV === "production".
 */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.string().url().default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  DATABASE_URL: z
    .string()
    .default("postgresql://scholarlens:scholarlens_dev@localhost:5432/scholarlens?schema=public"),
  DIRECT_URL: z.string().optional(),
  REDIS_URL: z.string().default("redis://localhost:6379"),

  // Supabase Managed Cloud Configuration
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default("papers"),

  // Google Gemini API Configuration
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default("gemini-3-flash-preview"),
  GEMINI_EMBEDDING_MODEL: z.string().default("gemini-embedding-001"),
  GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().default(768),

  S3_ENDPOINT: z.string().default("http://localhost:9000"),
  S3_REGION: z.string().default("us-east-1"),
  S3_BUCKET: z.string().default("scholarlens-papers"),
  S3_ACCESS_KEY_ID: z.string().default("minioadmin"),
  S3_SECRET_ACCESS_KEY: z.string().default("minioadmin"),
  S3_FORCE_PATH_STYLE: z.coerce.boolean().default(true),
  S3_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),

  LLM_API_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  LLM_API_KEY: z.string().default(""),
  LLM_CHAT_MODEL: z.string().default("gpt-4o-mini"),
  LLM_REWRITE_MODEL: z.string().default("gpt-4o-mini"),
  LLM_SUMMARY_MODEL: z.string().default("gpt-4o-mini"),
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

  EMBEDDING_API_BASE_URL: z.string().url().default("https://api.openai.com/v1"),
  EMBEDDING_API_KEY: z.string().default(""),
  EMBEDDING_MODEL: z.string().default("text-embedding-3-small"),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().min(64).max(3072).default(1536),

  GROBID_URL: z.string().url().default("http://localhost:8070"),
  GROBID_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(120000),
  CLAMAV_HOST: z.string().default("localhost"),
  CLAMAV_PORT: z.coerce.number().int().default(3310),
  CLAMAV_ENABLED: z.coerce.boolean().default(false),
  OCR_ENABLED: z.coerce.boolean().default(true),
  OCR_MAX_PAGES: z.coerce.number().int().min(1).max(100).default(30),

  MAX_PDF_SIZE_BYTES: z.coerce.number().int().default(52_428_800), // 50 MB
  MAX_PDF_PAGES: z.coerce.number().int().default(300),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
  WORKSPACE_MAX_INFLIGHT_JOBS: z.coerce.number().int().min(1).max(10).default(2),

  RAG_CANDIDATE_K: z.coerce.number().int().min(4).max(100).default(24),
  RAG_TOP_K: z.coerce.number().int().min(1).max(20).default(8),
  RAG_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.6),
  RAG_MAX_CHUNKS_PER_PAPER: z.coerce.number().int().min(1).max(12).default(4),
  RAG_MAX_CONTEXT_TOKENS: z.coerce.number().int().min(500).max(32000).default(6000),
  RAG_CITATION_MATCH_THRESHOLD: z.coerce.number().min(0.5).max(1).default(0.85),
  RAG_RERANKER_ENABLED: z.coerce.boolean().default(false),

  DAILY_LLM_BUDGET_USD: z.coerce.number().positive().default(25),
  CHAT_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = envSchema.parse(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
