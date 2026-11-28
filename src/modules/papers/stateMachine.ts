import { ConflictError } from "@/shared/errors";

export type PaperStatus =
  | "UPLOADING"
  | "UPLOADED"
  | "PROCESSING"
  | "READY"
  | "FAILED"
  | "DELETING";

const ALLOWED_TRANSITIONS: Record<PaperStatus, ReadonlySet<PaperStatus>> = {
  UPLOADING: new Set<PaperStatus>(["UPLOADED", "FAILED", "DELETING"]),
  UPLOADED: new Set<PaperStatus>(["PROCESSING", "FAILED", "DELETING"]),
  PROCESSING: new Set<PaperStatus>(["READY", "FAILED", "DELETING"]),
  READY: new Set<PaperStatus>(["PROCESSING", "DELETING"]),
  FAILED: new Set<PaperStatus>(["PROCESSING", "DELETING"]),
  DELETING: new Set<PaperStatus>([]),
};

export function canTransitionPaperStatus(from: PaperStatus, to: PaperStatus): boolean {
  return ALLOWED_TRANSITIONS[from].has(to);
}

export function assertPaperTransition(from: PaperStatus, to: PaperStatus): PaperStatus {
  if (!canTransitionPaperStatus(from, to)) {
    throw new ConflictError(`Invalid paper state transition: ${from} -> ${to}`, {
      from,
      to,
    });
  }
  return to;
}
