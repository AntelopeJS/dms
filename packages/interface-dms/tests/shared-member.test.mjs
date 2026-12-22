import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ImplementInterface } from "@antelopejs/interface-core";
import { WriteObservers } from "@antelopejs/interface-database";
import {
  CloseCursor,
  ReadCursor,
  RunQuery,
} from "@antelopejs/interface-database/query";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { TENANT_SCHEMA_NAME } from "../dist/constants.js";
import { TenantMemberModel } from "../dist/db/index.js";
import {
  forgetWrittenMembers,
  withSharedMember,
} from "../dist/db/internal/shared-member.js";

const USER = "member-1";
const TENANT = "workspace-a";
const CALLER = { userId: USER, tenantId: TENANT };
const WRITTEN = ["writer"];

/** @typedef {{ _id: string, userId: string, roleIds: string[], isTenantOwner: boolean }} Row */

/** @type {Row | undefined} */
let stored;
/** @type {Array<() => Promise<void>>} */
let interceptions = [];
let reads = 0;

/**
 * @param {string[]} roleIds
 * @returns {Row}
 */
function storedRow(roleIds) {
  return { _id: "row-1", userId: USER, roleIds, isTenantOwner: false };
}

ImplementInterface(
  { CloseCursor, ReadCursor, RunQuery },
  {
    RunQuery: async (stages) => {
      const stage = stages.at(-1)?.stage;
      if (stage === "insert") throw new Error("duplicate key");
      if (stage === "update") {
        stored = storedRow(WRITTEN);
        return 1;
      }
      reads += 1;
      const row = structuredClone(stored);
      await interceptions.shift()?.();
      return row;
    },
    ReadCursor: async () => [],
    CloseCursor: async () => undefined,
  },
);

await RegisterSchema(TENANT_SCHEMA_NAME);
WriteObservers.register(forgetWrittenMembers);

const model = GetModel(TenantMemberModel, TENANT);
const roles = async () => (await model.getByUser(USER))?.roleIds;

beforeEach(() => {
  stored = storedRow(["reader"]);
  interceptions = [];
  reads = 0;
});

afterEach(() => {
  assert.equal(interceptions.length, 0, "every interception ran");
});

await test("a read that fails is asked again (fails when the failure or no answer is kept)", async () => {
  interceptions.push(async () => {
    throw new Error("the database is down");
  });
  await withSharedMember(CALLER, async () => {
    await assert.rejects(roles(), /the database is down/);
    assert.deepEqual(await roles(), ["reader"]);
    assert.deepEqual(await roles(), ["reader"]);
  });
  assert.equal(reads, 2);
});

await test("a member who joins from another process is found (fails when a missing row is kept)", async () => {
  stored = undefined;
  await withSharedMember(CALLER, async () => {
    assert.equal(await roles(), undefined);
    stored = storedRow(["joined"]);
    await assert.rejects(model.insert(storedRow(["late"])), /duplicate key/);
    assert.deepEqual(await roles(), ["joined"]);
  });
});

await test("a write that lands while the row is read is seen by the next read (fails when a read in flight keeps the row of before the write)", async () => {
  interceptions.push(async () => {
    await model.update("row-1", { roleIds: WRITTEN });
  });
  await withSharedMember(CALLER, async () => {
    assert.deepEqual(await roles(), ["reader"]);
    assert.deepEqual(await roles(), WRITTEN);
  });
});

await test("each reader gets its own row (fails when two readers share an object)", async () => {
  await withSharedMember(CALLER, async () => {
    for (let reader = 0; reader < 3; reader++) {
      const member = await model.getByUser(USER);
      assert.ok(member instanceof TenantMemberModel.tableClass);
      assert.deepEqual(member.roleIds, ["reader"]);
      member.roleIds.push("changed");
      member.isTenantOwner = true;
      assert.equal((await model.getByUser(USER)).isTenantOwner, false);
    }
  });
  assert.equal(reads, 1);
});

await test("reads outside a request are never shared (fails when a row is kept without a request, or for a visitor's)", async () => {
  await roles();
  await withSharedMember({ userId: undefined, tenantId: TENANT }, roles);
  await roles();
  assert.equal(reads, 3);
});
