import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRuntime } from "@/shared/runtime";
import { resolveSession } from "@/shared/auth";
import { assertAuthorized } from "@/modules/identity";
import { comparePapersGrounded, type ComparisonPaperMeta } from "@/modules/comparison";
import {
  NotFoundError,
  PaperNotReadyError,
  ValidationError,
  readJsonBody,
  toErrorResponse,
} from "@/shared/errors";
import { globalRateLimiter } from "@/shared/rateLimit";

export const maxDuration = 60;

const compareSchema = z
  .object({
    paperIds: z
      .array(z.string().min(1))
      .min(2, "Select at least 2 papers to compare")
      .max(5, "You can compare up to 5 papers at once"),
    focusQuestion: z.string().trim().max(400).optional(),
  })
  .strict();

export async function POST(req: NextRequest) {
  const requestId = req.headers.get("x-request-id") ?? randomUUID();
  try {
    const runtime = getRuntime();
    const session = await resolveSession(req);

    globalRateLimiter.enforce(`compare:${session.userId}`, 15, 60 * 60 * 1000);

    const body = await readJsonBody(req);
    const parsed = compareSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.flatten().fieldErrors);
    }

    const uniqueIds = Array.from(new Set(parsed.data.paperIds));
    if (uniqueIds.length < 2) {
      throw new ValidationError({ paperIds: ["Select at least 2 distinct papers"] });
    }

    const papersMeta: ComparisonPaperMeta[] = [];
    for (const id of uniqueIds) {
      const paper = await runtime.getPaper(id);
      if (!paper) throw new NotFoundError();

      assertAuthorized(session.membership, "paper:read", {
        workspaceId: paper.workspaceId,
        ownerUserId: paper.uploadedById,
      });

      if (paper.status !== "READY") {
        throw new PaperNotReadyError(paper.status);
      }

      papersMeta.push({
        id: paper.id,
        title: paper.title,
        authors: paper.authors,
        year: paper.year,
        venue: paper.venue,
      });
    }

    const comparison = await comparePapersGrounded(
      {
        workspaceId: session.workspaceId,
        papers: papersMeta,
        focusQuestion: parsed.data.focusQuestion,
      },
      {
        llm: runtime.llm,
        embedder: runtime.embedder,
        vectorSource: runtime.vectorSource,
      },
    );

    return NextResponse.json(
      { comparison },
      { headers: { "X-Request-Id": requestId } },
    );
  } catch (err) {
    const mapped = toErrorResponse(err, requestId);
    return NextResponse.json(mapped.body, { status: mapped.status, headers: mapped.headers });
  }
}
