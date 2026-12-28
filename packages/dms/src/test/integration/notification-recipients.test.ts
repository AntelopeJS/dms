import { strict as assert } from "node:assert";
import { mock } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { type Collection, MongoClient } from "mongodb";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import {
  type TenantMember,
  TenantMemberModel,
} from "@antelopejs/interface-dms/db";
import type { NotificationData } from "@antelopejs/interface-dms/notifications/types";
import {
  UserNotificationPreferencesModel,
  UserNotificationsModel,
} from "../../db";
import {
  userNotificationPreferencesTableName,
  userNotificationsTableName,
} from "../../db/tables";
import { internal } from "../../implementations/dms-notifications";
import { duplicateIds } from "../../implementations/dms-notifications/services";
import { buildUserNotificationTopic, getRealtimeBroker } from "../../realtime";
import { databaseReads } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";
import { eventually } from "../helpers/mockup-events";

const RECIPIENT_PAGE_SIZE = 500;
const NOW = new Date("2026-06-01T00:00:00Z");
/** An instant a duplicate window ends at: each one starts at a multiple of 10 seconds. */
const WINDOW_EDGE = NOW.getTime();
const POLL_MS = 10;
const data: NotificationData = {
  icon: "i-ph-bell",
  title: "Recipients",
  description: "Who receives it",
  subject: {
    id: "recipients",
    labelKey: "recipients",
    category: { id: "recipients", labelKey: "recipients", icon: "i-ph-bell" },
  },
};

const ADMIN = "recipients-admin";
const SUPPORT = "recipients-support";
const TENANTS = ["recipients-a", "recipients-b"];

function member(id: string, userId: string, roleIds: string[]): TenantMember {
  return {
    _id: id,
    userId,
    roleIds,
    isTenantOwner: false,
    joinedAt: NOW,
    invitedBy: null,
  };
}

async function recipients(): Promise<string[]> {
  const rows = await GetModel(UserNotificationsModel).table.run();
  return rows.map((row) => row.userId).sort();
}

function holdersInJs(
  members: Pick<TenantMember, "userId" | "roleIds">[],
  roleIds: string[],
): string[] {
  const wanted = new Set(roleIds);
  const userIds = new Set<string>();
  for (const row of members) {
    if (row.roleIds?.some((roleId) => wanted.has(roleId))) {
      userIds.add(row.userId);
    }
  }
  return [...userIds].sort();
}

describe("Notification recipients (MongoDB adapter)", () => {
  beforeEach(async () => {
    await resetDatabase();
    for (const tenant of TENANTS) {
      await GetModel(TenantMemberModel, tenant).table.delete().run();
    }
    internal.RegisterNotificationCategory.register(data.subject.category);
    internal.RegisterNotificationSubject.register(data.subject);
    await GetModel(TenantMemberModel, "recipients-a").insert([
      member("a-1", "u-admin", [ADMIN]),
      member("a-2", "u-both", [ADMIN, SUPPORT]),
      member("a-3", "u-support", [SUPPORT]),
      member("a-4", "u-none", []),
      member("a-5", "u-other", ["other"]),
    ]);
    await GetModel(TenantMemberModel, "recipients-b").insert([
      member("b-1", "u-admin", [ADMIN]),
      member("b-2", "u-b-only", [SUPPORT]),
    ]);
    await GetModel(TenantMemberModel, "recipients-a")
      .table.insert({
        _id: "a-without-roles",
        userId: "u-without-roles",
        isTenantOwner: false,
        joinedAt: NOW,
        invitedBy: null,
      })
      .run();
  });

  it("sends to a role the members of one tenant the in-memory filter picked", async () => {
    const members = await GetModel(TenantMemberModel, "recipients-a")
      .table.pluck("userId", "roleIds")
      .run();

    await internal.SendToRoles([ADMIN, SUPPORT], data, {
      tenantId: "recipients-a",
      dedupe: false,
    });

    const expected = holdersInJs(members, [ADMIN, SUPPORT]);
    assert.deepEqual(expected, ["u-admin", "u-both", "u-support"]);
    assert.deepEqual(await recipients(), expected);
  });

  it("sends once to a user holding the role in several tenants when read across them", async () => {
    const members = await GetModel(TenantMemberModel, CROSS_INSTANCE)
      .table.pluck("userId", "roleIds")
      .run();

    await internal.SendToRoles([ADMIN, SUPPORT], data, { dedupe: false });

    const expected = holdersInJs(members, [ADMIN, SUPPORT]);
    assert.deepEqual(expected, ["u-admin", "u-b-only", "u-both", "u-support"]);
    assert.deepEqual(await recipients(), expected);
  });

  it("sends to the holders of any of many roles", async () => {
    const roleIds = [
      ...Array.from(
        { length: 150 },
        (_, index) => `recipients-unused-${index}`,
      ),
      SUPPORT,
    ];

    await internal.SendToRoles(roleIds, data, {
      tenantId: "recipients-a",
      dedupe: false,
    });

    assert.deepEqual(await recipients(), ["u-both", "u-support"]);
  });

  it("sends once to every user past the first pages", async function () {
    this.timeout(120_000);
    const userIds = Array.from(
      { length: 2 * RECIPIENT_PAGE_SIZE + 1 },
      (_, index) => `u-${String(index).padStart(5, "0")}`,
    );
    await GetModel(UserModel)
      .table.insert(userIds.map((_id) => ({ _id })))
      .run();

    await internal.SendToAll(data, "individual", undefined, { dedupe: false });

    assert.deepEqual(await recipients(), userIds);
  });
});

describe("[integration] a notification sent to everyone", () => {
  beforeEach(resetDatabase);

  it("reaches every user when an account of a page already read is deleted (fails when the next page starts at an offset)", async () => {
    const idOf = (index: number) =>
      `everyone-${String(index).padStart(4, "0")}`;
    const ids = Array.from({ length: RECIPIENT_PAGE_SIZE + 2 }, (_, index) =>
      idOf(index),
    );
    const users = GetModel(UserModel);
    await users.table.insert(ids.map((_id) => ({ _id }))).run();
    let deletion: Promise<unknown> | undefined;
    const unsubscribe = getRealtimeBroker().subscribe(
      buildUserNotificationTopic(idOf(0)),
      () => {
        deletion ??= users.delete(idOf(0));
      },
    );
    try {
      await internal.SendToAll(data, "individual", undefined, {
        dedupe: false,
      });
      await deletion;
    } finally {
      unsubscribe();
    }

    assert.deepEqual(await recipients(), ids);
  });
});

/** Who among `userIds` received a live event while `work` ran, once per event. */
async function toldDuring(
  userIds: string[],
  work: (told: string[]) => Promise<void>,
): Promise<string[]> {
  const told: string[] = [];
  const unsubscribes = userIds.map((userId) =>
    getRealtimeBroker().subscribe(buildUserNotificationTopic(userId), () => {
      told.push(userId);
    }),
  );
  try {
    await work(told);
  } finally {
    for (const unsubscribe of unsubscribes) unsubscribe();
  }
  return told.sort();
}

/** Runs `work` with the collection that holds the notifications, and its client. */
async function withNotificationsTable(
  work: (
    table: Collection<{ _id: string }>,
    client: MongoClient,
  ) => Promise<void>,
): Promise<void> {
  const url = process.env.TEST_MONGO_URL;
  assert.ok(url);
  const client = await MongoClient.connect(url);
  try {
    const db = client.db("dms-core");
    const collections = await db.listCollections().toArray();
    const table = collections.find(({ name }) =>
      name.endsWith(userNotificationsTableName),
    );
    assert.ok(table);
    await work(db.collection(table.name), client);
  } finally {
    await client.close();
  }
}

/** Runs `work` while the database refuses to store a notification of `userId`. */
function whileRefusing(
  userId: string,
  work: () => Promise<void>,
): Promise<void> {
  return withNotificationsTable(async ({ collectionName }, client) => {
    const db = client.db("dms-core");
    try {
      await db.command({
        collMod: collectionName,
        validator: { userId: { $ne: userId } },
      });
      await work();
    } finally {
      await db.command({ collMod: collectionName, validator: {} });
    }
  });
}

describe("[integration] a notification sent to many users", () => {
  const userIds = Array.from(
    { length: 60 },
    (_, index) => `many-${String(index).padStart(2, "0")}`,
  );

  beforeEach(async () => {
    await resetDatabase();
    internal.RegisterNotificationCategory.register(data.subject.category);
    internal.RegisterNotificationSubject.register(data.subject);
  });

  it("costs the database a few operations, whatever the number of recipients (fails when each recipient has its own read or insert)", async () => {
    const operations = await databaseReads(
      () => internal.SendToUsers(userIds, data),
      ["query", "command", "insert"],
    );

    const sending = operations.filter(({ table }) =>
      [
        userNotificationsTableName,
        userNotificationPreferencesTableName,
      ].includes(table),
    );
    assert.deepEqual(await recipients(), userIds);
    assert.ok(sending.length <= 5, `${sending.length} operations`);
  });

  it("reaches each user once when two instances send it to overlapping lists (fails when a refused bulk insert loses or repeats the rows it stored)", async () => {
    const first = userIds.slice(0, 40);
    const second = userIds.slice(20).reverse();

    const told = await toldDuring(userIds, async () => {
      await Promise.all([
        internal.SendToUsers(first, data),
        internal.SendToUsers(second, data),
      ]);
    });

    assert.deepEqual(await recipients(), userIds);
    assert.deepEqual(told, userIds);
  });

  it("reaches the others once when the database refuses one recipient (fails when the refusal drops the rest of the page)", async () => {
    const refused = userIds[30];
    const others = userIds.filter((userId) => userId !== refused);

    const told = await toldDuring(userIds, (soFar) =>
      whileRefusing(refused, async () => {
        await assert.rejects(internal.SendToUsers(userIds, data));
        await eventually(() => soFar.length === others.length);
      }),
    );

    assert.deepEqual(await recipients(), others);
    assert.deepEqual(told, others);
  });

  it("skips the users who turned its subject off, and them only (fails when a user without stored preferences is skipped)", async () => {
    const preferences = GetModel(UserNotificationPreferencesModel);
    const [off, on, ...withoutPreferences] = userIds;
    await preferences.mergePreferences(off, {
      "recipients:recipients": false,
    });
    await preferences.mergePreferences(on, { "recipients:recipients": true });

    await internal.SendToUsers(userIds, data);

    assert.deepEqual(await recipients(), [on, ...withoutPreferences]);
  });

  it("skips a user who received it at the end of the window before (fails when only the current window is read)", async () => {
    const [holder, ...others] = userIds;
    mock.timers.enable({ apis: ["Date"], now: WINDOW_EDGE - 1 });
    try {
      await internal.SendToUser(holder, data);
      mock.timers.setTime(WINDOW_EDGE);

      const told = await toldDuring(userIds, () =>
        internal.SendToUsers(userIds, data),
      );

      assert.deepEqual(await recipients(), userIds);
      assert.deepEqual(told, others);
    } finally {
      mock.timers.reset();
    }
  });
});

/** Sends `userId` a copy with `send`, and holds its write until the window has ended and `meanwhile` ran. */
async function storedAcrossTheEdge(
  userId: string,
  send: () => Promise<void>,
  meanwhile: () => Promise<void>,
): Promise<void> {
  await withNotificationsTable(async (table, client) => {
    const session = client.startSession();
    session.startTransaction();
    const { current } = duplicateIds(userId, data, new Date());
    await table.insertOne({ _id: current }, { session });
    const sending = send();
    const waitingWrites = () =>
      client
        .db("admin")
        .aggregate([
          { $currentOp: { allUsers: true } },
          { $match: { op: "insert", ns: table.namespace } },
        ])
        .toArray();
    while ((await waitingWrites()).length === 0) await sleep(POLL_MS);
    mock.timers.setTime(WINDOW_EDGE);
    await meanwhile();
    await session.abortTransaction();
    await session.endSession();
    await sending;
  });
}

describe("[integration] a notification still being stored when its window ends", () => {
  const USER = "edge";

  beforeEach(async () => {
    await resetDatabase();
    internal.RegisterNotificationCategory.register(data.subject.category);
    internal.RegisterNotificationSubject.register(data.subject);
    mock.timers.enable({ apis: ["Date"], now: WINDOW_EDGE - 1 });
  });
  afterEach(() => mock.timers.reset());

  for (const { to, send } of [
    { to: "a user", send: () => internal.SendToUser(USER, data) },
    { to: "a list", send: () => internal.SendToUsers([USER], data) },
  ]) {
    it(`reaches the user once when another instance sends it after the edge, sent to ${to} (fails when each window keeps its own copy)`, async () => {
      const told = await toldDuring([USER], () =>
        storedAcrossTheEdge(USER, send, () => internal.SendToUser(USER, data)),
      );

      assert.deepEqual(await recipients(), [USER]);
      assert.deepEqual(told, [USER]);
    });

    it(`reaches the user when nothing else sends it, sent to ${to} (fails when a copy stored past the edge is dropped)`, async () => {
      const told = await toldDuring([USER], () =>
        storedAcrossTheEdge(USER, send, async () => undefined),
      );

      assert.deepEqual(await recipients(), [USER]);
      assert.deepEqual(told, [USER]);
    });
  }
});
