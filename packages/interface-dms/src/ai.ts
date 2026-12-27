import {
  GetResponsibleModule,
  InterfaceFunction,
} from "@antelopejs/interface-core";

/**
 * What an AI agent reads of the DMS's data through `/dms/mcp` (the "Read"
 * capability): nothing, the structure only (the counts and a computed result go
 * to the user, never to the agent), or the rows minus the fields hidden from
 * AI.
 */
export type AiReadMode = false | "structure" | "data";

/**
 * Whose AI subscription the dashboard assistant runs on: each member's own
 * Claude or Codex, or the server's provider and credential.
 */
export type AiSubscription = "member" | "server";

/** The DMS's AI configuration, defaults applied, as it holds for this run. */
export interface AiConfig {
  /**
   * The Read capability. `false` in production turns the member side of
   * `/dms/mcp` off. In development it is never `false`: a configuration that
   * says so reads as `"data"`.
   */
  analyst: AiReadMode;
  /** The Act capability: agents run dashboard actions, each approved by its member. */
  actions: boolean;
  /** Always `"server"` in development, whatever the configuration says. */
  subscription: AiSubscription;
}

/**
 * A member's own AI credential, decrypted. A Codex one holds a ChatGPT access
 * token, which the DMS refreshes first when it expires within five minutes.
 */
export type MemberAiCredential =
  | {
      provider: "claude";
      /** `oauth-token` is a `claude setup-token` token, `api-key` an Anthropic API key. */
      kind: "oauth-token" | "api-key";
      secret: string;
    }
  | {
      provider: "codex";
      accessToken: string;
      /** When the access token expires, in milliseconds since the epoch. */
      expiresAt: number;
      /** The ChatGPT account the token acts in, as Codex sends it. */
      accountId?: string;
    };

/** The provider of a member's linked subscription. */
export type MemberAiProvider = MemberAiCredential["provider"];

/**
 * What one member may do through an AI agent in one workspace: each
 * capability as the configuration allows it and the member's permissions
 * grant it.
 */
export interface MemberAiState {
  /** {@link AiConfig.analyst} when the member holds "Read through an AI agent", else `false`. */
  read: AiReadMode;
  /** {@link AiConfig.actions} while {@link AiConfig.analyst} is `"data"` and the member holds "Act through an AI agent". */
  act: boolean;
  /** {@link AiConfig.subscription}, the same for every member. */
  subscription: AiSubscription;
  /** The provider of the member's own linked subscription, when they linked one. */
  linked?: MemberAiProvider;
}

/** The `client` of the member tokens the dashboard assistant issues: its MCP elicitation is the one an action proposal is approved in. */
export const ASSISTANT_TOKEN_CLIENT = "dashboard-chat";

/** The dashboard path of Account > My AI agents. Its tabs are `?tab=connections`, `approvals`, `history` and `subscription`. */
export const MY_AI_AGENTS_PATH = "/settings/user/ai-agents";

/** The permission that lets a member's AI agents read the workspace's data through `/dms/mcp`. */
export const AI_READ_PERMISSION_ID = "mcp.read";

/** The permission that lets a member's AI agents run dashboard actions through `/dms/mcp`. */
export const AI_ACT_PERMISSION_ID = "mcp.act";

/** The DMS's AI configuration, resolved. */
export const GetAiConfig = InterfaceFunction<() => AiConfig>();

/** What the member may do through an AI agent in the workspace. */
export const GetMemberAiState =
  InterfaceFunction<(userId: string, tenantId: string) => MemberAiState>();

export namespace internal {
  /** @internal */
  export const ReadMemberAiCredential =
    InterfaceFunction<
      (
        callerModule: string | undefined,
        userId: string,
        tenantId: string,
      ) => MemberAiCredential | undefined
    >();
}

/**
 * The member's own AI credential, decrypted, while the subscription is
 * `member`; `undefined` when they linked none, when the user is not a member of
 * the workspace, or when the subscription is `server`. Only the
 * `@antelopejs/dms-assistant` module is answered: call it from that module's
 * own code.
 *
 * @throws Error when another module calls it
 */
export function GetMemberAiCredential(
  userId: string,
  tenantId: string,
): Promise<MemberAiCredential | undefined> {
  return internal.ReadMemberAiCredential(
    GetResponsibleModule(),
    userId,
    tenantId,
  );
}
