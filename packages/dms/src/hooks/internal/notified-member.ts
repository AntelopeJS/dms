import { ValueProxy } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import type { User } from "@antelopejs/interface-dms/auth/db";
import { UserNotificationsModel } from "../../db/models";
import type { UserNotification } from "../../db/tables";
import { NOTIFICATION_MESSAGES_PREFIX, runInBatches } from "../../utils";

/**
 * What a notification holds in place of a deleted member's name or email: a
 * text key, which the inbox translates into the reader's language.
 */
export const DELETED_MEMBER_PARAM = "$dms.notifications.deleted_member";

const ID_SUFFIX = "Id";
const NO_ID = "";
const NAME_PARAM = "name";
const EMAIL_PARAM = "email";
const ACTOR_PARAM = "actor";
const UPDATES_AT_ONCE = 10;

/** The DMS messages that named their actor beside no id before `actorId` was stored. */
const ACTOR_DESCRIPTIONS = [
  "roles_changed",
  "ownership_granted",
  "ownership_removed",
  "member_removed",
].map(
  (messageId) => `${NOTIFICATION_MESSAGES_PREFIX}.${messageId}.description`,
);

type NotificationParams = NonNullable<UserNotification["params"]>;

/** A deleted member, as rows other people keep may name them. */
export interface DeletedMember {
  userId: string;
  /** The member's addresses, lowercased. Only a row older than `deletedAt` names the member by one. */
  emails: string[];
  deletedAt: Date;
}

/**
 * `params` without the member. A param holding their id is emptied, and the
 * one it identifies (`actor` for `actorId`) reads as a deleted member, like a
 * param holding an address of theirs. The DMS's own messages describe one
 * person with `name` and `email`, so both go together there.
 */
function paramsWithout(
  { params, title, createdAt }: UserNotification,
  { userId, emails, deletedAt }: DeletedMember,
): NotificationParams {
  const kept: NotificationParams = { ...params };
  const naming = new Set<string>();
  for (const [key, value] of Object.entries(kept)) {
    if (value === userId) {
      kept[key] = NO_ID;
      if (key.endsWith(ID_SUFFIX)) naming.add(key.slice(0, -ID_SUFFIX.length));
    } else if (
      createdAt < deletedAt &&
      emails.includes(String(value).toLowerCase())
    ) {
      naming.add(key);
    }
  }
  if (
    title.startsWith(NOTIFICATION_MESSAGES_PREFIX) &&
    (naming.has(NAME_PARAM) || naming.has(EMAIL_PARAM))
  ) {
    naming.add(NAME_PARAM).add(EMAIL_PARAM);
  }
  for (const key of naming) {
    if (Object.hasOwn(kept, key)) kept[key] = DELETED_MEMBER_PARAM;
  }
  return kept;
}

async function rewriteParams(
  notifications: UserNotification[],
  rewrite: (notification: UserNotification) => NotificationParams,
): Promise<void> {
  const model = GetModel(UserNotificationsModel);
  await runInBatches(notifications, UPDATES_AT_ONCE, async (notification) => {
    await model.update(notification._id, { params: rewrite(notification) });
  });
}

/**
 * Takes a deleted member out of the notifications other people received: the
 * notifications stay, and read "Deleted member" where they named the member.
 */
export async function eraseFromNotifications(
  member: DeletedMember,
): Promise<void> {
  const rows = await GetModel(UserNotificationsModel)
    .table.filter((row) =>
      row
        .key("params")
        .default({})
        .cast<NotificationParams>()
        .values()
        .filter((value) =>
          value
            .cast<string>()
            .eq(member.userId)
            .or(
              ValueProxy.constant(member.emails).includes(
                value.cast<string>().downcase(),
              ),
            ),
        )
        .isempty()
        .not(),
    )
    .run();
  await rewriteParams(
    rows.flatMap((row) => UserNotificationsModel.fromDatabase(row) ?? []),
    (notification) => paramsWithout(notification, member),
  );
}

/**
 * Takes the member's name out of the notifications that stored it as the
 * actor's, beside no id: those sent before the DMS stored `actorId`. It needs
 * the name, so it runs while the account still exists.
 */
export async function eraseActorName({
  name,
}: Pick<User, "name">): Promise<void> {
  if (!name) return;
  const rows = await GetModel(UserNotificationsModel)
    .table.filter((row) =>
      ValueProxy.constant(ACTOR_DESCRIPTIONS)
        .includes(row.key("description"))
        .and(row.key("params").key(ACTOR_PARAM).eq(name)),
    )
    .run();
  await rewriteParams(
    rows
      .flatMap((row) => UserNotificationsModel.fromDatabase(row) ?? [])
      .filter(({ params }) => !params?.[`${ACTOR_PARAM}${ID_SUFFIX}`]),
    ({ params }) => ({ ...params, [ACTOR_PARAM]: DELETED_MEMBER_PARAM }),
  );
}
