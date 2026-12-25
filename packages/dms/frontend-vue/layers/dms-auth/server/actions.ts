import {
  isBoolean,
  isObject,
  isString,
} from "../../dms-core/app/utils/type-check";
import type { DmsBackendRequest, DmsServerEvent } from "#dms/server";
import { invalidBody, readJsonObject } from "../../../server/request-body";
import {
  isPersistent,
  persistAccountSession,
  readAccount,
  removeAccount,
  storeAccount,
  type StoredAccount,
} from "./accounts";
import {
  loginOutcome,
  passwordReset,
  type SessionTokens,
  sessionUser,
  tokenPair,
} from "./backend-answers";
import { deviceTokens, rememberDevice } from "./known-device";
import { relayHeaders } from "./oauth";
import {
  forgetAccount,
  isRefusal,
  openAccountSession,
  sessionFrom,
} from "./session";

const PENDING_LOGIN = "dms_pending_login";
/** The step that finishes a login the backend did not open a session for. */
const PENDING_LOGIN_STEPS = {
  "2fa": { path: "/auth/verify-2fa", maxAge: 300 },
  "tenant-assignment": { path: "/auth/establish", maxAge: 900 },
};
/** The DMS's own establish endpoint, which answers the frontend server only. */
const SESSION_HANDOFF_ENDPOINT = "/api/auth/session-handoff";

const BACKEND_API_PATH =
  /^\/api\/[A-Za-z0-9][\w.~-]*(?:\/[A-Za-z0-9][\w.~-]*)*$/;

interface PendingLogin {
  token: string;
  persistent: boolean;
}

function isPendingLogin(value: unknown): value is PendingLogin {
  return (
    isObject(value) &&
    value !== null &&
    isString(value.token) &&
    isBoolean(value.persistent)
  );
}

/**
 * Calls a backend endpoint that opens a session and, unless it asks for
 * another step, writes the session and stores the account. A step left to do
 * keeps the lifetime the login chose.
 */
async function establishWith(
  event: DmsServerEvent,
  endpoint: string,
  payload: DmsBackendRequest["body"],
  persistent = true,
) {
  const outcome = loginOutcome.parse(
    await event.backend(endpoint, {
      method: "POST",
      body: payload,
      headers:
        endpoint === SESSION_HANDOFF_ENDPOINT ? relayHeaders(event) : undefined,
    }),
  );
  if (outcome.kind !== "session") {
    const { answer } = outcome;
    const token =
      outcome.kind === "2fa"
        ? outcome.answer.two_factor_token
        : outcome.answer.tenant_assignment_token;
    event.cookies.writeSealed(
      PENDING_LOGIN,
      { token, persistent },
      PENDING_LOGIN_STEPS[outcome.kind],
    );
    return answer;
  }
  if (event.cookies.readSealed(PENDING_LOGIN, isPendingLogin))
    event.cookies.clear(PENDING_LOGIN, { path: event.url.pathname });
  const { tokens } = outcome;
  rememberDevice(event, tokens.device_token);
  const account = await openAccountSession(
    event,
    sessionFrom(tokens, persistent),
  );
  return { user: tokens.user, account };
}

/**
 * `POST /auth/login`: signs in with a password. Only a login that asked to be
 * kept signed in outlives the browser; any other ends when the browser closes.
 * The backend is told which accounts this browser signed in to before.
 */
export async function login(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  return establishWith(
    event,
    "/api/auth/login",
    { ...input, device_tokens: deviceTokens(event) },
    input.keep_login === true,
  );
}

/**
 * `POST /auth/reset-password`: sets a new password with the emailed code. The
 * browser is then known to the account, and signs in with that password even
 * while strangers spend the account's sign-in tries.
 */
export async function resetPassword(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  const answer = passwordReset.parse(
    await event.backend("/api/auth/reset-password", {
      method: "POST",
      body: input,
    }),
  );
  rememberDevice(event, answer.device_token);
  return { success: true };
}

/** `POST /auth/register`: the signup page itself is `/auth/signup`. */
export async function signup(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  return establishWith(event, "/api/auth/signup", input);
}

/**
 * `POST /auth/verify-2fa`: finishes a login on its 2FA step, with the lifetime
 * the login chose. A challenge that no login of this browser left a choice
 * for, such as the one an OAuth sign-in hands over, keeps the default.
 */
export async function verifyTwoFactor(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  const pending = event.cookies.readSealed(PENDING_LOGIN, isPendingLogin);
  const persistent =
    pending !== undefined && pending.token === input.token
      ? isPersistent(pending)
      : true;
  return establishWith(event, "/api/auth/verify-2fa", input, persistent);
}

/** `POST /auth/request-2fa-email`: relays a JSON object body to the backend, and its answer back. */
export async function requestTwoFactorEmail(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  return event.backend("/api/auth/request-2fa-email", {
    method: "POST",
    body: input,
  });
}

/**
 * Whether a caller-named endpoint is one of the declared ones. The grammar is
 * checked on the caller's value too, so a declaration that was never meant to
 * be a prefix cannot be widened by a traversal or a query string smuggled
 * into the request.
 */
export function isAllowedEstablishEndpoint(
  endpoint: unknown,
  allowed: readonly string[],
): endpoint is string {
  return (
    isString(endpoint) &&
    BACKEND_API_PATH.test(endpoint) &&
    allowed.includes(endpoint)
  );
}

/**
 * `POST /auth/establish`: opens a session from a backend endpoint that mints a
 * token pair, the generic half of `/auth/login`. A module whose own flow ends
 * in an authenticated user (a registration completing, an invitation being
 * redeemed) declares the backend route that finishes it
 * (`authEstablishEndpoints`, or `DMS_AUTH_ESTABLISH_ENDPOINTS`); the browser
 * names it and a payload, and never carries a token. The session lasts as long
 * as the login it completes, or the session it reopens after a credential
 * change, was to last.
 */
export async function establish(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  if (
    !isAllowedEstablishEndpoint(
      input.endpoint,
      event.app.authEstablishEndpoints,
    )
  )
    return Response.json({ error: "Forbidden" }, { status: 403 });
  const replaced =
    input.endpoint === SESSION_HANDOFF_ENDPOINT
      ? event.session.read()
      : event.cookies.readSealed(PENDING_LOGIN, isPendingLogin);
  return establishWith(
    event,
    input.endpoint,
    input.payload ?? {},
    replaced ? isPersistent(replaced) : true,
  );
}

/** `POST /auth/remove-account`: forgets a stored account and signs it out. */
export async function removeStoredAccount(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  await forgetAccount(event, input.accountId);
  return { success: true };
}

/** `POST /auth/switch-tenant`: the same account, in another tenant. */
export async function switchTenant(event: DmsServerEvent) {
  const session = event.session.read();
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  if (!session)
    return Response.json({ message: "Not authenticated" }, { status: 401 });
  if (!input.tenantId)
    return Response.json({ message: "tenantId required" }, { status: 400 });
  const tokens = tokenPair.parse(
    await event.backend("/api/auth/switch-tenant", {
      method: "POST",
      token: session.accessToken,
      body: { refreshToken: session.refreshToken, tenantId: input.tenantId },
    }),
  );
  const user = sessionUser.parse(
    await event.backend("/api/auth/me", { token: tokens.access_token }),
  );
  const switched = sessionFrom({ ...tokens, user }, isPersistent(session));
  persistAccountSession(event, switched, session.accountId);
  return { success: true, user };
}

/** `POST /auth/switch-account`: signs in as another stored account. */
export async function switchAccount(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  const { accountId } = input;
  const account = readAccount(event, accountId);
  if (!account || !isString(accountId))
    return Response.json({ message: "Account expired" }, { status: 401 });
  try {
    const tokens = tokenPair.parse(
      await event.backend("/api/auth/refresh", {
        method: "POST",
        body: { token: account.refreshToken },
      }),
    );
    const user = sessionUser.parse(
      await event.backend("/api/auth/me", { token: tokens.access_token }),
    );
    const session = sessionFrom({ ...tokens, user }, isPersistent(account));
    const descriptor = await openAccountSession(event, session, accountId);
    return { success: true, user, account: descriptor };
  } catch (error) {
    if (isRefusal(error)) removeAccount(event, accountId);
    throw error;
  }
}

/**
 * Keep the tokens a validation refreshed, without changing which account is
 * signed in. Another account only has its own cookie updated. The current one
 * also has the session updated, since a refresh may have rotated the token the
 * session holds; it keeps its user as the backend gave it.
 */
function storeValidatedAccount(
  event: DmsServerEvent,
  account: StoredAccount,
  accountId: string,
  tokens: SessionTokens,
) {
  const current = event.session.read();
  if (current?.accountId === accountId) {
    persistAccountSession(
      event,
      sessionFrom(
        {
          ...tokens,
          user:
            current.user === undefined
              ? undefined
              : sessionUser.parse(current.user),
        },
        isPersistent(current),
      ),
      accountId,
    );
    return;
  }
  const user = {
    _id: account.userId,
    email: account.email,
    name: account.name,
  };
  storeAccount(
    event,
    sessionFrom({ ...tokens, user }, isPersistent(account)),
    accountId,
  );
}

/**
 * `POST /auth/validate-account`: whether a stored account can still sign in,
 * keeping the tokens the check refreshed. `null` when the backend could not
 * tell.
 */
export async function validateAccount(event: DmsServerEvent) {
  const input = await readJsonObject(event);
  if (!input) return invalidBody();
  const { accountId } = input;
  const account = readAccount(event, accountId);
  if (!account || !isString(accountId)) return { valid: false };
  try {
    const tokens = tokenPair.parse(
      await event.backend("/api/auth/refresh", {
        method: "POST",
        body: { token: account.refreshToken },
      }),
    );
    storeValidatedAccount(event, account, accountId, tokens);
    return { valid: true };
  } catch (error) {
    const rejected = isRefusal(error);
    if (rejected) removeAccount(event, accountId);
    return { valid: rejected ? false : null };
  }
}
