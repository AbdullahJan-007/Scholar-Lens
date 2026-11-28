import { createHash } from "node:crypto";

export function sha256Hex(data: Buffer | Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function hashIdentifier(value: string): string {
  return sha256Hex(value).slice(0, 16);
}
