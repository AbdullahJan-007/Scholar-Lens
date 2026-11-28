import { describe, expect, it } from "vitest";
import { assertPaperTransition, canTransitionPaperStatus } from "@/modules/papers/stateMachine";
import { SlidingWindowRateLimiter } from "@/shared/rateLimit";
import { ConflictError, RateLimitedError } from "@/shared/errors";

describe("PaperStateMachine", () => {
  it("allows valid lifecycle transitions", () => {
    expect(canTransitionPaperStatus("UPLOADED", "PROCESSING")).toBe(true);
    expect(canTransitionPaperStatus("PROCESSING", "READY")).toBe(true);
    expect(canTransitionPaperStatus("FAILED", "PROCESSING")).toBe(true);
    expect(assertPaperTransition("READY", "DELETING")).toBe("DELETING");
  });

  it("rejects invalid transitions like READY -> UPLOADED or DELETING -> READY", () => {
    expect(() => assertPaperTransition("READY", "UPLOADED")).toThrow(ConflictError);
    expect(() => assertPaperTransition("DELETING", "READY")).toThrow(ConflictError);
  });
});

describe("SlidingWindowRateLimiter", () => {
  it("enforces request caps and resets after window elapses", () => {
    const limiter = new SlidingWindowRateLimiter();
    expect(limiter.enforce("u1", 2, 1000, 100).remaining).toBe(1);
    expect(limiter.enforce("u1", 2, 1000, 200).remaining).toBe(0);
    expect(() => limiter.enforce("u1", 2, 1000, 300)).toThrow(RateLimitedError);
    // After window passes
    expect(limiter.enforce("u1", 2, 1000, 1200).allowed).toBe(true);
  });
});
