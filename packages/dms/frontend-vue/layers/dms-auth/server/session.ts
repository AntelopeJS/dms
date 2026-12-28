import { createHash } from "node:crypto";
import type { DmsPublicSession, DmsServerEvent, DmsSession } from "#dms/server";
import {
  type AccountDescriptor,
  accountsReplacedBy,
  isPersistent,
  persistAccountSession,
  readAccount,
  removeAccount,
  type StoredAccount,
} from "./accounts";
import {
  type SessionTokens,
  sessionUser,
  storedLanguage,
  tokenPair,
} from "./backend-answers";
import { pageRoutePath } from "../../dms-core/app/utils/pageRoutes";
import { isNumber, isString } from "../../dms-core/app/utils/type-check";
import { invalidBody, readJsonObject } from "../../../server/request-body";

const REFRESH_TTL_MS = 15_000;
const REFUSED = [400, 401, 403];
const REGION_PREFERENCES = pageRoutePath(
  "/settings/user/region",
  "/preferences",
);

interface RefreshFlight {
  promise: Promise<SessionTokens>;
  expiresAt?: number;
}

const refreshes = new Map<string, RefreshFlight>();

/** A thrown value that carries an HTTP status, as a refused backend call does. */
interface StatusError {
  status: number;
}

/** Whether `error` is an object or a function that carries a numeric HTTP `status`. */
function hasStatus(error: unknown): error is StatusError {
  return (
    (typeof error === "object" || typeof error === "function") &&
    error !== null &&
    "status" in error &&
    isNumber(error.status)
  );
}

/** Whether `error` is the backend refusing the session: a 400, 401 or 403. */
export function isRefusal(error: unknown): error is StatusError {
  return hasStatus(error) && REFUSED.includes(error.status);
}

/** What this module reads of an access token's payload. */
interface AccessTokenClaims {
  tenantId: string;
}

function hasTenantId(payload: unknown): payload is AccessTokenClaims {
  return (
    typeof payload === "object" &&
    payload !== null &&
    "tenantId" in payload &&
    isString(payload.tenantId)
  );
}

/**
 * The session a token pair opens.
 *
 * @param result Backend answer carrying the tokens and the user
 * @param persistent Whether the session outlives the browser
 */
export function sessionFrom(
  result: SessionTokens,
  persistent = true,
): DmsSession {
  const payload: unknown = JSON.parse(
    Buffer.from(
      result.access_token.split(".")[1] ?? "",
      "base64url",
    ).toString() || "{}",
  );
  if (payload === null)
    throw new TypeError("The access token carries no claims");
  return {
    user: result.user,
    accessToken: result.access_token,
    refreshToken: result.refresh_token,
    activeTenantId: hasTenantId(payload) ? payload.tenantId : "default",
    persistent,
  };
}

/** What a signed-in session shows the browser; the server adds `updatedAt`. */
export function publicSession(session: DmsSession): DmsPublicSession {
  return {
    user: session.user,
    session: {
      accountId: session.accountId,
      activeTenantId: session.activeTenantId,
    },
  };
}

/**
 * One backend refresh per refresh token at a time: the requests a page fires
 * together after its access token expired share it, rather than spending the
 * rotating refresh token several times over. Kept a while after it settles
 * for the requests that were already on their way.
 */
function singleFlight(
  token: string,
  operation: () => Promise<SessionTokens>,
): Promise<SessionTokens> {
  const now = Date.now();
  for (const [key, entry] of refreshes)
    if (entry.expiresAt && entry.expiresAt <= now) refreshes.delete(key);
  const key = createHash("sha256").update(token).digest("base64url");
  const current = refreshes.get(key);
  if (current) return current.promise;
  const entry: RefreshFlight = { promise: Promise.resolve().then(operation) };
  refreshes.set(key, entry);
  const retain = () => {
    entry.expiresAt = Date.now() + REFRESH_TTL_MS;
    setTimeout(() => {
      if (refreshes.get(key) === entry) refreshes.delete(key);
    }, REFRESH_TTL_MS).unref();
  };
  entry.promise.then(retain, retain);
  return entry.promise;
}

/** The backend refresh of `refreshToken`, shared by the requests that ask together. */
function refreshTokens(
  event: DmsServerEvent,
  refreshToken: string,
  accessToken?: DmsSession["accessToken"],
): Promise<SessionTokens> {
  return singleFlight(refreshToken, async () =>
    tokenPair.parse(
      await event.backend("/api/auth/refresh", {
        method: "POST",
        token: accessToken,
        body: { token: refreshToken },
      }),
    ),
  );
}

/**
 * Revokes the backend session `refreshToken` belongs to. A logout the backend
 * refuses, as it does with an expired access token, is sent once more with a
 * renewed one, so the backend session does not outlive the sign-out.
 */
async function revoke(
  event: DmsServerEvent,
  accessToken: string,
  refreshToken: string,
) {
  const refused = await logout(event, accessToken, refreshToken).then(
    () => false,
    isRefusal,
  );
  if (refused) await revokeRenewed(event, refreshToken, accessToken);
}

function logout(
  event: DmsServerEvent,
  accessToken: string,
  refreshToken: string,
) {
  return event.backend("/api/auth/logout", {
    method: "POST",
    token: accessToken,
    body: { token: refreshToken },
  });
}

/** Revokes the backend session `refreshToken` belongs to, with a renewed access token. */
async function revokeRenewed(
  event: DmsServerEvent,
  refreshToken: string,
  accessToken?: string,
) {
  await refreshTokens(event, refreshToken, accessToken)
    .then((tokens) => logout(event, tokens.access_token, refreshToken))
    .catch(() => {});
}

async function revokeAccount(event: DmsServerEvent, account?: StoredAccount) {
  if (account?.refreshToken) await revokeRenewed(event, account.refreshToken);
}

/**
 * Signs in with `session` and stores its account. An account this browser
 * already stored for the same user is replaced: its backend session ends.
 */
export async function openAccountSession(
  event: DmsServerEvent,
  session: DmsSession,
  accountId?: string,
): Promise<AccountDescriptor> {
  const replaced = accountsReplacedBy(event, session, accountId);
  const account = persistAccountSession(event, session, accountId, replaced);
  await Promise.all(replaced.map((other) => revokeAccount(event, other)));
  return account;
}

/**
 * Forgets a stored account and ends its backend session, unless the browser is
 * signed in with it.
 */
export async function forgetAccount(
  event: DmsServerEvent,
  accountId: Parameters<typeof readAccount>[1],
) {
  const account = readAccount(event, accountId);
  removeAccount(event, accountId);
  if (event.session.read()?.accountId !== accountId)
    await revokeAccount(event, account);
}

/**
 * Signs the browser out of `session`: clears it and forgets its stored
 * account, whose refresh token would otherwise open it again.
 */
function signOut(event: DmsServerEvent, session: DmsSession | undefined) {
  event.session.clear();
  if (session?.accountId) removeAccount(event, session.accountId);
}

/**
 * Renews `session` with its refresh token, writes it and returns it; the rest
 * of the request runs with it. A refused refresh signs the browser out of that
 * account, its stored account included. A refresh that fails otherwise, the
 * backend or its database being unavailable, keeps `session` as it is: the
 * backend still verifies every request made with it, and answers why it
 * cannot.
 * The frontend server calls it when the backend refuses a signed-in page
 * visit, and `POST /api/_auth/session` when the browser asks.
 */
export async function renewSession(
  event: DmsServerEvent,
  session: DmsSession | undefined = event.session.read(),
): Promise<DmsSession | undefined> {
  const refreshToken = session?.refreshToken;
  if (!session || !refreshToken) return undefined;
  try {
    const tokens = await refreshTokens(
      event,
      refreshToken,
      session.accessToken,
    );
    const user = sessionUser.parse(
      await event.backend("/api/auth/me", { token: tokens.access_token }),
    );
    const refreshed = sessionFrom({ ...tokens, user }, isPersistent(session));
    persistAccountSession(event, refreshed, session.accountId);
    event.session.useForRequest(refreshed);
    return refreshed;
  } catch (error) {
    if (!isRefusal(error)) {
      event.session.useForRequest(session);
      return session;
    }
    signOut(event, session);
    event.session.useForRequest(undefined);
    return undefined;
  }
}

/**
 * `POST /api/_auth/user`: confirms the session and reads its user again, then
 * shows it. The session keeps its tokens, so a browser that leaves before the
 * answer still holds the current refresh token. Writing the session restarts
 * the delay before the server confirms it again, so the backend checks here
 * what a renewal checks: that the sign-in is alive and its user still a member
 * of the workspace. A session it refuses is renewed, which signs a removed
 * member out; when the backend cannot answer, the session stays as it is.
 */
export async function rereadUserRoute(event: DmsServerEvent) {
  const session = event.session.read();
  if (!session) return event.session.view();
  try {
    const user = sessionUser.parse(
      await event.backend("/api/auth/member", { token: session.accessToken }),
    );
    const reread = { ...session, user };
    persistAccountSession(event, reread, session.accountId);
    event.session.useForRequest(reread);
  } catch (error) {
    if (isRefusal(error)) await renewSession(event, session);
  }
  return event.session.view();
}

/** `GET /api/_auth/session`: the session as the browser sees it. */
export function readSessionRoute(event: DmsServerEvent) {
  return event.session.view();
}

/** `POST /api/_auth/session`: renews the session, then shows it. */
export async function refreshSessionRoute(event: DmsServerEvent) {
  await renewSession(event);
  return event.session.view();
}

/**
 * `POST /api/_auth/language`: stores the user's language and shows the session
 * that carries it. The answer that says the language is stored also writes it
 * into the session cookie, so a page opened from then on is in that language.
 * The session keeps its tokens: a browser that leaves before the answer still
 * holds the current refresh token.
 */
export async function changeLanguageRoute(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  const session = event.session.read();
  if (!session)
    return Response.json({ message: "Not authenticated" }, { status: 401 });
  const { language } = storedLanguage.parse(
    await event.backend(REGION_PREFERENCES, {
      method: "POST",
      token: session.accessToken,
      body: { language: input.language },
    }),
  );
  const changed = { ...session, user: { ...session.user, language } };
  event.session.write(changed);
  event.session.useForRequest(changed);
  return event.session.view();
}

/** `DELETE /api/_auth/session`: signs out, on the backend too. */
export async function logoutRoute(event: DmsServerEvent) {
  const session = event.session.read();
  if (session?.refreshToken && session.accessToken)
    await revoke(event, session.accessToken, session.refreshToken);
  signOut(event, session);
  return {};
}

/** Any other method on `/api/_auth/session`. */
export function sessionMethodNotAllowed() {
  return Response.json(
    { error: "Method Not Allowed" },
    { status: 405, headers: { allow: "GET, POST, DELETE" } },
  );
}
