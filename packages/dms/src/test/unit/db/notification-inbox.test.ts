import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import type { NotificationTone } from "@antelopejs/interface-dms/notifications/types";
import { UserNotificationsModel } from "../../../db/models";
import { resolveNotificationTone } from "../../../utils";
import { defined } from "../../helpers/defined";

const USER_ID = "notification-inbox-user";
const OTHER_USER_ID = "notification-inbox-other-user";
const CATEGORY_ID = "system";
const SUBJECT_ID = "general";
const NOTIFICATION_COUNT = 3;

const model = GetModel(UserNotificationsModel);

async function seed(userId: string, title: string): Promise<string> {
  const created = await model.create({
    userId,
    icon: "i-ph-bell",
    title,
    description: "",
    categoryId: CATEGORY_ID,
    subjectId: SUBJECT_ID,
    tone: "warning",
  });
  return created._id;
}

async function clear(): Promise<void> {
  for (const userId of [USER_ID, OTHER_USER_ID]) {
    await model.table.getAll(userId, "userId").delete().run();
  }
}

describe("[unit] user notifications — inbox filters, counts and undo", () => {
  beforeEach(clear);

  after(clear);

  it("stores the tone of a notification", async () => {
    const id = await seed(USER_ID, "toned");
    expect((await model.get(id))?.tone).to.equal("warning");
  });

  it("answers a created notification as a later read gives it (fails if the live event and the inbox show two versions of one row)", async () => {
    const created = await model.create({
      userId: USER_ID,
      icon: "i-ph-bell",
      title: "$inbox.title",
      description: "$inbox.description",
      categoryId: CATEGORY_ID,
      subjectId: SUBJECT_ID,
      params: { count: 2 },
      id: "notification-inbox-created",
    });

    expect(await model.get(created._id)).to.deep.include(created);
    expect(created).to.include({ isRead: false, linkTo: null, tone: null });
  });

  it("filters the feed to unread rows and counts both tabs", async () => {
    const ids = await Promise.all(
      Array.from({ length: NOTIFICATION_COUNT }, (_, index) =>
        seed(USER_ID, `n${index}`),
      ),
    );
    await model.markAsRead(ids[0]);

    const unread = await model.getFeedPage(
      USER_ID,
      { readState: "unread" },
      10,
      0,
    );
    expect(unread.map((row) => row._id)).to.have.members(ids.slice(1));
    expect(await model.countFeed(USER_ID)).to.deep.equal({
      all: NOTIFICATION_COUNT,
      unread: NOTIFICATION_COUNT - 1,
    });
  });

  it("marks one notification unread again", async () => {
    const id = await seed(USER_ID, "reopen");
    await model.markAsRead(id);
    await model.markAsUnread(id);

    expect((await model.get(id))?.isRead).to.equal(false);
  });

  it("undoes mark-all-read: reopens what it read, and only that", async () => {
    const readId = await seed(USER_ID, "already read");
    await model.markAsRead(readId);
    const unreadIds = [await seed(USER_ID, "a"), await seed(USER_ID, "b")];
    const foreignId = await seed(OTHER_USER_ID, "foreign");

    const { batchId, ids } = await model.markAllAsRead(USER_ID);
    expect(ids).to.have.members(unreadIds);
    expect(await model.countUnread(USER_ID)).to.equal(0);

    expect(
      await model.undoMarkAllAsRead(OTHER_USER_ID, defined(batchId)),
    ).to.have.lengthOf(0);
    const reopened = await model.undoMarkAllAsRead(USER_ID, defined(batchId));
    expect(reopened).to.have.members(unreadIds);
    expect(await model.countUnread(USER_ID)).to.equal(unreadIds.length);
    expect((await model.get(readId))?.isRead).to.equal(true);
    expect((await model.get(foreignId))?.isRead).to.equal(false);
  });
});

describe("[unit] user notifications — visible reads", () => {
  beforeEach(clear);
  after(clear);

  it("lists and queries what the dismissed filter used to keep", async () => {
    const kept = [
      await seed(USER_ID, "first"),
      await seed(OTHER_USER_ID, "foreign"),
      await seed(USER_ID, "second"),
    ];
    const dismissed = await seed(USER_ID, "dismissed");
    await model.table.get(dismissed).update({ isDismissed: true }).run();

    expect((await model.getAll()).map((row) => row._id)).to.have.members(kept);
    expect(
      (await model.getBy("userId", USER_ID)).map((row) => row._id),
    ).to.have.members([kept[0], kept[2]]);
    expect(await model.getBy("userId", "nobody")).to.deep.equal([]);
  });
});

describe("[unit] user notifications — inbox filters, counts and undo, batches", () => {
  beforeEach(clear);
  after(clear);

  it("undoes mark-all-read past 500 notifications", async () => {
    const count = 501;
    const now = new Date();
    await model.table
      .insert(
        Array.from({ length: count }, (_, index) => ({
          userId: USER_ID,
          icon: "i-ph-bell",
          title: `bulk ${index}`,
          description: "",
          categoryId: CATEGORY_ID,
          subjectId: SUBJECT_ID,
          isRead: false,
          groupId: null,
          createdAt: now,
          updatedAt: now,
        })),
      )
      .run();

    const { batchId } = await model.markAllAsRead(USER_ID);
    expect(await model.countUnread(USER_ID)).to.equal(0);
    const reopened = await model.undoMarkAllAsRead(USER_ID, defined(batchId));
    expect(reopened).to.have.length(count);
    expect(await model.countUnread(USER_ID)).to.equal(count);
  });

  it("undoes mark-all-read for every copy of a shared notification", async () => {
    const groupId = "notification-inbox-group";
    const shared = (userId: string) =>
      model.create({
        userId,
        icon: "i-ph-bell",
        title: "shared",
        description: "",
        categoryId: CATEGORY_ID,
        subjectId: SUBJECT_ID,
        groupId,
      });
    const own = await shared(USER_ID);
    const copy = await shared(OTHER_USER_ID);

    const { batchId } = await model.markAllAsRead(USER_ID);
    expect((await model.get(copy._id))?.isRead).to.equal(true);

    expect(
      await model.undoMarkAllAsRead(USER_ID, defined(batchId)),
    ).to.deep.equal([own._id]);
    expect((await model.get(copy._id))?.isRead).to.equal(false);
  });

  it("leaves out of the undo a notification changed since", async () => {
    const [kept, toggled] = [
      await seed(USER_ID, "kept"),
      await seed(USER_ID, "toggled"),
    ];
    const { batchId } = await model.markAllAsRead(USER_ID);
    await model.markAsUnread(toggled);
    await model.markAsRead(toggled);

    expect(
      await model.undoMarkAllAsRead(USER_ID, defined(batchId)),
    ).to.deep.equal([kept]);
    expect((await model.get(toggled))?.isRead).to.equal(true);
  });

  it("returns no batch when nothing was unread", async () => {
    expect(await model.markAllAsRead(USER_ID)).to.deep.equal({
      batchId: null,
      ids: [],
    });
  });
});

describe("[unit] user notifications — inbox filters, counts and undo, badge", () => {
  beforeEach(clear);
  after(clear);

  describe("unread badge", () => {
    async function seedToned(
      title: string,
      tone?: NotificationTone,
    ): Promise<string> {
      const created = await model.create({
        userId: USER_ID,
        icon: "i-ph-bell",
        title,
        description: "",
        categoryId: CATEGORY_ID,
        subjectId: SUBJECT_ID,
        tone,
      });
      return created._id;
    }

    it("counts the unread rows in the tone of the most important one", async () => {
      await seedToned("info", "neutral");
      await seedToned("good news", "success");
      const risk = await seedToned("risk", "error");
      await seedToned("not you?", "warning");
      await model.markAsRead(await seedToned("read risk", "error"));

      expect(await model.unreadBadge(USER_ID)).to.deep.equal({
        count: 4,
        tone: "error",
      });

      await model.markAsRead(risk);
      expect(await model.unreadBadge(USER_ID)).to.deep.equal({
        count: 3,
        tone: "warning",
      });
    });

    it("weighs an untoned unread row as the inbox draws it", async () => {
      await seedToned("info", "neutral");
      const untoned = await seedToned("untoned");
      const tone = resolveNotificationTone(null, false);

      expect(await model.unreadBadge(USER_ID)).to.deep.equal({
        count: 2,
        tone,
      });
      expect(tone).to.equal("primary");

      await model.markAsRead(untoned);
      expect(await model.unreadBadge(USER_ID)).to.deep.equal({
        count: 1,
        tone: "neutral",
      });
    });

    it("shows no badge once every notification is read", async () => {
      await seedToned("risk", "error");
      await model.markAllAsRead(USER_ID);

      expect(await model.unreadBadge(USER_ID)).to.deep.equal({ count: 0 });
      expect(await model.countFeedWithUnreadTone(USER_ID)).to.deep.equal({
        all: 1,
        unread: 0,
      });
    });

    it("gives the whole feed's totals with the unread tone", async () => {
      await seedToned("good news", "success");
      await model.markAsRead(await seedToned("read risk", "error"));

      expect(await model.countFeedWithUnreadTone(USER_ID)).to.deep.equal({
        all: 2,
        unread: 1,
        unreadTone: "success",
      });
    });
  });
});
