import { Worker } from "bullmq";
import IORedis from "ioredis";
import { getEnv } from "@/shared/env";
import { logger } from "@/shared/logger";
import { runIngestionPipeline } from "@/modules/ingestion";
import {
  DeterministicHashEmbeddingProvider,
  OpenAiCompatibleEmbeddingProvider,
} from "@/shared/adapters/embedding";
import { S3ObjectStorage } from "@/shared/adapters/storage";

/**
 * Standalone BullMQ Ingestion Worker process.
 * Run via: pnpm worker:dev (dev) or node dist/worker.js (prod).
 * Supports graceful SIGTERM shutdown with active-job drain.
 */
async function startWorker() {
  const env = getEnv();
  const connection = new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null });

  const storage = new S3ObjectStorage(env.S3_BUCKET, {
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
  });

  const embedder =
    env.EMBEDDING_API_KEY && !env.EMBEDDING_API_KEY.startsWith("sk-replace")
      ? new OpenAiCompatibleEmbeddingProvider(
          env.EMBEDDING_API_BASE_URL,
          env.EMBEDDING_API_KEY,
          env.EMBEDDING_MODEL,
          env.EMBEDDING_DIMENSIONS,
        )
      : new DeterministicHashEmbeddingProvider(env.EMBEDDING_DIMENSIONS);

  const worker = new Worker(
    "paper-ingestion",
    async (job) => {
      const { paperId, workspaceId, fileKey, originalName, expectedSha256 } = job.data as {
        paperId: string;
        workspaceId: string;
        fileKey: string;
        originalName: string;
        expectedSha256?: string;
      };

      logger.info({ event: "worker.job.start", jobId: job.id, paperId, workspaceId });

      const result = await runIngestionPipeline(
        {
          paperId,
          workspaceId,
          fileKey,
          originalName,
          expectedSha256,
          grobidUrl: env.GROBID_URL,
          onProgress: async ({ stage, progress }) => {
            await job.updateProgress({ stage, progress });
          },
        },
        { storage, embedder },
      );

      logger.info({
        event: "worker.job.complete",
        jobId: job.id,
        paperId,
        chunks: result.chunks.length,
        parser: result.document.parserUsed,
      });

      return { chunksCount: result.chunks.length, parser: result.document.parserUsed };
    },
    {
      connection,
      concurrency: env.WORKER_CONCURRENCY,
    },
  );

  worker.on("failed", (job, err) => {
    logger.error({ event: "worker.job.failed", jobId: job?.id, error: err.message });
  });

  const shutdown = async (signal: string) => {
    logger.info({ event: "worker.shutdown", signal });
    await worker.close();
    await connection.quit();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  logger.info({ event: "worker.started", concurrency: env.WORKER_CONCURRENCY });
}

startWorker().catch((err) => {
  logger.fatal({ event: "worker.crash", error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
