import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ImplementInterface } from "@antelopejs/interface-core";
import {
  CloseCursor,
  ReadCursor,
  RunQuery,
} from "@antelopejs/interface-database/query";
import {
  GetModel,
  RegisterSchema,
} from "@antelopejs/interface-database-decorators";
import { z } from "zod";
import { UserModel } from "../dist/auth/db/index.js";
import { CORE_SCHEMA_NAME, TENANT_SCHEMA_NAME } from "../dist/constants.js";
import { Hook, RegisterHook, UnregisterHook } from "../dist/hooks.js";
import { applyAdmittedTenantOwnership } from "../dist/internal/tenant-ownership.js";

const TENANT = "workspace-hooks";
const USER_ID = "user-1";

const recordSchema = z.record(z.string(), z.unknown());
const atomicOpSchema = z.object({
  nextRevision: z.string().optional(),
  patch: recordSchema.optional(),
});

/** @type {Record<string, unknown> | undefined} */
let storedMember;
/** @type {Record<string, unknown> | undefined} */
let storedLifecycle;
/** @type {Array<() => void>} */
let onBeforeRead = [];
/** @type {Array<{ hook: string, payload: unknown }>} */
let fired = [];
/** @type {Array<() => void>} */
let unregisters = [];

/**
 * @param {string | undefined} last
 * @param {unknown[] | undefined} args
 */
function handleLifecycleQuery(last, args) {
  if (last === "insert") {
    storedLifecycle = structuredClone(recordSchema.parse(args?.[0]));
    return [storedLifecycle._id];
  }
  if (last === "atomicMutation") {
    const op = atomicOpSchema.parse(args?.[1]);
    storedLifecycle = {
      ...storedLifecycle,
      ...op.patch,
      revision: op.nextRevision ?? storedLifecycle?.revision,
    };
    return "applied";
  }
  return structuredClone(storedLifecycle);
}

/**
 * @param {string | undefined} last
 * @param {unknown[] | undefined} args
 */
function handleMemberQuery(last, args) {
  if (last === "insert") {
    storedMember = structuredClone(recordSchema.parse(args?.[0]));
    return [storedMember._id];
  }
  if (last === "update") {
    storedMember = {
      ...storedMember,
      ...recordSchema.parse(args?.[0]),
    };
    return 1;
  }
  onBeforeRead.shift()?.();
  return structuredClone(storedMember);
}

ImplementInterface(
  { CloseCursor, ReadCursor, RunQuery },
  {
    RunQuery: async (stages) => {
      const table = stages.find((s) => s.stage === "table")?.options?.id;
      const terminal = stages.at(-1);
      if (table === "tenant_lifecycle") {
        return handleLifecycleQuery(terminal?.stage, terminal?.args);
      }
      if (table === "tenant_members") {
        return handleMemberQuery(terminal?.stage, terminal?.args);
      }
      return undefined;
    },
    ReadCursor: async () => [],
    CloseCursor: async () => undefined,
  },
);

await RegisterSchema(CORE_SCHEMA_NAME);
await RegisterSchema(TENANT_SCHEMA_NAME);

const userModel = GetModel(UserModel);

beforeEach(() => {
  storedMember = undefined;
  storedLifecycle = undefined;
  onBeforeRead = [];
  fired = [];
  unregisters = [];

  for (const hook of [
    Hook.MEMBER_BEING_ADDED,
    Hook.MEMBER_ADDED,
    Hook.MEMBER_BEING_CHANGED,
  ]) {
    const handler = (/** @type {unknown} */ payload) => {
      fired.push({ hook, payload: structuredClone(payload) });
    };
    RegisterHook(hook, handler);
    unregisters.push(() => UnregisterHook(hook, handler));
  }
});

afterEach(() => {
  for (const release of unregisters) release();
});

await test("new member without deliveryId fires MEMBER_BEING_ADDED and MEMBER_ADDED with matching payload", async () => {
  await applyAdmittedTenantOwnership(userModel, USER_ID, TENANT, {
    roleIds: ["editor"],
    isTenantOwner: true,
  });

  const expectedPayload = {
    tenantId: TENANT,
    userId: USER_ID,
    isTenantOwner: true,
  };
  assert.deepEqual(fired, [
    { hook: Hook.MEMBER_BEING_ADDED, payload: expectedPayload },
    { hook: Hook.MEMBER_ADDED, payload: expectedPayload },
  ]);
});

await test("concurrent addition switches to MEMBER_BEING_CHANGED and skips MEMBER_ADDED", async () => {
  onBeforeRead = [
    () => undefined,
    () => {
      storedMember = {
        _id: `${TENANT}:${USER_ID}`,
        userId: USER_ID,
        roleIds: ["viewer"],
        isTenantOwner: false,
      };
    },
  ];

  await applyAdmittedTenantOwnership(userModel, USER_ID, TENANT, {
    roleIds: ["editor"],
    isTenantOwner: true,
  });

  assert.equal(
    fired.some((entry) => entry.hook === Hook.MEMBER_BEING_CHANGED),
    true,
  );
  assert.equal(
    fired.some((entry) => entry.hook === Hook.MEMBER_ADDED),
    false,
  );
});

await test("deliveryId skips MEMBER_BEING_ADDED and MEMBER_ADDED", async () => {
  await applyAdmittedTenantOwnership(userModel, USER_ID, TENANT, {
    roleIds: ["viewer"],
    isTenantOwner: false,
    deliveryId: "invite-1",
  });

  assert.deepEqual(fired, []);
});
