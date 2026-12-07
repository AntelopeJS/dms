import {
  getRegisteredRouteHandlers,
  type ParameterProvider,
  type RouteHandler,
} from "@antelopejs/interface-api";
import { GetMetadata } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import {
  type GuardStamp,
  readGuardStamp,
} from "@antelopejs/interface-dms/internal/route-stamps";
import { TableViewMeta } from "@antelopejs/interface-dms/base/table-view";
import { permissionIdOf } from "../implementations/dms/guards";
import { isFunction } from "@antelopejs/interface-dms/utils/internal/type-check";
import { z } from "zod";
import {
  DEFAULT_ROUTE_NAMES,
  type DefaultRouteName,
  type GuardRecord,
} from "./inventory";

/** The route modes whose handlers answer a caller: the others run around them. */
const SERVING_MODES: ReadonlySet<string> = new Set(["handler", "websocket"]);

/** A route handler the doctor reads, with the id its registry gave it. */
export interface ServingRoute {
  id: string;
  handler: RouteHandler;
}

/** Every registered route that answers a caller, in registration order. */
export function servingRoutes(): ServingRoute[] {
  return getRegisteredRouteHandlers().filter(({ handler }) =>
    SERVING_MODES.has(handler.mode),
  );
}

const ProviderHolder = z.object({
  provider: z
    .custom<ParameterProvider>((value) => isFunction(value))
    .optional(),
});

/**
 * The providers that run before the handler: its parameters', its
 * controller's properties' (the page guard is `user`) and a class guard's,
 * which sits under a symbol key of the properties.
 */
function providersOf(handler: RouteHandler): ParameterProvider[] {
  const { properties } = handler;
  const keyed = [...handler.parameters, ...Object.values(properties)].map(
    (holder) => ProviderHolder.safeParse(holder),
  );
  const symbolKeyed = Object.getOwnPropertySymbols(properties).map((key) =>
    ProviderHolder.safeParse(
      Object.getOwnPropertyDescriptor(properties, key)?.value,
    ),
  );
  return [...keyed, ...symbolKeyed].flatMap(({ data }) =>
    data?.provider ? [data.provider] : [],
  );
}

function tableActionOf(
  handler: RouteHandler,
  actionId: string,
): GuardRecord["tableAction"] {
  const meta = GetMetadata(handler.controller, TableViewMeta);
  return { id: actionId, permissionIds: meta.actionPermissionIds(actionId) };
}

function guardRecord(handler: RouteHandler, stamp: GuardStamp): GuardRecord {
  return {
    kind: stamp.guard,
    ...(stamp.target !== undefined && {
      permissionId: permissionIdOf(stamp.target),
    }),
    ...(stamp.tableAction !== undefined && {
      tableAction: tableActionOf(handler, stamp.tableAction),
    }),
  };
}

/** The guards a route runs, read from the stamps of its providers. */
export function guardsOf(handler: RouteHandler): GuardRecord[] {
  return providersOf(handler).flatMap((provider) => {
    const stamp = readGuardStamp(provider);
    return stamp ? [guardRecord(handler, stamp)] : [];
  });
}

/**
 * The `DefaultRoutes` function the route is, `undefined` for any other route: a
 * data controller mounts it, so the controller carries a table, and the
 * callback is one of its endpoints, which interface-data-api names `get`,
 * `list`, `new`, `edit` or `delete`.
 */
export function defaultRouteOf(
  handler: RouteHandler,
): DefaultRouteName | undefined {
  const name = DEFAULT_ROUTE_NAMES.find(
    (known) => known === handler.callback.name,
  );
  if (name === undefined) return undefined;
  const meta = GetMetadata(handler.controller, DataAPIMeta);
  const mounted = Object.values(meta.endpoints).some(
    (entry) => entry.callback.func === handler.callback,
  );
  return mounted ? name : undefined;
}
