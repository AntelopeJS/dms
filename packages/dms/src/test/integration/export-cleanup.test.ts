import { strict as assert } from "node:assert";
import { mock } from "node:test";
import { CROSS_INSTANCE } from "@antelopejs/interface-database";
import { GetModel } from "@antelopejs/interface-database-decorators";
import * as storage from "@antelopejs/interface-file-storage";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { DEFAULT_TENANT_ID } from "@antelopejs/interface-dms/constants";
import { ExportJobModel } from "@antelopejs/interface-dms/db/internal/exportJobs.model";
import { TenantMemberModel, TenantModel } from "@antelopejs/interface-dms/db";
import { ExportStatus } from "@antelopejs/interface-dms/base/types/export-status";
import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import { runSweepStaleExports } from "../../crons";
import { sweepStaleExportsAllTenants } from "../../utils";
import { authorizedClient, registerUser } from "../helpers/auth";
import {
  countRawDocuments,
  erasuresEnded,
  rawFieldsNaming,
  resetDatabase,
} from "../helpers/db";
import { captureErrors } from "../helpers/logging";

const TENANT = "export-cleanup-tenant";
const OTHER_TENANT = "export-cleanup-other";
const TTL_MS = 60_000;
const STALE = new Date(0);
const HTTP_OK = 200;
const ACCOUNT_DELETION = "/dms/pages/settings/user/profile/account-deletion";
const SWEEP_PAGE = 100;

async function storedJobs(): Promise<number> {
  return (await GetModel(ExportJobModel, CROSS_INSTANCE).getAll()).length;
}

describe("Export cleanup replay (MongoDB adapter)", () => {
  let model: ExportJobModel;
  let objects: Set<string>;

  function useStorageFake(
    deleteFile: (key: string) => Promise<void> = async (key) => {
      if (!objects.delete(key)) throw new Error("object missing");
    },
  ) {
    mock.restoreAll();
    mock.method(storage, "DeleteFile", deleteFile);
    mock.method(storage, "FileExists", async (key: string) => objects.has(key));
  }

  beforeEach(async () => {
    await resetDatabase();
    await GetModel(TenantModel).table.insert({ _id: TENANT }).run();
    model = GetModel(ExportJobModel, TENANT);
    objects = new Set(["old-file", "pending-file", "recent-file"]);
    useStorageFake();
    await model.table
      .insert([
        {
          _id: "old",
          status: ExportStatus.completed,
          updatedAt: STALE,
          resultPath: "old-file",
        },
        {
          _id: "pending",
          status: ExportStatus.pending,
          updatedAt: STALE,
          resultPath: "pending-file",
        },
        {
          _id: "recent",
          status: ExportStatus.completed,
          updatedAt: new Date(),
          resultPath: "recent-file",
        },
      ])
      .run();
  });

  afterEach(() => mock.restoreAll());

  it("allows concurrent sweeps without deleting pending or fresh exports", async () => {
    await Promise.all([
      sweepStaleExportsAllTenants(TTL_MS),
      sweepStaleExportsAllTenants(TTL_MS),
    ]);
    assert.equal(await model.get("old"), undefined);
    assert.ok(await model.get("pending"));
    assert.ok(await model.get("recent"));
    assert.deepEqual([...objects].sort(), ["pending-file", "recent-file"]);
  });

  it("retains failed storage cleanup and retries it on the next sweep", async () => {
    useStorageFake(async () => {
      throw new Error("storage unavailable");
    });
    await sweepStaleExportsAllTenants(TTL_MS);
    assert.ok(await model.get("old"));
    useStorageFake(async (key: string) => {
      objects.delete(key);
    });
    await sweepStaleExportsAllTenants(TTL_MS);
    assert.equal(await model.get("old"), undefined);
    assert.equal(objects.has("old-file"), false);
  });

  it("replays a committed object deletion with the database record still present", async () => {
    objects.delete("old-file");
    await sweepStaleExportsAllTenants(TTL_MS);
    assert.equal(await model.get("old"), undefined);
  });

  it("retains an upload whose completion failed for later cleanup", async () => {
    objects.add("failed-upload");
    await model.markAsFailed(
      "pending",
      new Error("completion failed"),
      "failed-upload",
    );
    assert.equal((await model.get("pending"))?.resultPath, "failed-upload");
    await model.markAsFailed("pending", new Error("cleanup retry failed"));
    assert.equal((await model.get("pending"))?.resultPath, "failed-upload");
    await model.update("pending", { updatedAt: STALE });
    await sweepStaleExportsAllTenants(TTL_MS);
    assert.equal(await model.get("pending"), undefined);
    assert.equal(objects.has("failed-upload"), false);
  });

  it("sweeps each tenant without crossing object or record scopes", async () => {
    await GetModel(TenantModel).table.insert({ _id: OTHER_TENANT }).run();
    const other = GetModel(ExportJobModel, OTHER_TENANT);
    await other.table
      .insert({
        _id: "other-old",
        status: ExportStatus.failed,
        updatedAt: STALE,
      })
      .run();
    await sweepStaleExportsAllTenants(TTL_MS);
    assert.equal(await other.get("other-old"), undefined);
    assert.ok(await model.get("pending"));
  });
});

describe("An export file the storage refuses to delete", () => {
  let files: Set<string>;
  let refused: Set<string>;
  let logged: ReturnType<typeof captureErrors>;

  beforeEach(async () => {
    await resetDatabase();
    files = new Set();
    refused = new Set();
    mock.method(storage, "DeleteFile", async (key: string) => {
      if (refused.has(key)) throw new Error("access denied");
      files.delete(key);
    });
    mock.method(storage, "FileExists", async (key: string) => files.has(key));
    logged = captureErrors();
  });

  afterEach(() => {
    logged.restore();
    mock.restoreAll();
  });

  async function storeExports(
    tenantId: string,
    ids: string[],
    { userId = "someone", updatedAt = new Date() } = {},
  ): Promise<void> {
    for (const id of ids) files.add(id);
    await GetModel(ExportJobModel, tenantId)
      .table.insert(
        ids.map((id) => ({
          _id: id,
          userId,
          json_context: JSON.stringify({ startedBy: userId }),
          status: ExportStatus.completed,
          updatedAt,
          resultPath: id,
        })),
      )
      .run();
  }

  function assertLogged(ids: string[]): void {
    const silent = ids.filter(
      (id) => !logged.messages.some((message) => message.includes(`'${id}'`)),
    );
    assert.deepEqual(silent, []);
  }

  async function assertNextSweepDeletesTheRest(): Promise<void> {
    refused.clear();
    await runSweepStaleExports();
    assert.deepEqual([...files], []);
    assert.equal(await storedJobs(), 0);
  }

  for (const count of [10, SWEEP_PAGE]) {
    it(`leaves no other stale export of any workspace behind when ${count} refused ones come first (fails when a refusal ends the run, or when the refused ones are read again)`, async () => {
      const stuck = Array.from({ length: count }, (_, i) => `a-stuck-${i}`);
      const others = Array.from({ length: SWEEP_PAGE }, (_, i) => `b-old-${i}`);
      await GetModel(TenantModel).insert([
        { _id: TENANT, name: "First" },
        { _id: OTHER_TENANT, name: "Second" },
      ]);
      await storeExports(TENANT, [...stuck, ...others], { updatedAt: STALE });
      await storeExports(OTHER_TENANT, ["c-old"], { updatedAt: STALE });
      refused = new Set(stuck);

      await runSweepStaleExports();

      assert.deepEqual([...files].sort(), [...stuck].sort());
      assertLogged(stuck);
      await assertNextSweepDeletesTheRest();
    });
  }

  it("lets the account go, and the next sweep deletes the file (fails when the deletion stops halfway, or when the kept job names the user)", async () => {
    await registerUser({ owner: true });
    const member = await registerUser();
    await GetModel(TenantModel).insert({ _id: OTHER_TENANT, name: "Second" });
    await applyTenantOwnership(
      GetModel(UserModel),
      member.userId,
      OTHER_TENANT,
      { roleIds: [], isTenantOwner: false, invitedBy: null },
    );
    const { userId } = member;
    await storeExports(DEFAULT_TENANT_ID, ["a-stuck", "b-first"], { userId });
    await storeExports(OTHER_TENANT, ["c-second"], { userId });
    refused = new Set(["a-stuck"]);

    const response = await authorizedClient(member.accessToken).post(
      ACCOUNT_DELETION,
      { password: member.password, confirmation: member.email },
    );

    assert.equal(response.status, HTTP_OK, JSON.stringify(response.data));
    assert.equal(await GetModel(UserModel).get(userId), undefined);
    for (const tenantId of [DEFAULT_TENANT_ID, OTHER_TENANT]) {
      const members = GetModel(TenantMemberModel, tenantId);
      assert.equal(await members.getByUser(userId), undefined);
    }
    await erasuresEnded();
    assert.equal(await countRawDocuments("user_erasures"), 0);
    assert.deepEqual(await rawFieldsNaming([userId]), []);
    assert.deepEqual([...files], ["a-stuck"]);
    assertLogged(["a-stuck"]);
    await assertNextSweepDeletesTheRest();
  });

  it("lets the workspace go, and the next sweep deletes the file (fails when the deletion stops halfway, or when the sweep reads only the workspaces that exist)", async () => {
    await GetModel(TenantModel).insert({ _id: TENANT, name: "First" });
    const others = Array.from({ length: SWEEP_PAGE }, (_, i) => `b-${i}`);
    await storeExports(TENANT, ["a-stuck", ...others], {
      userId: "refused-export-starter",
    });
    await GetModel(ExportJobModel, TENANT)
      .table.insert({ _id: "c-running", status: ExportStatus.pending })
      .run();
    refused = new Set(["a-stuck"]);

    await ExecuteHooks(Hook.TENANT_DELETED, TENANT);
    await GetModel(TenantModel).delete(TENANT);

    assert.deepEqual([...files], ["a-stuck"]);
    assert.equal(await storedJobs(), 1);
    assert.deepEqual(await rawFieldsNaming(["refused-export-starter"]), []);
    assertLogged(["a-stuck"]);
    await assertNextSweepDeletesTheRest();
  });
});
