import { timingSafeEqual } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { MemberAiCredentialModel } from "../../../db";
import {
  authorizationUrl,
  createAuthorization,
  exchangeCode,
} from "./codex-oauth";
import { encryptPayload } from "./crypto";
import { AiCredentialRefusal } from "./errors";
import {
  ClaudePayloadSchema,
  CodexPayloadSchema,
  openCredential,
  openPending,
  PendingPayloadSchema,
} from "./payloads";

const SIGN_IN_TTL_MS = 10 * 60 * 1000;
/** How long a sign-in in progress must still live to be handed out again instead of a new one. */
const SIGN_IN_REUSE_MS = 5 * 60 * 1000;
const MAX_WRITE_ATTEMPTS = 3;
const CLAUDE_PREFIXES = {
  "oauth-token": "sk-ant-oat",
  "api-key": "sk-ant-api",
} as const;

const model = () => GetModel(MemberAiCredentialModel);

/** What the member's linked subscription is, without its secret. */
export interface MemberAiSubscription {
  provider: "claude" | "codex";
  kind: "oauth-token" | "api-key" | "chatgpt";
  linkedAt: Date;
}

/** The member's linked subscription, or `undefined` when they linked none or it no longer decrypts. */
export async function memberAiSubscription(
  userId: string,
): Promise<MemberAiSubscription | undefined> {
  const row = await model().find(userId);
  const credential = openCredential(row);
  if (credential === undefined || row?.kind === undefined) return undefined;
  return {
    provider: credential.provider,
    kind: row.kind,
    linkedAt: row.linkedAt ?? row.updatedAt,
  };
}

/**
 * Stores the member's Claude credential, replacing any they linked, Codex
 * included.
 *
 * @throws AiCredentialRefusal when the secret does not start as its kind's does
 */
export async function linkClaude(
  userId: string,
  kind: "oauth-token" | "api-key",
  secret: string,
): Promise<void> {
  const trimmed = secret.trim();
  if (!trimmed.startsWith(CLAUDE_PREFIXES[kind])) {
    throw new AiCredentialRefusal(
      "invalid-secret",
      `A Claude ${kind} starts with ${CLAUDE_PREFIXES[kind]}.`,
    );
  }
  await model().save(userId, {
    provider: "claude",
    kind,
    payload: encryptPayload(ClaudePayloadSchema, { secret: trimmed }),
    linkedAt: new Date(),
  });
}

/**
 * Begins the member's ChatGPT sign-in, or hands out the one in progress while
 * it has five minutes left, so a page that asks again does not invalidate the
 * address the member already opened. The verifier and the state stay in the
 * database for ten minutes, so another replica can finish it; a credential
 * the member already linked stays until the sign-in finishes.
 *
 * @returns The address the member opens to sign in
 */
export async function startCodexSignIn(
  userId: string,
): Promise<{ url: string }> {
  const current = await model().find(userId);
  const live = openPending(current);
  if (
    live !== undefined &&
    (current?.pendingExpiresAt?.getTime() ?? 0) - Date.now() > SIGN_IN_REUSE_MS
  ) {
    return { url: authorizationUrl(live.state, live.verifier) };
  }
  const { url, state, verifier } = createAuthorization();
  const pending = {
    pending: encryptPayload(PendingPayloadSchema, { state, verifier }),
    pendingExpiresAt: new Date(Date.now() + SIGN_IN_TTL_MS),
  };
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const existing = await model().find(userId);
    if (existing === undefined) {
      await model().save(userId, pending);
      return { url };
    }
    if (await model().compareAndSet(existing, pending)) return { url };
  }
  throw new Error(
    "The sign-in could not be stored: the credential kept changing.",
  );
}

function sameState(expected: string, given: string | null): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(given ?? "");
  return a.length === b.length && timingSafeEqual(a, b);
}

function callbackOf(pastedUrl: string): URL {
  try {
    return new URL(pastedUrl.trim());
  } catch {
    throw new AiCredentialRefusal(
      "invalid-url",
      "Paste the whole address of the page that failed to load.",
    );
  }
}

/**
 * Finishes the member's ChatGPT sign-in from the address their browser failed
 * to load, and stores the tokens in place of any credential they linked.
 *
 * @throws AiCredentialRefusal on a bad address, a sign-in that was not begun
 * or expired, a wrong state, or a failed exchange
 */
export async function finishCodexSignIn(
  userId: string,
  pastedUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const callback = callbackOf(pastedUrl);
  const code = callback.searchParams.get("code");
  if (code === null) {
    throw new AiCredentialRefusal(
      "invalid-url",
      "The address has no sign-in code. Sign in again.",
    );
  }
  const row = await model().find(userId);
  const pending = openPending(row);
  if (pending === undefined) {
    throw new AiCredentialRefusal("no-sign-in", "Start the sign-in first.");
  }
  if ((row?.pendingExpiresAt?.getTime() ?? 0) < Date.now()) {
    throw new AiCredentialRefusal(
      "sign-in-expired",
      "The sign-in took too long. Start it again.",
    );
  }
  if (!sameState(pending.state, callback.searchParams.get("state"))) {
    throw new AiCredentialRefusal(
      "state-mismatch",
      "The address belongs to another sign-in. Start it again.",
    );
  }
  const tokens = await exchangeCode(fetchImpl, code, pending.verifier);
  await model().save(userId, {
    provider: "codex",
    kind: "chatgpt",
    payload: encryptPayload(CodexPayloadSchema, tokens),
    linkedAt: new Date(),
  });
}

/** Deletes the member's credential and any sign-in in progress; whether they had linked one. */
export async function unlinkMemberAi(userId: string): Promise<boolean> {
  const linked = openCredential(await model().find(userId)) !== undefined;
  await model().delete(userId);
  return linked;
}
