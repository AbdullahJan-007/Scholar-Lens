export type ErrorType =
  | "validation_error"
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "duplicate_paper"
  | "conflict"
  | "file_too_large"
  | "unsupported_media_type"
  | "paper_not_ready"
  | "rate_limited"
  | "dependency_unavailable"
  | "internal_error";

export interface ErrorResponseBody {
  type: ErrorType;
  title: string;
  status: number;
  requestId: string;
  details: unknown;
}

/**
 * CODE-04: Typed domain error hierarchy mapped to RFC 7807-style HTTP responses.
 * Never leaks stack traces to clients (SEC-06).
 */
export class AppError extends Error {
  public readonly type: ErrorType;
  public readonly status: number;
  public readonly details: unknown;

  constructor(type: ErrorType, title: string, status: number, details: unknown = null) {
    super(title);
    this.name = "AppError";
    this.type = type;
    this.status = status;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(details: unknown, title = "Request validation failed") {
    super("validation_error", title, 400, details);
  }
}

export class UnauthenticatedError extends AppError {
  constructor(title = "Authentication required") {
    super("unauthenticated", title, 401);
  }
}

export class ForbiddenError extends AppError {
  constructor(title = "You do not have permission to perform this action") {
    super("forbidden", title, 403);
  }
}

/**
 * SEC-02: Foreign workspace resources return 404 (not 403) to prevent ID enumeration.
 */
export class NotFoundError extends AppError {
  constructor(title = "Resource not found") {
    super("not_found", title, 404);
  }
}

export class DuplicatePaperError extends AppError {
  constructor(existingPaperId: string) {
    super("duplicate_paper", "Paper already exists in this workspace", 409, {
      existingPaperId,
    });
  }
}

export class ConflictError extends AppError {
  constructor(title: string, details: unknown = null) {
    super("conflict", title, 409, details);
  }
}

export class FileTooLargeError extends AppError {
  constructor(maxBytes: number) {
    super(
      "file_too_large",
      `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`,
      413,
      { maxBytes },
    );
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(title = "Only valid PDF files are supported") {
    super("unsupported_media_type", title, 415);
  }
}

export class PaperNotReadyError extends AppError {
  constructor(status: string) {
    super("paper_not_ready", `Paper is not ready for Q&A (current status: ${status})`, 422, {
      status,
    });
  }
}

export class RateLimitedError extends AppError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("rate_limited", "Too many requests. Please try again later.", 429, {
      retryAfterSeconds,
    });
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class DependencyUnavailableError extends AppError {
  constructor(dependency: string) {
    super(
      "dependency_unavailable",
      `Upstream dependency temporarily unavailable: ${dependency}`,
      503,
      { dependency },
    );
  }
}

export async function readJsonBody(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ValidationError({ body: ["Malformed or missing JSON request body"] });
  }
}

export function toErrorResponse(
  error: unknown,
  requestId: string,
): { status: number; body: ErrorResponseBody; headers?: Record<string, string> } {
  if (error instanceof RateLimitedError) {
    return {
      status: error.status,
      body: {
        type: error.type,
        title: error.message,
        status: error.status,
        requestId,
        details: error.details,
      },
      headers: { "Retry-After": String(error.retryAfterSeconds) },
    };
  }

  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        type: error.type,
        title: error.message,
        status: error.status,
        requestId,
        details: error.details,
      },
    };
  }

  return {
    status: 500,
    body: {
      type: "internal_error",
      title: "An unexpected error occurred",
      status: 500,
      requestId,
      details: null,
    },
  };
}
