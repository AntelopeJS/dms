import type { FormBuilder } from "../base/form";
import type { ZodType } from "zod";
import type { PlacementSide } from "../component";
import type { TenantMember } from "../db";
import type { MaybePromise } from "../types";

/**
 * Where an extension's fields sit among the invite form's own. `anchorField`
 * names a top-level field (or field group) id of the invite form; without one,
 * `before` puts the block above every own field and `after`/`end` below them.
 */
export interface InviteExtensionPlacement {
  /** Defaults to `end`. */
  side?: PlacementSide;
  /**
   * Read only when `side` is `before` or `after`. A name the form does not have
   * puts the block at the end and logs a warning.
   */
  anchorField?: string;
  /**
   * Breaks the tie when several extensions land at the same spot: lower first,
   * equal orders fall back to the extension key — never to module start order.
   * Defaults to 0.
   */
  order?: number;
}

/** The invitation an extension's payload is being delivered for. */
export interface InviteExtensionContext {
  tenantId: string;
  /**
   * The invited address: trimmed and lowercased from an invitation, as the
   * caller wrote it when an existing account was added directly.
   */
  email: string;
  /** Stable durable delivery identity. Handlers must deduplicate effects when present. */
  deliveryId?: string;
  /**
   * Unset when the invitee already had an account: they are added to the
   * tenant straight away and no `user_invites` row is ever written.
   */
  inviteId?: string;
}

/**
 * `invite-deleted`: the invitation was cancelled, replaced or expired.
 * `member-removed`: a member was removed, or left by deleting their account.
 */
export type InviteCleanupReason = "invite-deleted" | "member-removed";

/** What went away, so a contributor knows which of its data to drop. */
export interface InviteCleanupContext {
  reason: InviteCleanupReason;
  tenantId: string;
  /** Stable durable delivery identity. Cleanup must tolerate concurrent retries. */
  deliveryId?: string;
  /** Set for `invite-deleted`. */
  inviteId?: string;
  /** The invited address. Set for `invite-deleted`. */
  email?: string;
  /** Set for `member-removed`. */
  userId?: string;
}

/**
 * Receives the payload of a person who has just become a member, parsed by the
 * extension's schema. When it throws, an accepted invitation stays incomplete:
 * the DMS calls it again with the same `deliveryId`, at its next start and
 * every night. For an existing account added directly, the failure is logged
 * and nothing calls it again.
 */
export type InviteAcceptHandler<T> = (
  payload: T,
  member: TenantMember,
  context: InviteExtensionContext,
) => MaybePromise<void>;

/**
 * Receives the payload an admin just saved on a pending invitation, parsed by
 * the extension's schema, and the one it replaced — `undefined` when the
 * invitation carried none or the schema no longer accepts it.
 */
export type InviteUpdateHandler<T> = (
  payload: T,
  previous: T | undefined,
  context: InviteExtensionContext,
) => MaybePromise<void>;

/**
 * Drops what an extension derived from an invitation or a membership. `payload`
 * is `undefined` for a removed member, and for an invitation that carried none
 * for this extension. A failure after an invitation ended is retried with the
 * same `deliveryId`. One after a member was removed is logged only.
 */
export type InviteCleanupHandler<T> = (
  payload: T | undefined,
  context: InviteCleanupContext,
) => MaybePromise<void>;

/** What a module adds to member invitations: its fields and its callbacks. */
export interface InviteExtensionOptions<T> {
  /**
   * Namespace of the extension, on the invite row and on the form fields it
   * contributes. May not contain `__`, which separates it from the field id,
   * nor end in `_`. Registration throws on such a key and on an empty one. When
   * two modules register the same key, the last one keeps it and a warning is
   * logged.
   */
  key: string;
  /** Form whose fields are merged into the invite modal. */
  component: FormBuilder;
  /**
   * Validates the payload, at submit and again at delivery. Its keys are the
   * field ids of `component`, unprefixed.
   *
   * The input side is `unknown` because the schema is handed the raw slice of
   * the submission — which also lets it transform, `onAccept` receiving the
   * output.
   *
   * It refuses an invalid submission with HTTP 400. When it refuses the payload
   * of an accepted invitation, the acceptance stays incomplete and is retried.
   */
  schema: ZodType<T, unknown>;
  /**
   * Called after membership exists; durable deliveries can replay with the same
   * deliveryId. When it throws, the sign-up of the invitee fails, although the
   * account and the membership exist.
   */
  onAccept: InviteAcceptHandler<T>;
  /**
   * Called when the invitation is cancelled, replaced or expires, and when a
   * member is removed from the tenant. Not called on acceptance or on a resend.
   * Durable expiry and retirement can replay concurrently; deduplicate external
   * effects by context.deliveryId and scope resource deletion to
   * context.inviteId.
   */
  onCleanup?: InviteCleanupHandler<T>;
  /**
   * Whether an admin may change the payload while the invitation is pending,
   * from its edit form. Defaults to `true`: the payload is only ever handed
   * over at acceptance, so an edit before then reads exactly as if the admin
   * had typed the new value when inviting. `false` shows the fields read-only
   * there.
   */
  editable?: boolean;
  /**
   * Called after an admin saved a changed payload on a pending invitation, for
   * an extension that derives something from it before acceptance. The edit is
   * already stored: a failure is logged, never raised.
   */
  onUpdate?: InviteUpdateHandler<T>;
  /** Heading of the contributed block. Defaults to the form's own title. */
  label?: string;
  /** Text under that heading. Defaults to the form's own description. */
  description?: string;
  /** Where the block sits in the invite form. Without it, at the end. */
  placement?: InviteExtensionPlacement;
}

export type { InviteExtensionPayloads } from "../invite-extension-payloads";
