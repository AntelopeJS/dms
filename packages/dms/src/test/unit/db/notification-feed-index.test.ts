import { expect } from "chai";
import { userNotificationsTableName } from "../../../db/tables";
import { listRawIndexes } from "../../helpers/db";

const USER_FEED_INDEX = "userId_createdAt__i__id";
const USER_UNREAD_INDEX = "userId_isRead__i__id";

const SCHEMA_READY_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 100;

async function indexKey(
  name: string,
): Promise<Awaited<ReturnType<typeof listRawIndexes>>[string] | undefined> {
  const deadline = Date.now() + SCHEMA_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    // oxfmt-ignore
    try {
      const indexes = await listRawIndexes(userNotificationsTableName);
      const key = new Map(Object.entries(indexes)).get(name);
      if (key) return key;
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return undefined;
}

describe("[unit] user notifications — a user's feed and unread rows are each served by one index", () => {
  it("indexes the instance, the user, the creation date then the id, in that order", async function () {
    this.timeout(SCHEMA_READY_TIMEOUT_MS + POLL_INTERVAL_MS);
    const key = await indexKey(USER_FEED_INDEX);

    expect(Object.entries(key ?? {})).to.deep.equal([
      ["_instance", 1],
      ["userId", 1],
      ["createdAt", 1],
      ["_id", 1],
    ]);
  });

  it("indexes the instance, the user, the read state then the id, so the unread badge reads no other account's rows", async function () {
    this.timeout(SCHEMA_READY_TIMEOUT_MS + POLL_INTERVAL_MS);
    const key = await indexKey(USER_UNREAD_INDEX);

    expect(Object.entries(key ?? {})).to.deep.equal([
      ["_instance", 1],
      ["userId", 1],
      ["isRead", 1],
      ["_id", 1],
    ]);
  });
});
