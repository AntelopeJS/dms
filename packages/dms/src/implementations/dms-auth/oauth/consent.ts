import { createHash, randomBytes } from "node:crypto";
import { HTTPResult } from "@antelopejs/interface-api";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import { OAuthAuthorizationModel, OAuthClientModel } from "../../../db/models";
import type { OAuthAuthorization } from "../../../db/tables";
import { mayGrantWrite } from "../agent-connections";
import { authorizationResponseUrl } from "./authorize";
import { clientIdHostOf } from "./client-id-url";
import { redirectHostOf } from "./redirect-uri";

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const MS_PER_MINUTE = 60 * 1000;
/** How long an authorization code lives once the member approved. */
export const AUTHORIZATION_CODE_TTL_MS = 2 * MS_PER_MINUTE;
const CODE_SECRET_BYTES = 32;
export const CODE_SEPARATOR = ".";

const REQUEST_GONE = "$page.settings.agent_consent.error.gone";
const NOT_A_MEMBER = "$page.settings.agent_consent.error.not_a_member";
const WRITE_NOT_HELD = "$page.settings.agent_consent.error.write_not_held";

/** A workspace the member may connect the agent to. */
export interface ConsentWorkspace {
  tenantId: string;
  name: string;
  /** Whether the member holds the write permission there, so `read-write` is offered. */
  mayWrite: boolean;
}

/** What the consent page shows the member about one authorization request. */
export interface ConsentRequest {
  clientName: string;
  /** The DMS never verifies what a client says about itself. */
  verified: false;
  /**
   * The host of the `client_id` URL of a client read from a metadata
   * document, which the DMS fetched the document from. Absent for a
   * registered client.
   */
  clientIdHost?: string;
  /** Where the member is sent back to once they answer: a host, or `scheme://authority` for an app's own scheme. */
  redirectHost: string;
  requestedScope: MemberTokenScope;
  workspaces: ConsentWorkspace[];
}

/** The member's answer: the workspace and the scope they grant. */
export interface ConsentApproval {
  tenantId: string;
  scope: MemberTokenScope;
}

/** Where the browser goes once the member answered. */
export interface ConsentAnswer {
  redirectTo: string;
}

export function codeHashOf(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

async function pendingRequest(
  requestId: string,
  now: Date,
): Promise<OAuthAuthorization> {
  const request = await GetModel(OAuthAuthorizationModel).get(requestId);
  if (
    !request ||
    request.answered ||
    request.expiresAt.getTime() <= now.getTime()
  ) {
    throw new HTTPResult(HTTP_NOT_FOUND, REQUEST_GONE);
  }
  return request;
}

async function workspacesOf(user: User): Promise<ConsentWorkspace[]> {
  const memberships = await GetModel(
    TenantMemberModel,
    CROSS_INSTANCE,
  ).listByUserWithTenantIds(String(user._id));
  const tenantIds = memberships.map(({ tenantId }) => tenantId);
  const tenants = await GetModel(TenantModel).getMany(tenantIds);
  const names = new Map(tenants.map((tenant) => [tenant._id, tenant.name]));
  return Promise.all(
    tenantIds.map(async (tenantId) => ({
      tenantId,
      name: names.get(tenantId) ?? tenantId,
      mayWrite: await mayGrantWrite(user, tenantId),
    })),
  );
}

/**
 * The authorization request as the consent page shows it to `user`: the
 * client's name as it registered it, unverified, where the answer goes, and
 * the workspaces `user` is a member of.
 *
 * @throws HTTPResult(404) when the request is unknown, expired or answered
 */
export async function loadConsentRequest(
  requestId: string,
  user: User,
  now = new Date(),
): Promise<ConsentRequest> {
  const request = await pendingRequest(requestId, now);
  const client = await GetModel(OAuthClientModel).get(request.clientId);
  if (!client) throw new HTTPResult(HTTP_NOT_FOUND, REQUEST_GONE);
  const consent: ConsentRequest = {
    clientName: client.clientName,
    verified: false,
    redirectHost: redirectHostOf(request.redirectUri),
    requestedScope: request.requestedScope,
    workspaces: await workspacesOf(user),
  };
  const clientIdHost = clientIdHostOf(request.clientId);
  if (clientIdHost !== undefined) consent.clientIdHost = clientIdHost;
  return consent;
}

/**
 * Approves the request as `user`, in a workspace they are a member of, at a
 * scope they may grant there, and answers where the browser takes the code.
 *
 * @throws HTTPResult(404) when the request is unknown, expired or answered
 * @throws HTTPResult(403) when `user` is not a member of the workspace, or
 * asks for `read-write` without the write permission there
 */
export async function approveConsent(
  requestId: string,
  user: User,
  approval: ConsentApproval,
  now = new Date(),
): Promise<ConsentAnswer> {
  const request = await pendingRequest(requestId, now);
  const member = await GetModel(TenantMemberModel, approval.tenantId).getByUser(
    String(user._id),
  );
  if (!member) throw new HTTPResult(HTTP_FORBIDDEN, NOT_A_MEMBER);
  if (
    approval.scope === "read-write" &&
    !(await mayGrantWrite(user, approval.tenantId))
  ) {
    throw new HTTPResult(HTTP_FORBIDDEN, WRITE_NOT_HELD);
  }
  const code = `${requestId}${CODE_SEPARATOR}${randomBytes(CODE_SECRET_BYTES).toString("base64url")}`;
  const answered = await GetModel(OAuthAuthorizationModel).answer(requestId, {
    userId: String(user._id),
    tenantId: approval.tenantId,
    scope: approval.scope,
    codeHash: codeHashOf(code),
    expiresAt: new Date(now.getTime() + AUTHORIZATION_CODE_TTL_MS),
  });
  if (!answered) throw new HTTPResult(HTTP_NOT_FOUND, REQUEST_GONE);
  return { redirectTo: authorizationResponseUrl(request, { code }) };
}

/**
 * Denies the request: it is forgotten, and the client is told
 * `access_denied`.
 *
 * @throws HTTPResult(404) when the request is unknown, expired or answered
 */
export async function denyConsent(
  requestId: string,
  now = new Date(),
): Promise<ConsentAnswer> {
  const request = await pendingRequest(requestId, now);
  await GetModel(OAuthAuthorizationModel).delete(requestId);
  return {
    redirectTo: authorizationResponseUrl(request, {
      error: "access_denied",
      error_description: "The member denied the request",
    }),
  };
}
