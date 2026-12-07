import { setTimeout as sleep } from "node:timers/promises";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { MemberAiCredential } from "@antelopejs/interface-dms/ai";
import { MemberAiCredentialModel } from "../../../db";
import { refreshTokens } from "./codex-oauth";
import { encryptPayload } from "./crypto";
import {
  type CodexPayload,
  type OpenedCredential,
  CodexPayloadSchema,
  openCredential,
} from "./payloads";

/** How long a refused refresh waits for another replica's stored tokens before it unlinks the member. */
const REVOKE_GRACE_MS = 2000;

const REFRESH_WINDOW_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 3;

const model = () => GetModel(MemberAiCredentialModel);
const refreshing = new Map<string, Promise<MemberAiCredential | undefined>>();

function codexCredential(tokens: CodexPayload): MemberAiCredential {
  return {
    provider: "codex",
    accessToken: tokens.accessToken,
    expiresAt: tokens.expiresAt,
    accountId: tokens.accountId,
  };
}

function claudeOrCodex(opened: OpenedCredential): MemberAiCredential {
  return opened.provider === "claude"
    ? { provider: "claude", kind: opened.kind, secret: opened.secret }
    : codexCredential(opened.tokens);
}

/**
 * Waits before an unlink, so a replica that refreshed with the same token a
 * moment earlier stores its tokens first and the unlink sees them.
 */
async function afterGrace<T>(read: () => Promise<T>): Promise<T> {
  await sleep(REVOKE_GRACE_MS);
  return read();
}

async function readOnce(
  userId: string,
  fetchImpl: typeof fetch,
  attempt: number,
): Promise<MemberAiCredential | undefined> {
  const row = await model().find(userId);
  const opened = openCredential(row);
  if (row === undefined || opened === undefined) return undefined;
  if (
    opened.provider === "claude" ||
    opened.tokens.expiresAt - Date.now() > REFRESH_WINDOW_MS
  ) {
    return claudeOrCodex(opened);
  }
  const outcome = await refreshTokens(fetchImpl, opened.tokens);
  if (outcome.status === "failed") {
    if (opened.tokens.expiresAt > Date.now()) return claudeOrCodex(opened);
    throw new Error("The Codex access token could not be refreshed.");
  }
  if (outcome.status === "refreshed") {
    const stored = await model().compareAndSet(row, {
      payload: encryptPayload(CodexPayloadSchema, outcome.tokens),
    });
    if (stored) return codexCredential(outcome.tokens);
  } else if (
    (await afterGrace(() => model().find(userId)))?.revision === row.revision
  ) {
    await model().delete(userId);
    return undefined;
  }
  return attempt + 1 < MAX_ATTEMPTS
    ? readOnce(userId, fetchImpl, attempt + 1)
    : undefined;
}

/**
 * The member's credential, decrypted. A Codex access token that expires within
 * five minutes is refreshed first and the new tokens stored, one refresh at a
 * time per member in this process; when another writer stored tokens first,
 * theirs are used. A refresh the endpoint refuses with 400 or 401 unlinks the
 * member, who must sign in again.
 *
 * @throws Error when the refresh fails for another reason and the access token has expired
 */
export function readMemberAiCredential(
  userId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<MemberAiCredential | undefined> {
  const running = refreshing.get(userId);
  if (running !== undefined) return running;
  const next = readOnce(userId, fetchImpl, 0).finally(() => {
    refreshing.delete(userId);
  });
  refreshing.set(userId, next);
  return next;
}
