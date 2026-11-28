import pino from "pino";

/**
 * SEC-06: Structured JSON logger with mandatory redaction of secrets,
 * PDF content, prompts, answers, quotes, and raw emails.
 */
export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: "scholarlens" },
  redact: {
    paths: [
      "authorization",
      "cookie",
      "apiKey",
      "*.apiKey",
      "*.authorization",
      "*.cookie",
      "content",
      "prompt",
      "answer",
      "quote",
      "email",
      "*.content",
      "*.prompt",
      "*.answer",
      "*.quote",
      "*.email",
    ],
    censor: "[REDACTED]",
  },
});
