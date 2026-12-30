import { GetModel } from "@antelopejs/interface-database-decorators";
import { validateRefreshToken } from "@antelopejs/interface-dms/auth";
import { SessionModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { UserNotificationsModel } from "../../db";
import type { SessionHandoff } from "../../pages/account";
import type { AuthController } from "../../routes";
import { deriveOAuthRelaySecret } from "../../routes/oauth";
import { seedUserInvite } from "./fixtures";
import { createClient } from "./http";
import { type BodyResponse, parseBody } from "./parse-body";

const DEFAULT_PASSWORD = "TestPassw0rd!";
const DEFAULT_NAME = "Test User";
const DEFAULT_LANG = "en";
const WELCOME_WAIT_MS = 5 * 1000;
const WELCOME_POLL_MS = 20;
const WELCOME_TITLE = "$dms.notifications.messages.welcome.";
const PAST_GRACE_MS = 60_000;

/** Body of a token-issuing auth route, as the route returns it. */
export type AuthResponse = Awaited<ReturnType<AuthController["signup"]>>;

type LoginResponse = Awaited<ReturnType<AuthController["login"]>>;

const UserBody = z.object({ _id: z.string(), email: z.string() }).partial();

const AuthBody = z.object({
  token_type: z.string(),
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string(),
  user: UserBody.optional(),
  device_token: z.string().optional(),
}) satisfies z.ZodType<AuthResponse>;

const TwoFactorRequiredBody = z.object({
  requires_2fa: z.literal(true),
  two_factor_token: z.string(),
  methods: z.array(z.string()),
});

const TenantAssignmentRequiredBody = z.object({
  requires_tenant_assignment: z.literal(true),
  tenant_assignment_token: z.string(),
  user: UserBody,
});

const LoginBody = z.union([
  AuthBody,
  TwoFactorRequiredBody,
  TenantAssignmentRequiredBody,
]) satisfies z.ZodType<LoginResponse>;

/** Parses the body of a route that answers with a session (signup, session handoff). */
export function parseAuthBody(response: BodyResponse): AuthResponse {
  return parseBody(AuthBody, response);
}

/** Trades `handoff` for a session as the frontend server does, with the secret only it holds. */
export function redeemSessionHandoff({ endpoint, payload }: SessionHandoff) {
  return createClient().post(endpoint, payload, {
    headers: { "x-dms-oauth-relay": deriveOAuthRelaySecret() },
  });
}

export interface RegisteredUser {
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string;
  userId: string;
}

export interface SignupOptions {
  email?: string;
  password?: string;
  name?: string;
  lang?: string;
  owner?: boolean;
  roles_ids?: string[];
}

function randomEmail(): string {
  return `test-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}@test.local`;
}

export async function registerUser(
  options: SignupOptions = {},
): Promise<RegisteredUser> {
  const email = options.email ?? randomEmail();
  const password = options.password ?? DEFAULT_PASSWORD;

  const invite = await seedUserInvite({
    email,
    owner: options.owner,
    roles_ids: options.roles_ids,
  });

  const client = createClient();
  const response = await client.post("/api/auth/signup", {
    name: options.name ?? DEFAULT_NAME,
    email,
    password,
    lang: options.lang ?? DEFAULT_LANG,
    token: invite.token,
  });

  if (response.status >= 400) {
    throw new Error(
      `Signup failed [${response.status}]: ${JSON.stringify(response.data)}`,
    );
  }

  const body = parseAuthBody(response);
  const userId = body.user?._id;
  if (!userId) throw new Error("Signup response carries no user id");
  return {
    email,
    password,
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    userId,
  };
}

/**
 * Waits until the welcome notification of `userId` is stored. Sign-up sends it
 * without waiting, so a snapshot taken before it lands would miss it, and a
 * mark-all-read before it lands leaves it unread.
 */
export async function welcomeStored(userId: string): Promise<void> {
  const deadline = Date.now() + WELCOME_WAIT_MS;
  while (Date.now() < deadline) {
    const notifications = await GetModel(UserNotificationsModel).getByUserId(
      userId,
    );
    if (notifications.some(({ title }) => title.startsWith(WELCOME_TITLE))) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, WELCOME_POLL_MS));
  }
  expect.fail(`no welcome notification within ${WELCOME_WAIT_MS} ms`);
}

export async function loginUser(
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const client = createClient();
  const response = await client.post("/api/auth/login", { email, password });

  if (response.status >= 400) {
    throw new Error(
      `Login failed [${response.status}]: ${JSON.stringify(response.data)}`,
    );
  }

  const body = parseBody(LoginBody, response);
  if (!("access_token" in body)) {
    throw new Error(
      `Login did not open a session (two-factor or tenant assignment required): ${JSON.stringify(response.data)}`,
    );
  }
  return { accessToken: body.access_token, refreshToken: body.refresh_token };
}

export function authorizedClient(token: string): AxiosInstance {
  const client = createClient();
  client.defaults.headers.common.Authorization = `Bearer ${token}`;
  return client;
}

export async function ownerClient(): Promise<AxiosInstance> {
  return authorizedClient((await registerUser({ owner: true })).accessToken);
}

export async function registerMemberHolding(
  permissions: string[],
): Promise<RegisteredUser> {
  const [roleId] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
    name: `Holds ${permissions.join(", ") || "nothing"}`,
    permissions,
  });
  return registerUser({ roles_ids: [roleId] });
}

export async function memberHolding(
  permissions: string[],
): Promise<AxiosInstance> {
  return authorizedClient(
    (await registerMemberHolding(permissions)).accessToken,
  );
}

export async function meStatus(accessToken: string): Promise<number> {
  return (await authorizedClient(accessToken).get("/api/auth/me")).status;
}

export async function refreshStatus(refreshToken: string): Promise<number> {
  const response = await createClient().post("/api/auth/refresh", {
    token: refreshToken,
  });
  return response.status;
}

/** Moves the session's last rotation out of the grace window. */
export async function endGrace(refreshToken: string): Promise<void> {
  const { sessionId } = await validateRefreshToken(refreshToken);
  if (!sessionId) throw new Error("The refresh token names no session");
  await GetModel(SessionModel).update(sessionId, {
    refreshTokenRotatedAt: new Date(Date.now() - PAST_GRACE_MS),
  });
}
