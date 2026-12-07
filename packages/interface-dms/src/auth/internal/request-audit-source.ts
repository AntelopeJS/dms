import type { RequestContext } from "@antelopejs/interface-api";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import type { AuditActor, AuditOrigin, AuditSource } from "../../audit-trail";
import { getClientIp } from "../../client-ip";
import {
  type AuditPrincipal,
  auditPrincipal,
} from "../../internal/audit-principal";
import { UserModel } from "../db";
import {
  AGENT_TOKEN_CLAIM,
  type AgentTokenClaim,
  AgentTokenClaimSchema,
} from "./agent-claim";

const USER_AGENT_MAX_LENGTH = 512;
const BEARER = /^Bearer\s+(?<token>\S+)$/i;
const AGENT_CLAIMS = z.object({ [AGENT_TOKEN_CLAIM]: AgentTokenClaimSchema });

/** How the DMS verifies a bearer token's signature: the decoded token, or nothing for one it refuses. */
type BearerVerifier = (token: string) => Promise<object | undefined>;

let verifyBearerToken: BearerVerifier | undefined;

/**
 * Sets how {@link agentClaimOf} verifies a bearer token. The auth interface
 * sets it when it loads: the verifier is one of its interface functions, and
 * this file is imported by the code the auth interface imports.
 *
 * @internal
 */
export function setBearerVerifier(verifier: BearerVerifier): void {
  verifyBearerToken = verifier;
}

/**
 * The agent claim of the request's access token, once the DMS verified the
 * token's signature: a request without one, or with a token that fails it,
 * is the member's own.
 *
 * @throws Error when the auth interface has not loaded
 *
 * @internal
 */
export async function agentClaimOf(
  ctx: RequestContext,
): Promise<AgentTokenClaim | undefined> {
  const header = ctx.rawRequest.headers.authorization;
  const token = header ? BEARER.exec(header)?.groups?.token : undefined;
  if (!token) return undefined;
  if (!verifyBearerToken) {
    throw new Error("The auth interface has not set how to verify a token.");
  }
  const verified = await verifyBearerToken(token);
  return AGENT_CLAIMS.safeParse(verified).data?.[AGENT_TOKEN_CLAIM];
}

/** @internal */
export function agentOriginOf(agent: AgentTokenClaim): AuditOrigin {
  const origin: AuditOrigin = { surface: "mcp" };
  if (agent.client) origin.client = agent.client;
  if (agent.tokenId) origin.tokenId = agent.tokenId;
  return origin;
}

/**
 * The origin of a member's own request: the dashboard, with the client
 * address and browser.
 *
 * @internal
 */
export async function originOf(ctx: RequestContext): Promise<AuditOrigin> {
  const origin: AuditOrigin = { surface: "dashboard" };
  const ip = await getClientIp(ctx);
  if (ip) origin.ip = ip;
  const userAgent = ctx.rawRequest.headers["user-agent"];
  if (userAgent) origin.userAgent = userAgent.slice(0, USER_AGENT_MAX_LENGTH);
  return origin;
}

/** The identity a verified credential binds to a request. */
interface BoundIdentity {
  userId: string;
  tenantId: string;
}

async function actorAndOriginOf(
  ctx: RequestContext,
  identity: BoundIdentity,
): Promise<{ actor: AuditActor; origin: AuditOrigin }> {
  const user = await GetModel(UserModel).get(identity.userId);
  if (!user) {
    return {
      actor: { kind: "system", id: identity.userId, name: identity.userId },
      origin: await originOf(ctx),
    };
  }
  const agent = await agentClaimOf(ctx);
  return {
    actor: { kind: agent ? "agent" : "user", id: user._id, name: user.name },
    origin: agent ? agentOriginOf(agent) : await originOf(ctx),
  };
}

/**
 * The principal of a request whose credential the DMS verified: the writes
 * of its call chain are attributed to the member, or to the member's agent
 * when the token carries the agent claim, read once on the first write.
 *
 * @internal
 */
export function requestAuditPrincipal(
  ctx: RequestContext,
  identity: BoundIdentity,
): AuditPrincipal {
  return auditPrincipal(identity.userId, async (): Promise<AuditSource> => {
    const { actor, origin } = await actorAndOriginOf(ctx, identity);
    return { tenantId: identity.tenantId, actor, origin };
  });
}
