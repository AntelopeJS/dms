import { expect } from "chai";
import { userNotificationsTableName } from "../../../db/tables";
import { listRawIndexes } from "../../helpers/db";

const USER_FEED_INDEX = "userId_createdAt__i__id";

const SCHEMA_READY_TIMEOUT_MS = 30_000;
const POLL_INTERVAL_MS = 100;

async function feedIndexKey(): Promise<
  Awaited<ReturnType<typeof listRawIndexes>>[string] | undefined
> {
  const deadline = Date.now() + SCHEMA_READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    // oxfmt-ignore
    try {
      const key = (await listRawIndexes(userNotificationsTableName))[
        USER_FEED_INDEX
      ];
      if (key) return key;
    } catch {
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return undefined;
}

describe("[unit] user notifications — a user's feed is served by one index", () => {
  it("indexes the instance, the user, the creation date then the id, in that order", async function () {
    this.timeout(SCHEMA_READY_TIMEOUT_MS + POLL_INTERVAL_MS);
    const key = await feedIndexKey();

    expect(key).to.deep.equal({
      _instance: 1,
      userId: 1,
      createdAt: 1,
      _id: 1,
    });
    expect(Object.keys(key ?? {})).to.deep.equal([
      "_instance",
      "userId",
      "createdAt",
      "_id",
    ]);
  });
});
