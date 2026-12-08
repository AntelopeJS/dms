import {
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";

export const memberAiCredentialsTableName = "member_ai_credentials";

/** The AI provider a member linked their own subscription of. */
export type MemberAiCredentialProvider = "claude" | "codex";

/** What the stored credential is: a Claude token or API key, or a ChatGPT sign-in. */
export type MemberAiCredentialKind = "oauth-token" | "api-key" | "chatgpt";

/**
 * A member's own AI subscription credential, one row per user (`_id` is the
 * user's id). The secret is stored only as `payload`, AES-256-GCM encrypted
 * under a key derived from `auth.jwtSecret`. A row with no `payload` holds a
 * Codex sign-in that began and has not finished: only `pending` is set.
 */
@RegisterTable(memberAiCredentialsTableName, CORE_SCHEMA_NAME)
export class MemberAiCredential extends Table {
  @Field("string") declare _id: string;

  @Field("string") declare provider?: MemberAiCredentialProvider;

  @Field("string") declare kind?: MemberAiCredentialKind;

  /** The encrypted credential: `iv.tag.ciphertext`, each part in base64url. */
  @Field("string") declare payload?: string;

  /** The encrypted state and PKCE verifier of a Codex sign-in in progress, same format as `payload`. */
  @Field("string") declare pending?: string;

  /** When the pending Codex sign-in stops being accepted. */
  @Field("date") declare pendingExpiresAt?: Date;

  /** Moved by every write of `payload`, so a concurrent refresh is a compare-and-set. */
  @Field("string") declare revision: string;

  @Field("date") declare linkedAt?: Date;

  @Field("date") declare updatedAt: Date;
}
