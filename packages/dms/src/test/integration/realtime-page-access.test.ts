import { GetModel } from "@antelopejs/interface-database-decorators";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { RoleModel } from "@antelopejs/interface-dms/db/models";
import {
  NotifyMenuChanged,
  pageRoutePath,
} from "@antelopejs/interface-dms/page";
import { tableViewRowTopic } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { internal as tenantAccess } from "../../implementations/dms/tenant-access";
import { getRealtimeBroker, getSessionInfo } from "../../realtime";
import {
  authorizedClient,
  type RegisteredUser,
  registerUser,
} from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { denyingTenantGate } from "../helpers/page-access";
import { RealtimeClient } from "../helpers/realtime-client";

const PAGE = "settings.workspace.members";
const ROWS = tableViewRowTopic("/api/tables/members");
const ROLES = pageRoutePath("/settings/workspace/roles");
const GATE = denyingTenantGate("realtime-page-access", DEFAULT_TENANT_ID);

describe("[integration] realtime events of a page the member loses", () => {
  let owner: RegisteredUser;
  let roleId: string;
  let stream: RealtimeClient;
  let sessionId: string;

  const publishRow = (id: string) =>
    getRealtimeBroker().publish({
      topic: ROWS,
      type: "updated",
      payload: { ids: [id] },
      tenantId: DEFAULT_TENANT_ID,
      ts: Date.now(),
    });

  beforeEach(async () => {
    await resetDatabase();
    owner = await registerUser({ owner: true });
    [roleId] = await GetModel(RoleModel, DEFAULT_TENANT_ID).insert({
      name: "Reads the members",
      permissions: ["settings", "settings.workspace", PAGE],
    });
    const member = await registerUser({ roles_ids: [roleId] });
    stream = await RealtimeClient.open(member.accessToken);
    sessionId = await stream.openSession();
    const subscribed = await authorizedClient(member.accessToken).post<unknown>(
      `/api/realtime/subscribe/${PAGE}`,
      undefined,
      { headers: { "x-realtime-session": sessionId } },
    );
    expect(subscribed.data).to.include({ ok: true });
    await publishRow("row-before");
    expect(await stream.receives("row-before")).to.equal(true);
  });

  afterEach(() => {
    stream.close();
    tenantAccess.RegisterTenantAccessGate.unregister(GATE);
  });

  const closeGate = () => tenantAccess.RegisterTenantAccessGate.register(GATE);

  const losses = {
    "their role no longer opens it": async () => {
      const saved = await authorizedClient(owner.accessToken).put<unknown>(
        `${ROLES}/${roleId}`,
        { name: "Reads the members", permissions: [] },
      );
      expect(saved.status, JSON.stringify(saved.data)).to.be.below(300);
    },
    "their workspace is denied, announced to that workspace": async () => {
      closeGate();
      await NotifyMenuChanged(DEFAULT_TENANT_ID);
    },
    "their workspace is denied, announced to every workspace": async () => {
      closeGate();
      await NotifyMenuChanged();
    },
  };

  for (const [reason, lose] of Object.entries(losses)) {
    it(`stop once ${reason}`, async () => {
      await lose();

      expect(await stream.receives("session-ended", sessionId)).to.equal(true);
      await publishRow("row-after");
      expect(stream.frames().join("\n")).to.not.include("row-after");
    });
  }

  it("keep coming after a menu change that leaves them the page", async () => {
    await NotifyMenuChanged(DEFAULT_TENANT_ID);
    await NotifyMenuChanged();
    expect(await stream.receives("menu:all", "menu-changed")).to.equal(true);
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(getSessionInfo(sessionId)?.pageId).to.equal(PAGE);
    await publishRow("row-kept");
    expect(await stream.receives("row-kept")).to.equal(true);
  });
});
