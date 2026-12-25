import { randomUUID } from "node:crypto";
import type { DmsServerEvent, DmsSession } from "#dms/server";
import { sessionUser } from "./backend-answers";
import {
  isBoolean,
  isObject,
  isString,
} from "../../dms-core/app/utils/type-check";

const ACCOUNT_INDEX_COOKIE = "dms_account_index";
const ACCOUNT_COOKIE_PREFIX = "dms_account_";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
const SENT_ACCOUNT_COOKIE = /^dms_account_([0-9a-f]{32})_[^=]*=/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AccountDescriptor {
  accountId: string;
  userId?: string;
  email?: string;
  name?: string;
  activeTenantId?: string;
  persistent: boolean;
}

export interface StoredAccount extends AccountDescriptor {
  refreshToken?: string;
}

type AccountIndex = Record<string, AccountDescriptor>;

/**
 * Whether a session, or a stored account, outlives the browser: only one a
 * login that ticked "keep me signed in" wrote (`persistent: true`).
 */
export function isPersistent(session?: { persistent?: unknown }): boolean {
  return session?.persistent === true;
}

function lifetime(persistent: boolean): number | undefined {
  return persistent ? MAX_AGE_SECONDS : undefined;
}

function accountCookieName(accountId: string): string {
  if (!UUID.test(accountId)) throw new Error("Invalid account id");
  return `${ACCOUNT_COOKIE_PREFIX}${accountId.replaceAll("-", "")}`;
}

function descriptor(session: DmsSession, accountId: string): AccountDescriptor {
  const user = sessionUser.parse(session.user ?? {});
  return {
    accountId,
    userId: user._id ?? user.id,
    email: user.email,
    name: user.name,
    activeTenantId: session.activeTenantId,
    persistent: isPersistent(session),
  };
}

function isOptionalText(value: unknown): value is string | undefined {
  return value === undefined || isString(value);
}

function isAccountDescriptor(value: unknown): value is AccountDescriptor {
  return (
    isObject(value) &&
    value !== null &&
    isString(value.accountId) &&
    isOptionalText(value.userId) &&
    isOptionalText(value.email) &&
    isOptionalText(value.name) &&
    isOptionalText(value.activeTenantId) &&
    isBoolean(value.persistent)
  );
}

function isStoredAccount(value: unknown): value is StoredAccount {
  return (
    isAccountDescriptor(value) &&
    isObject(value) &&
    isOptionalText(value.refreshToken)
  );
}

function isAccountIndex(value: unknown): value is AccountIndex {
  return (
    isObject(value) &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isAccountDescriptor)
  );
}

export function readAccounts(event: DmsServerEvent): AccountIndex {
  return event.cookies.readSealed(ACCOUNT_INDEX_COOKIE, isAccountIndex) ?? {};
}

/**
 * The logical names of the account cookies the browser sent, whichever secret
 * sealed them.
 */
function sentAccountCookies(event: DmsServerEvent): string[] {
  return (event.request.headers.get("cookie") ?? "")
    .split(";")
    .flatMap((pair) => SENT_ACCOUNT_COOKIE.exec(pair.trim())?.[1] ?? [])
    .map((key) => `${ACCOUNT_COOKIE_PREFIX}${key}`);
}

/**
 * Writes the index, and clears every account cookie the browser sent that it
 * does not list. A cookie a previous session secret sealed no longer opens,
 * and `ajs dms dev` draws a new secret on each start: without the clearing,
 * each sign-in after a restart added one to the request headers until the
 * server refused them all with a 431.
 */
function writeAccountIndex(event: DmsServerEvent, accounts: AccountIndex) {
  const persistent = Object.values(accounts).some(isPersistent);
  event.cookies.writeSealed(ACCOUNT_INDEX_COOKIE, accounts, {
    maxAge: lifetime(persistent),
  });
  const listed = new Set(Object.keys(accounts).map(accountCookieName));
  for (const name of sentAccountCookies(event)) {
    if (!listed.has(name)) event.cookies.clear(name);
  }
}

export function readAccount(
  event: DmsServerEvent,
  accountId: Parameters<typeof isString>[0],
): StoredAccount | undefined {
  if (!isString(accountId) || !UUID.test(accountId)) return undefined;
  return event.cookies.readSealed(
    accountCookieName(accountId),
    isStoredAccount,
  );
}

/** The other accounts stored for the user of `session`. */
export function accountsReplacedBy(
  event: DmsServerEvent,
  session: DmsSession,
  accountId?: string,
): StoredAccount[] {
  const { userId } = descriptor(session, "");
  if (!userId) return [];
  return Object.values(readAccounts(event)).flatMap((account) =>
    account.userId === userId && account.accountId !== accountId
      ? (readAccount(event, account.accountId) ?? [])
      : [],
  );
}

export function storeAccount(
  event: DmsServerEvent,
  session: DmsSession,
  accountId?: string,
  replaced: readonly StoredAccount[] = [],
): AccountDescriptor {
  const id = accountId ?? randomUUID();
  const account = descriptor(session, id);
  const kept = Object.entries(readAccounts(event)).filter(
    ([stored]) => !replaced.some((other) => other.accountId === stored),
  );
  writeAccountIndex(event, { ...Object.fromEntries(kept), [id]: account });
  event.cookies.writeSealed(
    accountCookieName(id),
    { refreshToken: session.refreshToken, ...account },
    { maxAge: lifetime(account.persistent) },
  );
  return account;
}

function assertAccountInvariant(session: DmsSession, accountId: string) {
  if (!accountId || session.accountId !== accountId)
    throw new Error("Account session invariant violated");
}

/**
 * Write `session` as the current one, and as one of the stored accounts. The
 * frontend server stamps it with `updatedAt`, which lets the browser tell a
 * page fetched before this write, and restored from its cache, from a
 * current one.
 */
export function persistAccountSession(
  event: DmsServerEvent,
  session: DmsSession,
  accountId?: string,
  replaced?: readonly StoredAccount[],
): AccountDescriptor {
  const id = accountId ?? session.accountId ?? randomUUID();
  session.accountId = id;
  const account = storeAccount(event, session, id, replaced);
  assertAccountInvariant(session, account.accountId);
  event.session.write(session);
  return account;
}

export function removeAccount(
  event: DmsServerEvent,
  accountId: Parameters<typeof readAccount>[1],
) {
  const accounts = Object.fromEntries(
    Object.entries(readAccounts(event)).filter(([id]) => id !== accountId),
  );
  writeAccountIndex(event, accounts);
  if (isString(accountId) && UUID.test(accountId))
    event.cookies.clear(accountCookieName(accountId));
}
