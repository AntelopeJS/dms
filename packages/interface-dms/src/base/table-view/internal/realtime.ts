import {
  Context,
  Parameter,
  type RequestContext,
} from "@antelopejs/interface-api";
import { Logging } from "@antelopejs/interface-core/logging";
import type { DataControllerCallback } from "@antelopejs/interface-data-api";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { GetMetadata } from "@antelopejs/interface-core";
import { AuthUser } from "../../../auth";
import { CORE_SCHEMA_NAME } from "../../../constants";
import type { User } from "../../../auth/db";
import { RegisterPageTopic } from "../../../realtime";
import { getRequestTenantId } from "../../../request-tenant";
import { getControllerLocation, getTableViewMetaFor } from "./meta";
import { realtimeMutationListeners } from "./realtime-listeners";
import {
  type RealtimeMutationContext,
  type RealtimeMutationEventType,
  internal,
  tableViewPresenceTopic,
  tableViewRowTopic,
} from "../realtime";
import { isNumber, isString } from "../../../utils/internal/type-check";

const REALTIME_SESSION_HEADER = "x-realtime-session";
/** @internal */
export const REALTIME_PRESENCE_QUERY = "_presence";
/** @internal */
export const REALTIME_PRESENCE_ACQUIRE_VALUE = "1";
const PARAMS_INDEX = 1;
const BULK_IDS_ARG_INDEX = 1;

/**
 * Bind the topics of the table view served at `controllerLocation` to the page
 * it is placed on. Called from the builder's `onCreated`, so the module whose
 * page it is owns them.
 *
 * @internal
 */
export function registerTableViewPageTopics(
  pageId: string,
  controllerLocation: string,
): void {
  RegisterPageTopic(pageId, tableViewRowTopic(controllerLocation));
  RegisterPageTopic(pageId, tableViewPresenceTopic(controllerLocation));
}

/**
 * Bind the topics a table view's `realtimeTopic` names to the page it is
 * placed on, so a session on that page may subscribe to them.
 *
 * @internal
 */
export function registerTableViewCustomTopics(
  pageId: string,
  topic: string | string[] | undefined,
): void {
  if (!topic) return;
  for (const entry of Array.isArray(topic) ? topic : [topic]) {
    RegisterPageTopic(pageId, entry);
  }
}

async function dispatchRealtimeMutation(
  context: RealtimeMutationContext,
  archived: boolean | undefined,
): Promise<void> {
  try {
    await internal.PublishMutation(context, archived);
  } catch (error) {
    Logging.Error(
      `[DMS] Realtime mutation of '${context.controllerLocation}' could not be published:`,
      error,
    );
  }
  for (const listener of realtimeMutationListeners.values()) {
    try {
      await listener(context);
    } catch (error) {
      Logging.Error(
        `[DMS] Realtime mutation listener failed for '${context.controllerLocation}':`,
        error,
      );
    }
  }
}

/** Whether a route's answer is an object whose fields can be read by name. */
const isFieldBag = (result: unknown): result is Record<string, unknown> =>
  !!result && typeof result === "object";

/** The ids a route's answer names. */
interface AnsweredIds {
  /** The id of the row the route answered with. */
  row: string[];
  /** The ids of the rows an import created. */
  imported: string[];
}

function answeredIds(result: unknown, idKey: string): AnsweredIds {
  if (isFieldBag(result)) {
    const id = Object.hasOwn(result, idKey) ? result[idKey] : undefined;
    return {
      row: isString(id) ? [id] : [],
      imported: Array.isArray(result.ids) ? result.ids.filter(isString) : [],
    };
  }
  return { row: [], imported: [] };
}

/**
 * The ids a write changed, read from the route's arguments (the request
 * context, the route's parameters, then the rest) or from its answer.
 */
type IdExtractor<P> = (
  args: readonly [RequestContext, P, ...unknown[]],
  answered: AnsweredIds,
) => string[];

/** @internal */
export const extractFromResult: IdExtractor<unknown> = (_args, answered) =>
  answered.row;

/** @internal */
export const extractImportedIds: IdExtractor<unknown> = (_args, answered) =>
  answered.imported;

/** @internal */
export const extractSingleParamId: IdExtractor<{ id?: string } | undefined> = (
  args,
) => {
  const params = args[PARAMS_INDEX];
  return params?.id ? [params.id] : [];
};

/** @internal */
export const extractMultiParamId: IdExtractor<
  { id?: string | string[] } | undefined
> = (args) => {
  const params = args[PARAMS_INDEX];
  if (!params?.id) return [];
  return Array.isArray(params.id) ? params.id : [params.id];
};

/** @internal */
export const extractBulkArgIds: IdExtractor<string | string[] | undefined> = (
  args,
) => {
  const ids = args[BULK_IDS_ARG_INDEX];
  if (!ids) return [];
  return Array.isArray(ids) ? ids : [ids];
};

const isRealtimeEnabled = (target: {
  constructor: ConstructorParameters<typeof DataAPIMeta>[0];
}): boolean => getTableViewMetaFor(target).options.realtime !== false;

/**
 * The tenant a table's realtime events are published for: the request's,
 * unless the table's rows live in the schema every tenant shares.
 */
const realtimeTenantOf = (
  target: { constructor: ConstructorParameters<typeof DataAPIMeta>[0] },
  ctx: RequestContext,
): string | undefined =>
  GetMetadata(target.constructor, DataAPIMeta).schemaName === CORE_SCHEMA_NAME
    ? undefined
    : getRequestTenantId(ctx);

const CHANGED_COUNT_KEYS: ["deleted", "archivedCount", "restoredCount"] = [
  "deleted",
  "archivedCount",
  "restoredCount",
];

/**
 * Whether a write reports changing no row: its row rules refused every id,
 * or none existed. Broadcasting its ids would have every session watching
 * the table (the caller included) drop rows that are still there.
 *
 * @internal
 */
export const reportsNoChange = (result: unknown): boolean => {
  if (isNumber(result)) return result === 0;
  if (isFieldBag(result)) {
    const counts = CHANGED_COUNT_KEYS.map((key) => result[key]).filter(
      (value): value is number => typeof value === "number",
    );
    return counts.length > 0 && counts.every((count) => count === 0);
  }
  return false;
};

interface MutationConfig<P> {
  eventType: RealtimeMutationEventType;
  extractIds: IdExtractor<P>;
  /** The route answers how many rows it changed, not a row. */
  counted?: boolean;
  /** The route archives the rows (`true`) or restores them (`false`). */
  archived?: boolean;
}

type RealtimeController = {
  constructor: ConstructorParameters<typeof DataAPIMeta>[0];
};

/**
 * `baseRoute` (a write behind its permission check) followed by the realtime
 * broadcast of the rows it changed: the route takes the request context, the
 * realtime session header and the user after the arguments of `baseRoute`.
 *
 * @internal
 */
export function withRealtimeMutation<O, R, P, B>(
  config: MutationConfig<P>,
  baseRoute: DataControllerCallback<O, R, [RequestContext, P, B, User]>,
): DataControllerCallback<
  O,
  R,
  [RequestContext, P, B, User, RequestContext, string | undefined, User]
> {
  return {
    method: baseRoute.method,
    args: [
      ...baseRoute.args,
      Context(),
      Parameter(REALTIME_SESSION_HEADER, "header"),
      AuthUser(),
    ],
    func: async function (this: RealtimeController, ...routeArgs) {
      const [routeCtx, params, body, routeUser, ctx, sessionId, user] =
        routeArgs;
      const result = await baseRoute.func.call(
        this,
        routeCtx,
        params,
        body,
        routeUser,
      );
      if (!isRealtimeEnabled(this)) return result;
      const meta = getTableViewMetaFor(this);
      const idKey = meta.options.rowIdKey || "_id";
      const ids = config.extractIds(
        [routeCtx, params, body, routeUser],
        answeredIds(result, idKey),
      );
      if (ids.length === 0 && config.eventType !== "created") return result;
      if (config.counted && reportsNoChange(result)) return result;
      await dispatchRealtimeMutation(
        {
          controllerLocation: getControllerLocation(this),
          rowIdKey: idKey,
          eventType: config.eventType,
          ids,
          sessionId,
          actor: { id: user._id, displayName: user.name || user.email },
          tenantId: realtimeTenantOf(this, ctx),
        },
        config.archived,
      );
      return result;
    },
  };
}

/**
 * `baseRoute` (a read behind its permission check) that also takes the
 * presence of the session on the row it reads when the request asks: the
 * route takes the request context, the realtime session header, the presence
 * query and the user after the arguments of `baseRoute`.
 *
 * @internal
 */
export function withPresenceAcquire<O, R, P extends { id?: string }>(
  baseRoute: DataControllerCallback<O, R, [RequestContext, P, User]>,
): DataControllerCallback<
  O,
  R,
  [
    RequestContext,
    P,
    User,
    RequestContext,
    string | undefined,
    string | undefined,
    User,
  ]
> {
  return {
    method: baseRoute.method,
    args: [
      ...baseRoute.args,
      Context(),
      Parameter(REALTIME_SESSION_HEADER, "header"),
      Parameter(REALTIME_PRESENCE_QUERY, "query"),
      AuthUser(),
    ],
    func: async function (this: RealtimeController, ...routeArgs) {
      const [routeCtx, params, routeUser, ctx, sessionId, presenceFlag, user] =
        routeArgs;
      const result = await baseRoute.func.call(
        this,
        routeCtx,
        params,
        routeUser,
      );
      if (
        presenceFlag !== REALTIME_PRESENCE_ACQUIRE_VALUE ||
        !sessionId ||
        !isRealtimeEnabled(this)
      ) {
        return result;
      }
      if (!params.id) return result;
      const meta = getTableViewMetaFor(this);
      try {
        await internal.AcquirePresence({
          controllerLocation: getControllerLocation(this),
          rowIdKey: meta.options.rowIdKey || "_id",
          sessionId,
          rowId: params.id,
          actor: { id: user._id, displayName: user.name || user.email },
          tenantId: realtimeTenantOf(this, ctx),
        });
      } catch (error) {
        Logging.Error(
          `[DMS] Realtime presence on '${getControllerLocation(this)}' could not be acquired:`,
          error,
        );
      }
      return result;
    },
  };
}
