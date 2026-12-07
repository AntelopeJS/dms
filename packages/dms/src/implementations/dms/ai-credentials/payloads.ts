import { z } from "zod";
import type { MemberAiCredential as MemberAiCredentialRow } from "../../../db";
import { decryptPayload } from "./crypto";

export const ClaudePayloadSchema = z.object({ secret: z.string().min(1) });

export const CodexPayloadSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  idToken: z.string().optional(),
  expiresAt: z.number(),
  accountId: z.string().optional(),
});

export const PendingPayloadSchema = z.object({
  state: z.string().min(1),
  verifier: z.string().min(1),
});

/** The tokens a Codex sign-in stores. */
export type CodexPayload = z.infer<typeof CodexPayloadSchema>;

/** The state and PKCE verifier of a Codex sign-in in progress. */
export type PendingPayload = z.infer<typeof PendingPayloadSchema>;

/** A stored credential, decrypted and checked against its provider's shape. */
export type OpenedCredential =
  | { provider: "claude"; kind: "oauth-token" | "api-key"; secret: string }
  | { provider: "codex"; tokens: CodexPayload };

/**
 * The row's credential, or `undefined` when it holds none, or its payload
 * does not decrypt (the `auth.jwtSecret` changed) or does not fit its
 * provider.
 */
export function openCredential(
  row: MemberAiCredentialRow | undefined,
): OpenedCredential | undefined {
  if (row?.payload === undefined) return undefined;
  if (row.provider === "codex") {
    const tokens = decryptPayload(row.payload, CodexPayloadSchema);
    return tokens && { provider: "codex", tokens };
  }
  const claude = decryptPayload(row.payload, ClaudePayloadSchema);
  if (!claude) return undefined;
  if (row.kind !== "oauth-token" && row.kind !== "api-key") return undefined;
  return { provider: "claude", kind: row.kind, secret: claude.secret };
}

/** The sign-in in progress of the row, or `undefined` when none is, or its payload does not decrypt. */
export function openPending(
  row: MemberAiCredentialRow | undefined,
): PendingPayload | undefined {
  if (row?.pending === undefined) return undefined;
  return decryptPayload(row.pending, PendingPayloadSchema);
}
