import { z } from "zod";

/**
 * The access-token claim that marks a request an agent makes for a member
 * through `/dms/mcp`. The DMS signs it into the token it mints for the
 * member's data tools; a browser's token never carries it, and a token
 * altered to carry it fails its signature.
 *
 * @internal
 */
export const AGENT_TOKEN_CLAIM = "agent";

/**
 * What the agent claim names: the member token the agent acts with and the
 * client it was issued to.
 *
 * @internal
 */
export const AgentTokenClaimSchema = z.object({
  tokenId: z.string().optional(),
  client: z.string().optional(),
});

/** @internal */
export type AgentTokenClaim = z.infer<typeof AgentTokenClaimSchema>;
