import { internal } from "./internal";
import type {
  DeliveryOptions,
  NotificationData,
  RoleSendOptions,
  SendOptions,
} from "./types";

function deliveryOf(options: SendOptions): DeliveryOptions {
  return { dedupe: options.dedupe };
}

/** The notification as sent: `options.tenantId`, when set, names its workspace. */
function sentData(
  data: NotificationData,
  options: SendOptions,
): NotificationData {
  return options.tenantId === undefined
    ? data
    : { ...data, tenantId: options.tenantId };
}

/**
 * A notification ready to send, as `NotificationBuilder.build` returns it. Its
 * content is frozen and names no recipient, so it can be sent several times.
 *
 * Every method stores one copy per recipient. It skips a user who turned the
 * subject off, unless the subject is locked (see `TogglePermission`). A skipped
 * copy is no error: the promise resolves and does not tell.
 */
export class SendableNotification {
  private readonly data: NotificationData;

  constructor(data: NotificationData) {
    this.data = Object.freeze({ ...data });
  }

  /**
   * Sends to one recipient, optionally deduplicating a stable event key. A
   * repeat of what the recipient received in the last 10 seconds is dropped
   * unless `dedupe: false` (see {@link DeliveryOptions}).
   */
  async toUser(userId: string, options: SendOptions = {}): Promise<void> {
    await internal.SendToUser(
      userId,
      sentData(this.data, options),
      undefined,
      options.idempotencyKey,
      deliveryOf(options),
    );
  }

  /** Sends to each user of the list, once even when their id is repeated. */
  async toUsers(userIds: string[], options: SendOptions = {}): Promise<void> {
    await internal.SendToUsers(
      userIds,
      sentData(this.data, options),
      options.readScope,
      options.idempotencyKey,
      deliveryOf(options),
    );
  }

  /**
   * Sends a durable event once per recipient under `idempotencyKey`, including
   * after dismissal. The argument wins over a key in `options`.
   */
  async toUsersIdempotently(
    userIds: string[],
    idempotencyKey: string,
    options: SendOptions = {},
  ): Promise<void> {
    await this.toUsers(userIds, { ...options, idempotencyKey });
  }

  /**
   * Sends to the holders of any of `roleIds`, in `options.tenantId` only when
   * set. An empty list, or roles nobody holds, sends nothing.
   */
  async toRoles(
    roleIds: string[],
    options: RoleSendOptions = {},
  ): Promise<void> {
    await internal.SendToRoles(roleIds, sentData(this.data, options), options);
  }

  /** Sends to every user of the platform, whatever `options.tenantId` says. */
  async broadcast(options: SendOptions = {}): Promise<void> {
    await internal.SendToAll(
      sentData(this.data, options),
      options.readScope,
      options.idempotencyKey,
      deliveryOf(options),
    );
  }
}
