import { PrismaClient } from "@prisma/client";
import { getEnv } from "./env";

const globalForPrisma = globalThis as unknown as {
  __scholarLensPrisma?: PrismaClient;
};

/**
 * Returns true when a real PostgreSQL / Supabase database URL is configured
 * and we are not running in isolated unit-test mode.
 */
export function isDatabaseConfigured(): boolean {
  const env = getEnv();
  if (env.NODE_ENV === "test") return false;
  const url = env.DATABASE_URL ?? "";
  return (
    url.length > 0 &&
    !url.includes("scholarlens_dev@localhost") &&
    (url.startsWith("postgresql://") || url.startsWith("postgres://"))
  );
}

export function getPrisma(): PrismaClient {
  if (!globalForPrisma.__scholarLensPrisma) {
    globalForPrisma.__scholarLensPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.__scholarLensPrisma;
}
