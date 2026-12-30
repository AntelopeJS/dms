import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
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
import { TenantMemberModel } from "../dist/db/index.js";

const stageSchema = z.object({
  stage: z.string(),
  args: z.array(z.unknown()).optional(),
});

const nestedExprSchema = z.object({
  stages: z.array(stageSchema),
});

const filterFuncSchema = z.object({
  args: z.tuple([z.tuple([z.number()]), nestedExprSchema]),
});

const recordSchema = z.record(z.string(), z.unknown());

/** @type {Record<string, Array<Record<string, unknown>>>} */
let tables = { users: [], tenant_members: [] };

/**
 * Evaluates a `@antelopejs/interface-database` expression stage list against a row.
 *
 * @param {Array<{ stage: string, args?: unknown[] }>} stages
 * @param {Map<number, unknown>} env
 * @returns {unknown}
 */
function evalStages(stages, env) {
  /** @type {unknown} */
  let acc;
  for (const { stage, args = [] } of stages) {
    switch (stage) {
      case "arg":
        acc = env.get(z.number().parse(args[0]));
        break;
      case "obj_index": {
        const obj = recordSchema.safeParse(acc);
        const key = z.string().parse(args[0]);
        acc = obj.success ? obj.data[key] : undefined;
        break;
      }
      case "constant":
        acc = args[0];
        break;
      case "eq":
        acc = acc === resolveArg(args[0], env);
        break;
      case "and":
        acc = Boolean(acc) && Boolean(resolveArg(args[0], env));
        break;
      case "arr_includes":
        acc = Array.isArray(acc) && acc.includes(resolveArg(args[0], env));
        break;
      case "not":
        acc = !acc;
        break;
      default:
        throw new Error(`Unsupported query expression stage: ${stage}`);
    }
  }
  return acc;
}

/**
 * @param {unknown} arg
 * @param {Map<number, unknown>} env
 * @returns {unknown}
 */
function resolveArg(arg, env) {
  const nested = nestedExprSchema.safeParse(arg);
  if (nested.success) {
    return evalStages(nested.data.stages, env);
  }
  return arg;
}

ImplementInterface(
  { CloseCursor, ReadCursor, RunQuery },
  {
    RunQuery: async (stages) => {
      const tableStage = stages.find((s) => s.stage === "table");
      const tableId = z.string().parse(tableStage?.options?.id);
      let rows = [...(tables[tableId] ?? [])];
      for (const stage of stages) {
        if (stage.stage === "filter") {
          const fn = filterFuncSchema.parse(stage.args[0]);
          const [paramId] = fn.args[0];
          const body = fn.args[1].stages;
          rows = rows.filter((row) =>
            Boolean(evalStages(body, new Map([[paramId, row]]))),
          );
        }
        if (stage.stage === "count") {
          return rows.length;
        }
      }
      return rows;
    },
    ReadCursor: async () => [],
    CloseCursor: async () => undefined,
  },
);

await RegisterSchema(CORE_SCHEMA_NAME);
await RegisterSchema(TENANT_SCHEMA_NAME);

const userModel = GetModel(UserModel);
const memberModel = GetModel(TenantMemberModel, "workspace-a");

beforeEach(() => {
  tables = {
    users: [
      { _id: "u1", owner: true },
      { _id: "u2", owner: true },
      { _id: "u3", owner: false },
      { _id: "u4", owner: null },
      { _id: "u5" },
    ],
    tenant_members: [
      { _id: "workspace-a:u1", userId: "u1", isTenantOwner: true },
      { _id: "workspace-a:u2", userId: "u2", isTenantOwner: true },
      { _id: "workspace-a:u3", userId: "u3", isTenantOwner: false },
      { _id: "workspace-a:u4", userId: "u4", isTenantOwner: null },
      { _id: "workspace-a:u5", userId: null, isTenantOwner: true },
    ],
  };
});

await test("UserModel.countOwnersExcluding counts all owners for [] and excludes listed ids", async () => {
  assert.equal(await userModel.countOwnersExcluding([]), 2);
  assert.equal(await userModel.countOwnersExcluding(["u1"]), 1);
  assert.equal(await userModel.countOwnersExcluding(["u1", "u2"]), 0);
  assert.equal(await userModel.countOwnersExcluding(["u3", "missing"]), 2);

  tables.users = [];
  assert.equal(await userModel.countOwnersExcluding([]), 0);
});

await test("TenantMemberModel.countOwnersExcluding counts all owners for [] and excludes listed userIds", async () => {
  assert.equal(await memberModel.countOwnersExcluding([]), 3);
  assert.equal(await memberModel.countOwnersExcluding(["u1"]), 2);
  assert.equal(await memberModel.countOwnersExcluding(["u1", "u2"]), 1);
  assert.equal(await memberModel.countOwnersExcluding(["u3", "missing"]), 3);

  tables.tenant_members = [];
  assert.equal(await memberModel.countOwnersExcluding([]), 0);
});
