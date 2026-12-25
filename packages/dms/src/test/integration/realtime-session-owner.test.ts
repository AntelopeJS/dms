import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { TenantMemberModel } from "@antelopejs/interface-dms/db";
import { GetModel } from "@antelopejs/interface-database-decorators";
import {
  tableViewPresenceTopic,
  tableViewRowTopic,
} from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { getPresenceTracker, getSessionInfo } from "../../realtime";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { createClient } from "../helpers/http";
import { RealtimeClient } from "../helpers/realtime-client";

const PAGE = "settings.workspace.members";
const TABLE = "/api/tables/members";
const PRESENCE = tableViewPresenceTopic(TABLE);
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;

/** A signed-in member with a tab open on the members page. */
interface Tab {
  user: RegisteredUser;
  stream: RealtimeClient;
  sessionId: string;
}

interface PresenceKey {
  pageId: string;
  topic: string;
  key: string;
}

const post = (
  accessToken: string,
  sessionId: string,
  path: string,
  body?: PresenceKey,
) =>
  authorizedClient(accessToken).post<unknown>(`/api/realtime${path}`, body, {
    headers: { "x-realtime-session": sessionId },
  });

async function openTab(): Promise<Tab> {
  const user = await registerUser({ owner: true });
  const stream = await RealtimeClient.open(user.accessToken);
  const sessionId = await stream.openSession();
  const subscribed = await post(
    user.accessToken,
    sessionId,
    `/subscribe/${PAGE}`,
  );
  expect(subscribed.data).to.include({ ok: true });
  return { user, stream, sessionId };
}

const presenceOf = (rowId: string): PresenceKey => ({
  pageId: PAGE,
  topic: PRESENCE,
  key: rowId,
});

const acquire = ({ user }: Tab, sessionId: string, rowId: string) =>
  post(user.accessToken, sessionId, "/acquire", presenceOf(rowId));

/** Reads the row as an edit form does, asking for its presence. */
async function readRow({ user }: Tab, sessionId: string, rowId: string) {
  const read = await authorizedClient(user.accessToken).get<unknown>(
    `${TABLE}/get`,
    {
      params: { id: rowId, _presence: "1" },
      headers: { "x-realtime-session": sessionId },
    },
  );
  expect(read.status, JSON.stringify(read.data)).to.equal(HTTP_OK);
}

async function editRow({ user }: Tab, sessionId: string, rowId: string) {
  const edited = await authorizedClient(user.accessToken).put<unknown>(
    `${TABLE}/edit`,
    { roleIds: [] },
    { params: { id: rowId }, headers: { "x-realtime-session": sessionId } },
  );
  expect(edited.status, JSON.stringify(edited.data)).to.equal(HTTP_OK);
}

async function holderIds(rowId: string): Promise<string[]> {
  const entries = await getPresenceTracker().snapshotForTopic(
    PRESENCE,
    DEFAULT_TENANT_ID,
  );
  return entries
    .filter((entry) => entry.rowId === rowId)
    .map((entry) => entry.actor.id);
}

describe("[integration] realtime sessions answer to their own user", () => {
  let holder: Tab;
  let other: Tab;
  let rowId: string;
  const opened: Tab[] = [];

  const open = async (): Promise<Tab> => {
    const tab = await openTab();
    opened.push(tab);
    return tab;
  };

  beforeEach(async () => {
    await resetDatabase();
    holder = await open();
    other = await open();
    const edited = await registerUser();
    const member = await GetModel(
      TenantMemberModel,
      DEFAULT_TENANT_ID,
    ).getByUser(edited.userId);
    if (!member) throw new Error("The edited account is no member");
    rowId = member._id;
  });

  afterEach(() => {
    for (const { stream } of opened.splice(0)) stream.close();
  });

  it("shows who holds a row without the id of their session", async () => {
    await acquire(holder, holder.sessionId, rowId);
    expect(await other.stream.receives("acquired", rowId)).to.equal(true);
    const late = await open();
    expect(await late.stream.receives("snapshot", rowId)).to.equal(true);

    expect(other.stream.frames().join("\n")).to.not.include(holder.sessionId);
    expect(late.stream.frames().join("\n")).to.not.include(holder.sessionId);
  });

  it("names the holder of a row alike when they open it and when they leave it", async () => {
    const heldBy = (type: string) =>
      other.stream
        .frames()
        .filter((frame) => frame.includes(`"${type}"`))
        .map((frame) => /"sessionId":"([^"]+)","since"/.exec(frame)?.[1]);
    await acquire(holder, holder.sessionId, rowId);
    await post(
      holder.user.accessToken,
      holder.sessionId,
      "/release",
      presenceOf(rowId),
    );
    expect(await other.stream.receives("released", rowId)).to.equal(true);

    expect(heldBy("acquired")).to.have.length(1);
    expect(heldBy("acquired")[0]).to.be.a("string");
    expect(heldBy("released")).to.deep.equal(heldBy("acquired"));
  });

  it("takes a session off its page for its own user only", async () => {
    await acquire(holder, holder.sessionId, rowId);

    const anonymous = await createClient().post<unknown>(
      "/api/realtime/unsubscribe",
      undefined,
      { headers: { "x-realtime-session": holder.sessionId } },
    );
    expect(anonymous.status).to.equal(HTTP_UNAUTHORIZED);
    const refused = await post(
      other.user.accessToken,
      holder.sessionId,
      "/unsubscribe",
    );
    expect(refused.data).to.deep.equal({ ok: false });
    expect(getSessionInfo(holder.sessionId)?.pageId).to.equal(PAGE);
    expect(await holderIds(rowId)).to.deep.equal([holder.user.userId]);

    const own = await post(
      holder.user.accessToken,
      holder.sessionId,
      "/unsubscribe",
    );
    expect(own.data).to.deep.equal({ ok: true });
    expect(getSessionInfo(holder.sessionId)?.pageId).to.equal(undefined);
    expect(await holderIds(rowId)).to.deep.equal([]);
  });

  it("leaves a session open when another user's page request names it", async () => {
    const subscribed = await post(
      other.user.accessToken,
      holder.sessionId,
      `/subscribe/${PAGE}`,
    );
    const acquired = await acquire(other, holder.sessionId, rowId);

    expect(subscribed.data).to.deep.equal({ ok: false, topics: [] });
    expect(acquired.data).to.deep.equal({ ok: false });
    expect(getSessionInfo(holder.sessionId)?.pageId).to.equal(PAGE);
    expect(holder.stream.frames().join("\n")).to.not.include("session-ended");
  });

  it("holds a row a table view reads for a session of the reader only", async () => {
    await readRow(other, "made-up-session", rowId);
    await readRow(other, holder.sessionId, rowId);
    expect(await holderIds(rowId)).to.deep.equal([]);

    await readRow(other, other.sessionId, rowId);
    expect(await holderIds(rowId)).to.deep.equal([other.user.userId]);
    other.stream.close();
    await holder.stream.receives("released", rowId);
    expect(await holderIds(rowId)).to.deep.equal([]);
  });

  it("frees on a table view's write the row its writer held, not another's", async () => {
    await acquire(holder, holder.sessionId, rowId);
    await editRow(other, holder.sessionId, rowId);
    expect(
      await holder.stream.receives(tableViewRowTopic(TABLE), "updated", rowId),
    ).to.equal(true);
    expect(await holderIds(rowId)).to.deep.equal([holder.user.userId]);

    await editRow(holder, holder.sessionId, rowId);
    expect(await holderIds(rowId)).to.deep.equal([]);
  });
});
