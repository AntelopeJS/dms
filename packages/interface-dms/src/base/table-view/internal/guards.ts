import {
  HTTPResult,
  RawBody,
  type RequestContext,
} from "@antelopejs/interface-api";
import { assert as throwHttpAssert } from "@antelopejs/interface-api-util";
import { GetMetadata } from "@antelopejs/interface-core";
import {
  type DataControllerCallback,
  type DataControllerInstance,
  DefaultRoutes,
  GetDataControllerMeta,
} from "@antelopejs/interface-data-api";
import {
  type Parameters,
  Validation,
} from "@antelopejs/interface-data-api/components";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { AssertConnectionWritable } from "../../../connection-access";
import type { JsonValue } from "../../../json";
import type { GuardFn } from "../../types/guards";
import { fetchRowForGuard } from "../data-functions";
import { TableViewMeta } from "../meta";
import { DEFAULT_ROW_ID_FIELD } from "../options";
import { beginAuditedRowWrite, CREATED_ROW } from "./audit";
import { getTableViewMetaFor } from "./meta";
import { isNull, isObject, isString } from "../../../utils/internal/type-check";
import { normalizeToArray } from "./row-rules";

type GuardedActionName = "edit" | "delete" | "archive" | "restore" | "new";

/** The deepest nesting of arrays and objects a guard body may have, the body itself counted. */
const MAX_BODY_DEPTH = 64;

const JSON_PRIMITIVE = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const JSON_FIELDS = z.record(z.string(), z.unknown());

/**
 * Whether the arrays and objects below `members` nest more than `limit` levels
 * deep, `members` being the values of the level-1 container. It walks one level
 * at a time and stops at level `limit + 1`, so it neither recurses nor visits
 * what lies below that level.
 */
const nestsDeeperThan = (members: unknown[], limit: number) => {
  let level = [members];
  for (let depth = 1; level.length > 0; depth += 1) {
    if (depth > limit) return true;
    const below: unknown[][] = [];
    for (const values of level) {
      for (const value of values) {
        if (isObject(value) && !isNull(value)) below.push(Object.values(value));
      }
    }
    level = below;
  }
  return false;
};

/**
 * A copy of the arrays and objects below `entries`, the entries of the level-1
 * object, without recursion. A key named `__proto__` is left out at every depth,
 * as the top-level record parse leaves it out.
 */
const copyJsonFields = (entries: [string, unknown][]) => {
  const fields: Record<string, JsonValue> = {};
  const pending: [
    [string, unknown][],
    JsonValue[] | Record<string, JsonValue>,
  ][] = [[entries, fields]];
  for (let item = pending.pop(); item; item = pending.pop()) {
    const [members, target] = item;
    for (const [key, child] of members) {
      if (key === "__proto__") continue;
      let value: JsonValue;
      if (Array.isArray(child)) {
        value = [];
        pending.push([Object.entries(child), value]);
      } else if (isObject(child) && !isNull(child)) {
        value = {};
        pending.push([Object.entries(child), value]);
      } else {
        value = JSON_PRIMITIVE.parse(child);
      }
      if (Array.isArray(target)) target.push(value);
      else target[key] = value;
    }
  }
  return fields;
};

/**
 * The fields of a JSON object sent as text.
 *
 * @throws An HTTP 400 result when `text` is not JSON, when it is JSON but not
 * an object, and when it nests arrays and objects more than
 * {@link MAX_BODY_DEPTH} levels deep.
 */
const parseJsonObject = (text: string) => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throwHttpAssert(false, 400, "$dms.refusals.body.invalid_json");
  }
  const fields = JSON_FIELDS.safeParse(json);
  throwHttpAssert(fields.success, 400, "$dms.refusals.body.not_an_object");
  if (nestsDeeperThan(Object.values(fields.data), MAX_BODY_DEPTH)) {
    throw new HTTPResult(400, {
      message: "$dms.refusals.body.too_deep",
      params: { maxDepth: MAX_BODY_DEPTH },
    });
  }
  return copyJsonFields(Object.entries(fields.data));
};

/**
 * The values of a confirmation's fields, sent as the body of a delete,
 * archive or restore; unset when the request carried none.
 */
const parseConfirmValues = (raw: Buffer) =>
  raw.length === 0 ? undefined : parseJsonObject(raw.toString());

const isBodyObject = (raw: unknown): raw is Record<string, unknown> =>
  !!raw && typeof raw === "object";

/** @internal */
// oxlint-disable-next-line anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- The published permissive body decoder accepts transport values and returns module-owned fields without a fixed schema; narrowing either side would change its contract.
export const parseGuardBody = (raw: unknown): Record<string, unknown> => {
  if (Buffer.isBuffer(raw)) return parseJsonObject(raw.toString());
  if (isString(raw) && raw.length > 0) return parseJsonObject(raw);
  if (isBodyObject(raw)) return raw;
  return {};
};

/** The parameters each guarded action's route receives second. */
interface GuardedActionParams {
  edit: Parameters.EditParameters;
  delete: Parameters.DeleteParameters;
  archive: string[];
  restore: string[];
  new: Parameters.NewParameters;
}

/**
 * The controller a guarded route runs on: the instance `this` of its data
 * controller, whose class carries the table view's metadata.
 */
type GuardedController = globalThis.Parameters<typeof fetchRowForGuard>[0] & {
  constructor: ConstructorParameters<typeof TableViewMeta>[0];
};

/** The body each guarded action's route receives: a confirmation's raw bytes, or a write's parsed fields. */
interface GuardedActionBodies {
  edit: Validation.RequestBody;
  delete: Buffer;
  archive: Buffer;
  restore: Buffer;
  new: Validation.RequestBody;
}

/**
 * What each guarded action's route answers, as far as its after-write needs:
 * a write reads its row back, a confirmation hands nothing on.
 */
interface GuardedActionAnswers {
  edit: unknown;
  delete: void;
  archive: void;
  restore: void;
  new: { _id: string };
}

/** The work a guarded action runs once its route answered `A`. */
type AnsweredWork<A> = (answer: A) => void | Promise<void>;

interface GuardInvocationConfig<P, B, A = void> {
  invokeGuard: (
    controller: GuardedController,
    ctx: RequestContext,
    params: P,
    body: B,
    guard: GuardFn<any, unknown, any>,
  ) => Promise<void | AnsweredWork<A>>;
}

/** The stored column a table view reads its rows at: its `rowIdKey`'s `dbName`. */
const getIdField = (controller: GuardedController): string => {
  const meta = GetMetadata(controller.constructor, TableViewMeta);
  const rowIdKey = meta.options.rowIdKey || DEFAULT_ROW_ID_FIELD;
  return GetDataControllerMeta(controller).fields[rowIdKey]?.dbName || rowIdKey;
};

/**
 * The row stored under the primary key `key`, read back for an after-write.
 *
 * @throws When no row is stored under `key`.
 */
const readWrittenRow = async (controller: GuardedController, key: string) => {
  const row = await fetchRowForGuard(controller, key, DEFAULT_ROW_ID_FIELD);
  if (!row) throw new Error("the written row could not be read back");
  return row;
};

/** The guard adapter of each guarded action. */
type GuardInvocationConfigs = {
  [K in GuardedActionName]: GuardInvocationConfig<
    GuardedActionParams[K],
    GuardedActionBodies[K],
    GuardedActionAnswers[K]
  >;
};

const ACTION_GUARD_CONFIGS: GuardInvocationConfigs = {
  edit: {
    invokeGuard: async (controller, ctx, params, body, guard) => {
      const idField = getIdField(controller);
      const id = String(params.id);
      const current = await fetchRowForGuard(controller, id, idField);
      throwHttpAssert(current, 404, "$dms.refusals.table.row_not_found");
      const afterWrite = await guard.call(controller, ctx, {
        id,
        body,
        current,
      });
      if (!afterWrite) return undefined;
      const { _id: key } = current;
      throwHttpAssert(isString(key), 500, "Stored row has no primary key");
      return async () => afterWrite(await readWrittenRow(controller, key));
    },
  },
  delete: {
    invokeGuard: async (controller, ctx, params, body, guard) => {
      const ids = normalizeToArray(params.id);
      return guard.call(controller, ctx, {
        ids,
        values: parseConfirmValues(body),
      });
    },
  },
  archive: {
    invokeGuard: async (controller, ctx, params, body, guard) => {
      const ids = normalizeToArray(params);
      return guard.call(controller, ctx, {
        ids,
        values: parseConfirmValues(body),
      });
    },
  },
  restore: {
    invokeGuard: async (controller, ctx, params, body, guard) => {
      const ids = normalizeToArray(params);
      return guard.call(controller, ctx, {
        ids,
        values: parseConfirmValues(body),
      });
    },
  },
  new: {
    invokeGuard: async (controller, ctx, _params, body, guard) => {
      const afterWrite = await guard.call(controller, ctx, { body });
      if (!afterWrite) return undefined;
      return async (answer) =>
        afterWrite(await readWrittenRow(controller, answer._id));
    },
  },
};

const getGuardForAction = (
  controller: DataControllerInstance,
  actionName: GuardedActionName | "get",
): GuardFn<any, unknown, any> | undefined => {
  const meta = getTableViewMetaFor(controller);
  return meta.controllerGuards?.[actionName];
};

/** @internal */
export const guardedGetRoute = DefaultRoutes.WithGetGuard(
  async function (ctx, current, params) {
    await getGuardForAction(this, "get")?.call(this, ctx, {
      id: params.id,
      current,
    });
  },
);

function editedRowId(
  params: GuardedActionParams["new" | "edit"],
): string | undefined {
  return isObject(params) && "id" in params ? String(params.id) : undefined;
}

/**
 * The parameters a write route runs with: an edit reads its row at the column
 * the table view's row id key is stored in, as its guard reads it.
 */
function writtenParams<P extends GuardedActionParams["new" | "edit"]>(
  controller: GuardedController,
  params: P,
): P {
  if (!isObject(params) || !("id" in params)) return params;
  const idField = getIdField(controller);
  return {
    ...params,
    index: idField === DEFAULT_ROW_ID_FIELD ? undefined : idField,
  };
}

async function runAfterWrite(
  afterWrite: () => void | Promise<void>,
  actionName: GuardedActionName,
): Promise<void> {
  try {
    await afterWrite();
  } catch (error) {
    Logging.Error(
      `[dms] the ${actionName} guard's after-write work failed: ${String(error)}`,
    );
  }
}

/**
 * `baseRoute` behind the `actionName` guard, given the body the confirmation
 * answered: the route takes it after the arguments of `baseRoute`.
 *
 * @internal
 */
export const createGuardedConfirmRoute = <
  K extends "delete" | "archive" | "restore",
  O,
  R,
>(
  baseRoute: DataControllerCallback<
    O,
    R,
    [RequestContext, GuardedActionParams[K]]
  >,
  actionName: K,
): DataControllerCallback<
  O,
  R,
  [RequestContext, GuardedActionParams[K], Buffer]
> => {
  const config: GuardInvocationConfig<GuardedActionParams[K], Buffer> =
    ACTION_GUARD_CONFIGS[actionName];
  return {
    func: async function (
      this: GuardedController,
      ctx: RequestContext,
      params: GuardedActionParams[K],
      confirmBody: Buffer,
    ) {
      await AssertConnectionWritable(this.constructor);
      const guard = getGuardForAction(this, actionName);
      const afterWrite = guard
        ? await config.invokeGuard(this, ctx, params, confirmBody, guard)
        : undefined;
      const result = await baseRoute.func.call(this, ctx, params);
      if (afterWrite) await runAfterWrite(afterWrite, actionName);
      return result;
    },
    args: [...baseRoute.args, RawBody()],
    method: baseRoute.method,
  };
};

/**
 * `baseRoute` behind the `actionName` guard. A guard receives the body
 * parsed by `Validation.ParseBody`, so one that is not a JSON object is
 * refused with 400 before the guard runs, and the route then writes the body
 * as the guard left it. An edit's `baseRoute` receives the column the table
 * view's `rowIdKey` is stored in as `index`, so it writes the row the guard
 * judged.
 *
 * @internal
 */
export const createGuardedWriteRoute = <
  K extends "new" | "edit",
  O,
  R extends GuardedActionAnswers[K],
  Rest extends unknown[],
>(
  baseRoute: DataControllerCallback<
    O,
    R,
    [RequestContext, GuardedActionParams[K], Validation.WrittenBody, ...Rest]
  >,
  actionName: K,
): DataControllerCallback<
  O,
  R,
  [RequestContext, GuardedActionParams[K], Validation.WrittenBody, ...Rest]
> => {
  const config: GuardInvocationConfig<
    GuardedActionParams[K],
    Validation.RequestBody,
    GuardedActionAnswers[K]
  > = ACTION_GUARD_CONFIGS[actionName];
  return {
    func: async function (
      this: GuardedController,
      ctx: RequestContext,
      params: GuardedActionParams[K],
      body: Validation.WrittenBody,
      ...rest: Rest
    ) {
      await AssertConnectionWritable(this.constructor);
      const audit = await beginAuditedRowWrite(
        this,
        ctx,
        actionName === "new" ? "create" : "update",
        editedRowId(params),
      );
      const written = writtenParams(this, params);
      const guard = getGuardForAction(this, actionName);
      if (!guard) {
        const result = await baseRoute.func.call(
          this,
          ctx,
          written,
          body,
          ...rest,
        );
        audit.written(CREATED_ROW.safeParse(result).data?._id);
        return result;
      }
      const writtenBody = Validation.ParseBody(body);
      const afterWrite = await config.invokeGuard(
        this,
        ctx,
        params,
        writtenBody,
        guard,
      );
      const result = await baseRoute.func.call(
        this,
        ctx,
        written,
        writtenBody,
        ...rest,
      );
      audit.written(CREATED_ROW.safeParse(result).data?._id);
      if (afterWrite) await runAfterWrite(() => afterWrite(result), actionName);
      return result;
    },
    args: baseRoute.args,
    method: baseRoute.method,
  };
};
