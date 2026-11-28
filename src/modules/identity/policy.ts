import { ForbiddenError, NotFoundError } from "@/shared/errors";

export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";

export type PolicyAction =
  | "paper:read"
  | "paper:upload"
  | "paper:delete"
  | "paper:reprocess"
  | "collection:manage"
  | "member:invite"
  | "member:remove"
  | "workspace:manage_roles"
  | "workspace:delete"
  | "audit:read"
  | "chat:access";

export interface AuthActor {
  userId: string;
  email: string;
  name: string;
}

export interface WorkspaceMembership {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}

export interface ResourceOwnership {
  workspaceId: string;
  ownerUserId?: string;
}

/**
 * SEC-01 / SEC-02 / SEC-03: Central RBAC + workspace isolation policy engine.
 * - Cross-workspace access ALWAYS throws 404 NotFoundError (never 403) to prevent enumeration.
 * - Chats are private to their creator even within shared workspaces.
 */
export function canPerform(
  membership: WorkspaceMembership | null,
  action: PolicyAction,
  resource: ResourceOwnership,
): boolean {
  if (!membership || membership.workspaceId !== resource.workspaceId) {
    return false;
  }

  const { role, userId } = membership;

  switch (action) {
    case "paper:read":
      return true;
    case "paper:upload":
    case "collection:manage":
      return role === "OWNER" || role === "ADMIN" || role === "MEMBER";
    case "paper:delete":
    case "paper:reprocess":
      if (role === "OWNER" || role === "ADMIN") return true;
      if (role === "MEMBER" && resource.ownerUserId === userId) return true;
      return false;
    case "member:invite":
    case "member:remove":
    case "audit:read":
      return role === "OWNER" || role === "ADMIN";
    case "workspace:manage_roles":
    case "workspace:delete":
      return role === "OWNER";
    case "chat:access":
      return resource.ownerUserId === userId;
  }
}

export function assertAuthorized(
  membership: WorkspaceMembership | null,
  action: PolicyAction,
  resource: ResourceOwnership,
): void {
  // SEC-02: Non-member or foreign workspace -> 404 Not Found
  if (!membership || membership.workspaceId !== resource.workspaceId) {
    throw new NotFoundError();
  }

  // SEC-03: Another user's private chat -> 404 Not Found
  if (action === "chat:access" && resource.ownerUserId !== membership.userId) {
    throw new NotFoundError();
  }

  if (!canPerform(membership, action, resource)) {
    throw new ForbiddenError();
  }
}
