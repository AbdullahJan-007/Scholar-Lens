import { describe, expect, it } from "vitest";
import { assertAuthorized, canPerform, type WorkspaceMembership } from "@/modules/identity";
import { validatePdfBuffer } from "@/modules/ingestion";
import { ForbiddenError, NotFoundError } from "@/shared/errors";
import { askGroundedQuestion } from "@/modules/chat";
import { DeterministicGroundedLlmProvider } from "@/shared/adapters/llm";
import { DeterministicHashEmbeddingProvider } from "@/shared/adapters/embedding";
import { InMemoryVectorSearchSource, type StoredChunkRecord } from "@/modules/retrieval";

describe("SEC-01/02/03: RBAC & IDOR Authorization Matrix", () => {
  const owner: WorkspaceMembership = { workspaceId: "ws_a", userId: "u_owner", role: "OWNER" };
  const admin: WorkspaceMembership = { workspaceId: "ws_a", userId: "u_admin", role: "ADMIN" };
  const member: WorkspaceMembership = { workspaceId: "ws_a", userId: "u_member", role: "MEMBER" };
  const viewer: WorkspaceMembership = { workspaceId: "ws_a", userId: "u_viewer", role: "VIEWER" };
  const outsider: WorkspaceMembership = { workspaceId: "ws_b", userId: "u_other", role: "OWNER" };

  it("returns 404 NotFoundError (never 403) on cross-workspace access to prevent enumeration", () => {
    expect(() =>
      assertAuthorized(outsider, "paper:read", { workspaceId: "ws_a", ownerUserId: "u_owner" }),
    ).toThrow(NotFoundError);
  });

  it("enforces role permissions accurately across OWNER, ADMIN, MEMBER, VIEWER", () => {
    expect(canPerform(viewer, "paper:read", { workspaceId: "ws_a" })).toBe(true);
    expect(canPerform(viewer, "paper:upload", { workspaceId: "ws_a" })).toBe(false);
    expect(() => assertAuthorized(viewer, "paper:upload", { workspaceId: "ws_a" })).toThrow(
      ForbiddenError,
    );

    // MEMBER can delete own upload, NOT someone else's
    expect(
      canPerform(member, "paper:delete", { workspaceId: "ws_a", ownerUserId: "u_member" }),
    ).toBe(true);
    expect(
      canPerform(member, "paper:delete", { workspaceId: "ws_a", ownerUserId: "u_owner" }),
    ).toBe(false);

    // ADMIN can delete any paper, cannot delete workspace
    expect(
      canPerform(admin, "paper:delete", { workspaceId: "ws_a", ownerUserId: "u_member" }),
    ).toBe(true);
    expect(canPerform(admin, "workspace:delete", { workspaceId: "ws_a" })).toBe(false);
    expect(canPerform(owner, "workspace:delete", { workspaceId: "ws_a" })).toBe(true);
  });

  it("isolates private chats even from workspace OWNERs", () => {
    expect(() =>
      assertAuthorized(owner, "chat:access", { workspaceId: "ws_a", ownerUserId: "u_member" }),
    ).toThrow(NotFoundError);
    expect(
      canPerform(member, "chat:access", { workspaceId: "ws_a", ownerUserId: "u_member" }),
    ).toBe(true);
  });
});

describe("SEC-05: Malicious & Invalid PDF Validation", () => {
  it("rejects spoofed non-PDF files missing %PDF- magic bytes", () => {
    const spoofed = Buffer.from("MZ\x90\x00This is an executable pretending to be a PDF");
    const res = validatePdfBuffer(spoofed);
    expect(res.valid).toBe(false);
    expect(res.failureCode).toBe("FAILED_VALIDATION");
  });

  it("detects and blocks EICAR antivirus test signature", () => {
    const infected = Buffer.from(
      "%PDF-1.7\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*\n%%EOF",
    );
    const res = validatePdfBuffer(infected);
    expect(res.valid).toBe(false);
    expect(res.failureCode).toBe("FAILED_MALWARE");
  });

  it("blocks password-protected / encrypted PDFs", () => {
    const encrypted = Buffer.from("%PDF-1.7\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF");
    const res = validatePdfBuffer(encrypted);
    expect(res.valid).toBe(false);
    expect(res.failureCode).toBe("FAILED_VALIDATION");
  });

  it("detects SHA-256 tampering mismatch", () => {
    const validPdf = Buffer.from("%PDF-1.7\nHello academic world\n%%EOF");
    const res = validatePdfBuffer(validPdf, { expectedSha256: "0".repeat(64) });
    expect(res.valid).toBe(false);
  });
});

describe("SEC-01 & AI-04: Cross-Tenant Vector Isolation", () => {
  it("never retrieves chunks from another workspace even if text is identical", async () => {
    const embedder = new DeterministicHashEmbeddingProvider(256);
    const [vec] = await embedder.embedBatch(["MIMIC-IV dataset AUROC evaluation metrics"]);

    const chunks: StoredChunkRecord[] = [
      {
        id: "chk_ws_b",
        workspaceId: "ws_b",
        paperId: "pap_secret",
        paperTitle: "Secret Paper in Workspace B",
        sectionTitle: "Experiments",
        pageStart: 4,
        pageEnd: 4,
        content: "We evaluate on MIMIC-IV using AUROC.",
        embedding: vec!,
      },
    ];

    const vectorSource = new InMemoryVectorSearchSource(() => chunks);
    const result = await askGroundedQuestion(
      {
        workspaceId: "ws_a",
        paperIds: ["pap_secret"],
        question: "What dataset and evaluation metrics were used?",
        similarityThreshold: 0.05,
      },
      {
        llm: new DeterministicGroundedLlmProvider(),
        embedder,
        vectorSource,
      },
    );

    expect(result.insufficientEvidence).toBe(true);
    expect(result.citations).toHaveLength(0);
    expect(result.retrievedChunkIds).toHaveLength(0);
  });
});
