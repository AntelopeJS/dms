import { createHash, createHmac, randomUUID } from "node:crypto";
import { IncomingMessage, ServerResponse, type Server } from "node:http";
import { Socket } from "node:net";

import {
  readSealedCookie,
  writeSealedCookie,
} from "@antelopejs/dms-frontend/templates/vue/server/auth/session.mjs";
import type { JsonValue } from "../../layers/dms-core/app/types/json";
import {
  isNull,
  isNumber,
  isObject,
  isString,
} from "../../layers/dms-core/app/utils/type-check";

const RELAY_SECRET = "relay-secret-for-tests-only";
const RENDER_SECRET = "render-secret-for-tests-only";
const ESTABLISH_ENDPOINT = "/api/saas/register/finalize";
const HANDOFF_ENDPOINT = "/api/auth/session-handoff";
const REVOKED_EMAIL = "revoked@example.test";
const EXPIRED_EMAIL = "expired@example.test";
const GONE_EMAIL = "gone@example.test";
const NO_WORKSPACE_EMAIL = "no-workspace@example.test";
const UUID =
  /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/g;

interface BackendCall {
  method: string;
  path: string;
  body: unknown;
  authorization?: string;
  relay?: string;
  forwardedFor?: string;
}

function accessToken(tenantId: string, serial: string): string {
  const payload = Buffer.from(JSON.stringify({ tenantId, serial })).toString(
    "base64url",
  );
  return `header.${payload}.signature`;
}

const USER = {
  _id: "u1",
  email: "ada@example.test",
  name: "Ada",
  language: "fr",
};

interface BackendReply {
  status: number;
  body: unknown;
}

interface BackendBody {
  password?: string;
  email?: string;
  token?: string;
}

/** Answers a test puts in place of the backend's own, by path. */
const answerOverrides = new Map<string, BackendReply>();

function signedIn(
  serial: string,
  refreshToken: string,
  user = USER,
): BackendReply {
  return {
    status: 200,
    body: {
      access_token: accessToken("t1", serial),
      refresh_token: refreshToken,
      user,
    },
  };
}

/** The account of its own that `email` signs in to. */
function userOf(email: string) {
  return { ...USER, _id: `user-of-${email}`, email };
}

/** What the backend answers a login that signs in a known account. */
function knownLoginAnswer(body: BackendBody): BackendReply | undefined {
  if (body.password === "wrong")
    return { status: 401, body: { message: "error.auth.invalid_credentials" } };
  if (body.email === "2fa@example.test")
    return {
      status: 200,
      body: {
        requires_2fa: true,
        two_factor_token: "challenge-1",
        methods: ["totp"],
      },
    };
  if (body.email === NO_WORKSPACE_EMAIL)
    return {
      status: 200,
      body: {
        requires_tenant_assignment: true,
        tenant_assignment_token: "assignment-1",
      },
    };
  if (body.email === REVOKED_EMAIL)
    return signedIn("login", "revoked", userOf(REVOKED_EMAIL));
  if (body.email === EXPIRED_EMAIL)
    return signedIn("expired", "refresh-1", userOf(EXPIRED_EMAIL));
  if (body.email === GONE_EMAIL)
    return signedIn("expired", "revoked-gone", userOf(GONE_EMAIL));
  return undefined;
}

/** What the backend answers each path with. */
function backendAnswer(
  path: string,
  body: BackendBody,
  authorization?: string,
): BackendReply {
  const override = answerOverrides.get(path);
  if (override) return override;
  const login = path === "/api/auth/login" ? knownLoginAnswer(body) : undefined;
  if (login) return login;
  if (
    path === "/api/auth/logout" &&
    authorization === `Bearer ${accessToken("t1", "expired")}`
  )
    return {
      status: 401,
      body: { message: "$dms.refusals.auth.invalid_session_token" },
    };
  if (
    [
      "/api/auth/login",
      "/api/auth/signup",
      "/api/auth/verify-2fa",
      ESTABLISH_ENDPOINT,
      HANDOFF_ENDPOINT,
      "/api/auth/oauth/github/callback",
    ].includes(path)
  )
    return {
      status: 200,
      body: {
        access_token: accessToken("t1", "login"),
        refresh_token: "refresh-1",
        user: USER,
      },
    };
  if (path === "/api/auth/refresh" && body.token?.startsWith("revoked"))
    return { status: 401, body: { message: "error.auth.invalid_token" } };
  if (path === "/api/auth/refresh" || path === "/api/auth/switch-tenant")
    return {
      status: 200,
      body: {
        access_token: accessToken("t2", path),
        refresh_token: "refresh-2",
      },
    };
  if (path === "/api/auth/me" || path === "/api/auth/member")
    return { status: 200, body: USER };
  if (path === "/api/auth/oauth/github/authorize-url")
    return {
      status: 200,
      body: {
        state: "state-1",
        authorizeUrl: "https://github.example/authorize",
      },
    };
  return { status: 200, body: { ok: true } };
}

const calls: BackendCall[] = [];

function isBackendBody(value: unknown): value is BackendBody {
  return (
    isObject(value) &&
    !isNull(value) &&
    [value.password, value.email, value.token].every(
      (field) => field === undefined || isString(field),
    )
  );
}

function readBody(request: IncomingMessage): Promise<BackendBody> {
  return new Promise((settle) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      const body: unknown = text ? JSON.parse(text) : {};
      settle(isBackendBody(body) ? body : {});
    });
  });
}

async function listen(server: Server): Promise<string> {
  await new Promise<void>((settle) => server.listen(0, "127.0.0.1", settle));
  const address = server.address();
  if (!address || isString(address)) throw new Error("no address");
  return `http://127.0.0.1:${address.port}`;
}

function close(server: Server): Promise<void> {
  return new Promise((settle) => {
    server.closeAllConnections();
    server.close(() => settle());
  });
}

export interface Answer {
  status: number;
  location: string | null;
  body: unknown;
  cookies: { name: string; attributes: string; value: unknown }[];
  calls: BackendCall[];
}

function isAnswer(value: unknown): value is Answer {
  return (
    isObject(value) &&
    !isNull(value) &&
    isNumber(value.status) &&
    (isNull(value.location) || isString(value.location)) &&
    Array.isArray(value.cookies) &&
    Array.isArray(value.calls) &&
    "body" in value
  );
}

function normalized(value: Answer): Answer {
  const normal: unknown = JSON.parse(
    JSON.stringify(value)
      .replaceAll(UUID, "<account>")
      .replaceAll(/"updatedAt":\d+/g, '"updatedAt":"<stamp>"')
      .replaceAll(/"expiresAt":\d+/g, '"expiresAt":"<time>"'),
  );
  if (!isAnswer(normal)) throw new Error("the normalised answer is no answer");
  return normal;
}

/** A Set-Cookie header, its sealed value decoded. */
function decodedCookie(header: string) {
  const [pair, ...attributes] = header.split("; ");
  const separator = pair.indexOf("=");
  const scopedName = pair.slice(0, separator);
  const name = scopedName.replace(/_[0-9a-f]{12}$/, "");
  const raw = pair.slice(separator + 1);
  const request = new IncomingMessage(new Socket());
  request.headers.cookie = pair;
  const value = raw ? readSealedCookie(request, name) : "";
  return { name: scopedName, attributes: attributes.join("; "), value };
}

async function ask(
  base: string,
  path: string,
  init: {
    method?: string;
    body?: unknown;
    /** A body already written as JSON text, sent as it is in place of `body`. */
    rawBody?: string;
    cookie?: string;
    origin?: boolean;
    headers?: Record<string, string>;
  } = {},
): Promise<Answer> {
  calls.length = 0;
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.origin !== false) headers.set("origin", base);
  const body =
    init.rawBody ??
    (init.body === undefined ? undefined : JSON.stringify(init.body));
  if (body !== undefined) headers.set("content-type", "application/json");
  const response = await fetch(`${base}${path}`, {
    method: init.method ?? "POST",
    headers,
    body,
    redirect: "manual",
  });
  const text = await response.text();
  return normalized({
    status: response.status,
    location: response.headers.get("location"),
    body: text ? JSON.parse(text) : null,
    cookies: response.headers.getSetCookie().map(decodedCookie),
    calls: calls.map((call) => ({ ...call })),
  });
}

/** The cookies a browser keeps from an answer, as a Cookie header. */
async function cookiesOf(
  base: string,
  path: string,
  init: Parameters<typeof ask>[2],
): Promise<string> {
  const headers = new Headers({
    origin: base,
    "content-type": "application/json",
  });
  if (init?.cookie) headers.set("cookie", init.cookie);
  const response = await fetch(`${base}${path}`, {
    method: init?.method ?? "POST",
    headers,
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    redirect: "manual",
  });
  await response.arrayBuffer();
  return response.headers
    .getSetCookie()
    .map((header) => header.split(";", 1)[0])
    .filter((pair) => !pair.endsWith("="))
    .join("; ");
}

/** The Cookie header pair a browser would send for a sealed cookie of `value`. */
function sealedCookie(name: string, value: JsonValue | undefined): string {
  const response = new ServerResponse(new IncomingMessage(new Socket()));
  writeSealedCookie(response, name, value, undefined);
  const header = response.getHeader("set-cookie");
  const cookie = Array.isArray(header) ? header[0] : header;
  if (!isString(cookie)) throw new Error("no cookie was written");
  return cookie.split(";", 1)[0];
}

/** A token of the render service: bound to `body`, or to none, as an older backend signs it. */
function renderToken(body?: string): string {
  const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString(
    "base64url",
  );
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      namespace: "html-render-service",
      purpose: "html-render",
      aud: "dms-frontend",
      jti: randomUUID(),
      iat: now,
      exp: now + 300,
      ...(body !== undefined && {
        bodyHash: createHash("sha256").update(body).digest("base64url"),
      }),
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", RENDER_SECRET)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

export {
  signedIn,
  RELAY_SECRET,
  RENDER_SECRET,
  ESTABLISH_ENDPOINT,
  HANDOFF_ENDPOINT,
  REVOKED_EMAIL,
  EXPIRED_EMAIL,
  GONE_EMAIL,
  NO_WORKSPACE_EMAIL,
  USER,
  answerOverrides,
  backendAnswer,
  calls,
  readBody,
  listen,
  close,
  ask,
  cookiesOf,
  renderToken,
  sealedCookie,
};
