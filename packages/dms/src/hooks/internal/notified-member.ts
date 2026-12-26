import { CROSS_INSTANCE, ValueProxy } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type User, UserModel } from "@antelopejs/interface-dms/auth/db";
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
/** A param named so is stored, but MongoDB cannot read it by name. */
const NO_NAME = "";
const NAME_PARAM = "name";
const EMAIL_PARAM = "email";
const ACTOR_PARAM = "actor";
const UPDATES_AT_ONCE = 10;
const NOTIFICATIONS_PER_READ = 1000;

/** The params that name someone in the DMS's own messages. */
const OWN_NAMING_PARAMS = [
  NAME_PARAM,
  `${NAME_PARAM}${ID_SUFFIX}`,
  EMAIL_PARAM,
  ACTOR_PARAM,
  `${ACTOR_PARAM}${ID_SUFFIX}`,
];
/** Each param to compare costs time on every notification, and MongoDB refuses 100 conditions nested in one another. */
const MAX_COMPARED_PARAMS = 80;
/** Not in a name `without` takes: MongoDB reads them as a path. */
const PATH_CHARACTERS = /[.$]/;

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
type NamingNotification = Pick<
  UserNotification,
  "params" | "title" | "createdAt"
>;

/**
 * Every notification, to search whole. They all live in one instance, but
 * asked for that one, MongoDB fetches each of them through an index.
 */
const allNotifications = () =>
  GetModel(UserNotificationsModel, CROSS_INSTANCE).table;

/** A deleted member, as rows other people keep may name them. */
export interface DeletedMember {
  userId: string;
  /** The member's addresses, lowercased. A row newer than `deletedAt` names someone else by one. */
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
  { params, title, createdAt }: NamingNotification,
  { userId, emails, deletedAt }: DeletedMember,
): NotificationParams {
  const kept: NotificationParams = { ...params };
  const naming = new Set<string>();
  for (const [key, value] of Object.entries(kept)) {
    if (value === userId) {
      kept[key] = NO_ID;
      if (key.endsWith(ID_SUFFIX)) naming.add(key.slice(0, -ID_SUFFIX.length));
    } else if (
      createdAt <= deletedAt &&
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
 * The name of every param the stored notifications hold, or `undefined` when
 * the database cannot compare them one by one. A module names its params as
 * it likes, so this reads notifications that hold a name not met yet until
 * none is left. The first read follows their ids, which are random, so it
 * meets the names of every module at once and few reads are left. The names
 * `without` cannot take are looked for only where it leaves something.
 */
async function storedParamNames(): Promise<string[] | undefined> {
  const names = new Set(OWN_NAMING_PARAMS);
  let notifications = allNotifications().orderBy("_id");
  for (;;) {
    const paths = [...names].filter((name) => PATH_CHARACTERS.test(name));
    const others = await notifications
      .key("params", {})
      .cast<NotificationParams>()
      .without(...[...names].filter((name) => !paths.includes(name)))
      .cast<NotificationParams>()
      .filter((params) =>
        params.ne({}).and(
          params
            .keys()
            .filter((name) => ValueProxy.constant(paths).includes(name).not())
            .isempty()
            .not(),
        ),
      )
      .slice(0, NOTIFICATIONS_PER_READ)
      .run();
    if (others.length === 0) return [...names];
    const met = names.size;
    for (const name of others.flatMap((params) => Object.keys(params))) {
      names.add(name);
    }
    if (
      names.size === met ||
      names.size > MAX_COMPARED_PARAMS ||
      names.has(NO_NAME)
    ) {
      return undefined;
    }
    notifications = allNotifications();
  }
}

/**
 * Whether a value of `params` is an id or an address of `members`, in any
 * case. Given the names of the params, the database compares each one. Without
 * them it searches the list of values, which PostgreSQL builds several times
 * for each notification.
 */
function namesOneOf(
  members: DeletedMember[],
  params: ValueProxy<NotificationParams>,
  names: string[] | undefined,
): ValueProxy<boolean> {
  const theirs = ValueProxy.constant(
    members.flatMap(({ userId, emails }) => [userId.toLowerCase(), ...emails]),
  );
  const isTheirs = (value: ValueProxy<string | number>) =>
    theirs.includes(value.cast<string>().downcase());
  if (names) {
    return names
      .map((name) => isTheirs(params.key(name)))
      .reduce((either, other) => either.or(other));
  }
  return params
    .default({})
    .cast<NotificationParams>()
    .values()
    .filter(isTheirs)
    .isempty()
    .not();
}

/**
 * Takes deleted members out of the notifications other people received: the
 * notifications stay, and read "Deleted member" where they named one. It reads
 * every notification, once for all of `members`.
 */
export async function eraseFromNotifications(
  members: DeletedMember[],
): Promise<void> {
  const names = await storedParamNames();
  const rows = await allNotifications()
    .filter((row) =>
      namesOneOf(members, row.key("params").cast<NotificationParams>(), names),
    )
    .run();
  await rewriteParams(
    rows.flatMap((row) => UserNotificationsModel.fromDatabase(row) ?? []),
    ({ params, title, createdAt }) =>
      members.reduce<NotificationParams>(
        (kept, member) =>
          paramsWithout({ params: kept, title, createdAt }, member),
        params ?? {},
      ),
  );
}

/** Whether another account bears the same name. */
async function isNameShared({
  _id,
  name,
}: Pick<User, "_id" | "name">): Promise<boolean> {
  const namesakes = await GetModel(UserModel)
    .table.filter((user) =>
      user.key("name").eq(name).and(user.key("_id").ne(_id)),
    )
    .count()
    .run();
  return namesakes > 0;
}

/**
 * Takes the member's name out of the notifications that stored it as the
 * actor's, beside no id: those sent before the DMS stored `actorId`. It needs
 * the name, so it runs while the account still exists. The name alone does not
 * tell two people apart: a notification older than the account names someone
 * else, and one naming two accounts keeps the name until the last of them goes.
 */
export async function eraseActorName({
  _id,
  name,
  createdAt,
}: Pick<User, "_id" | "name" | "createdAt">): Promise<void> {
  if (!name || (await isNameShared({ _id, name }))) return;
  const rows = await allNotifications()
    .filter((row) =>
      ValueProxy.constant(ACTOR_DESCRIPTIONS)
        .includes(row.key("description"))
        .and(row.key("params").key(ACTOR_PARAM).eq(name))
        .and(row.key("createdAt").ge(createdAt)),
    )
    .run();
  await rewriteParams(
    rows
      .flatMap((row) => UserNotificationsModel.fromDatabase(row) ?? [])
      .filter(({ params }) => !params?.[`${ACTOR_PARAM}${ID_SUFFIX}`]),
    ({ params }) => ({ ...params, [ACTOR_PARAM]: DELETED_MEMBER_PARAM }),
  );
}
