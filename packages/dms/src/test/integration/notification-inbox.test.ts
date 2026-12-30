import { GetModel } from "@antelopejs/interface-database-decorators";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  buildNewUserNotification,
  UserNotificationsModel,
} from "../../db/models";
import { userNotificationsTableName } from "../../db/tables";
import { internal } from "../../implementations/dms-notifications";
import { SendableNotification } from "@antelopejs/interface-dms/notifications/sendable";
import type { NotificationData } from "@antelopejs/interface-dms/notifications/types";
import { authorizedClient, registerUser, welcomeStored } from "../helpers/auth";
import { databaseReads } from "../helpers/database-reads";
import { resetDatabase } from "../helpers/db";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { defined } from "../helpers/defined";

const LOCATION = pageRoutePath("/settings/user/notifications");
const HTTP_OK = 200;
const SENT = 3;
const READ = 5;
const UNREAD = 2;

const data: NotificationData = {
  icon: "i-ph-bell",
  title: "Deploy finished",
  description: "v2.4.1 is live.",
  subject: {
    id: "inbox-deploys",
    labelKey: "deploys",
    category: { id: "inbox-test", labelKey: "test", icon: "i-ph-bell" },
  },
};

interface InboxRow {
  _id: string;
  title: string;
  isRead: boolean;
}

interface InboxPage {
  results: InboxRow[];
  total: number;
}

async function readInbox(
  client: AxiosInstance,
  query: Record<string, string | number>,
): Promise<InboxPage> {
  const response = await client.get<InboxPage>(`${LOCATION}/inbox`, {
    params: query,
  });
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return response.data;
}

describe("[integration] notifications inbox table", () => {
  let client: AxiosInstance;
  let userId: string;

  let baseline: Record<"all" | "unread" | "read", InboxPage["total"]>;

  const inbox = (query: Record<string, string | number>) =>
    readInbox(client, query);

  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
    userId = owner.userId;
    await welcomeStored(userId);
    baseline = {
      all: (await inbox({ limit: 1 })).total,
      unread: (await inbox({ limit: 1, filter_isRead: "is:false" })).total,
      read: (await inbox({ limit: 1, filter_isRead: "is:true" })).total,
    };
    internal.RegisterNotificationCategory.register(data.subject.category);
    internal.RegisterNotificationSubject.register(data.subject);

    for (let sent = 0; sent < SENT; sent++) {
      await new SendableNotification({
        ...data,
        title: `${data.title} #${sent + 1}`,
      }).toUser(userId);
    }
    const [first] = (await inbox({ limit: 1 })).results;
    const read = await client.put(
      `${LOCATION}/mark-read/${defined(first)._id}`,
    );
    expect(read.status, JSON.stringify(read.data)).to.equal(HTTP_OK);
  });

  it("pages the feed and counts what its read-state tab lists", async () => {
    const all = await inbox({ limit: 2, offset: 0 });
    expect(all.total).to.equal(baseline.all + SENT);
    expect(all.results).to.have.length(2);

    const unread = await inbox({ limit: 10, filter_isRead: "is:false" });
    expect(unread.total).to.equal(baseline.unread + SENT - 1);
    expect(unread.results.every((row) => !row.isRead)).to.equal(true);

    const read = await inbox({ limit: 10, filter_isRead: "is:true" });
    expect(read.total).to.equal(baseline.read + 1);
  });

  for (const filter of ["constructor", "toString", "__proto__"]) {
    it(`lists the whole inbox for the unrecognised filter ${filter}`, async () => {
      const unfiltered = await inbox({ limit: 10 });
      const filtered = await inbox({ limit: 10, filter_isRead: filter });
      expect(filtered.total).to.equal(unfiltered.total);
      expect(filtered.results).to.have.length(unfiltered.results.length);
    });
  }

  it("counts what 'Delete all' deletes in its dialog", async () => {
    const response = await client.get(`${LOCATION}/delete-all/confirm`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    expect(response.data.params).to.deep.equal({ count: baseline.all + SENT });
  });

  it("searches message keys and `$` param values as stored", async () => {
    const title = "$inbox.test.release.title";
    await new SendableNotification({
      ...data,
      title,
      params: { tag: "$v2-final" },
    }).toUser(userId);
    const search = async (query: Record<string, string>) => {
      const response = await client.get<InboxRow[]>(`${LOCATION}/list`, {
        params: query,
      });
      expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
      return response.data.map((row) => row.title);
    };

    expect(
      await search({ q: "release", keys: "inbox.test.release.title" }),
    ).to.deep.equal([title]);
    expect(await search({ q: "$v2" })).to.deep.equal([title]);
    expect(await search({ q: "release" })).to.deep.equal([]);
  });

  it("answers a page for a fractional or non-finite limit or offset, not a 500", async () => {
    const status = async (params: Record<string, string>) => {
      const response = await client.get(`${LOCATION}/list`, {
        params,
        validateStatus: () => true,
      });
      return response.status;
    };
    expect(await status({ limit: "1.5" })).to.equal(HTTP_OK);
    expect(await status({ offset: "1.5" })).to.equal(HTTP_OK);
    expect(await status({ limit: "Infinity" })).to.equal(HTTP_OK);
    expect(await status({ offset: "Infinity" })).to.equal(HTTP_OK);
  });

  it("undoes 'Mark all as read' through the batch it answers", async () => {
    const unreadBefore = (await inbox({ limit: 1, filter_isRead: "is:false" }))
      .total;
    const marked = await client.put(`${LOCATION}/mark-all-read`);
    expect(marked.status, JSON.stringify(marked.data)).to.equal(HTTP_OK);
    expect(marked.data.batchId).to.be.a("string");
    expect(marked.data.counts).to.include({ unread: 0 });
    expect(marked.data).not.to.have.property("ids");
    expect(
      (await inbox({ limit: 1, filter_isRead: "is:false" })).total,
    ).to.equal(0);

    const undone = await client.put(
      `${LOCATION}/mark-all-read/${marked.data.batchId}/undo`,
    );
    expect(undone.status, JSON.stringify(undone.data)).to.equal(HTTP_OK);
    expect(undone.data.ids).to.have.length(unreadBefore);
    expect(undone.data.counts).to.include({ unread: unreadBefore });
    expect(
      (await inbox({ limit: 1, filter_isRead: "is:false" })).total,
    ).to.equal(unreadBefore);
  });
});

describe("[integration] notifications inbox totals", () => {
  it("reads the rows and one total for All and for Unread (fails when either also runs the other's count)", async () => {
    await resetDatabase();
    const { userId, accessToken } = await registerUser();
    const client = authorizedClient(accessToken);
    await welcomeStored(userId);
    const feed = GetModel(UserNotificationsModel);
    await feed.deleteAll(userId);
    const store = (recipient: string, id?: string) =>
      feed.create({ ...buildNewUserNotification(recipient, data), id });
    for (let read = 0; read < READ; read++) {
      await feed.markAsRead((await store(userId))._id);
    }
    for (let unread = 0; unread < UNREAD; unread++) await store(userId);
    await feed.delete((await store(userId, "inbox-totals-dismissed"))._id);
    await store("inbox-totals-other-user");

    const tab = async (query: Record<string, string>) => {
      let total: number | undefined;
      const reads = await databaseReads(async () => {
        ({ total } = await readInbox(client, query));
      });
      return {
        total,
        reads: reads.filter(({ table }) => table === userNotificationsTableName)
          .length,
      };
    };

    expect(await tab({})).to.deep.equal({ total: READ + UNREAD, reads: 2 });
    expect(await tab({ filter_isRead: "is:false" })).to.deep.equal({
      total: UNREAD,
      reads: 2,
    });
    expect((await tab({ filter_isRead: "is:true" })).total).to.equal(READ);
  });
});

describe("[integration] notifications inbox search", () => {
  const KEYED = "$inbox.test.rollback.title";
  let client: AxiosInstance;

  const search = async (query: Record<string, string | number>) => {
    const { results, total } = await readInbox(client, { limit: 10, ...query });
    return { titles: results.map((row) => row.title), total };
  };

  before(async () => {
    await resetDatabase();
    const { userId, accessToken } = await registerUser();
    client = authorizedClient(accessToken);
    await welcomeStored(userId);
    const feed = GetModel(UserNotificationsModel);
    const store = (changes: Partial<NotificationData>) =>
      feed.create(buildNewUserNotification(userId, { ...data, ...changes }));
    await feed.markAsRead((await store({ title: "Deploy finished #1" }))._id);
    await store({ title: "Deploy finished #2" });
    await store({ title: "Deploy finished #3" });
    await store({ title: KEYED, params: { service: "Billing" } });
  });

  it("lists the rows whose text, params or message key contain it", async () => {
    for (const [text, title] of [
      ["FINISHED #2", "Deploy finished #2"],
      ["billing", KEYED],
      ["$inbox.test.Rollback", KEYED],
    ]) {
      expect(await search({ search: text }), text).to.deep.equal({
        titles: [title],
        total: 1,
      });
    }
    expect(await search({ search: "no such text" })).to.deep.equal({
      titles: [],
      total: 0,
    });
  });

  it("counts every match of the read-state tab, not the page's rows", async () => {
    const total = async (query: Record<string, string>) =>
      (await search({ search: "finished", limit: 1, ...query })).total;
    expect(await total({})).to.equal(3);
    expect(await total({ filter_isRead: "is:false" })).to.equal(2);
    expect(await total({ filter_isRead: "is:true" })).to.equal(1);
  });
});
