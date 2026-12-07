import type { AuthGuardKind } from "@antelopejs/interface-dms/internal/route-stamps";
import type { DoctorSource } from "./findings";

/** One guard a route carries, read from the stamp of its provider. */
export interface GuardRecord {
  kind: AuthGuardKind;
  /** The permission an `AuthUserWithPermission` requires, `undefined` when its target resolves to none. */
  permissionId?: string;
  /** The table action a table-view route checks for the caller, and the permission ids that action carries on the mounted views. */
  tableAction?: { id: string; permissionIds: string[] };
}

/**
 * Why callers no guard admitted may reach a route. `public-page`: the
 * controller of a page declared with `publicAccess: true` serves it.
 */
export type PublicBy = "public-page";

/** The functions `DefaultRoutes` of `@antelopejs/interface-data-api` offers, as it names them. */
export const DEFAULT_ROUTE_NAMES = [
  "get",
  "list",
  "new",
  "edit",
  "delete",
] as const;

export type DefaultRouteName = (typeof DEFAULT_ROUTE_NAMES)[number];

/** A route registered in `handler` or `websocket` mode. */
export interface RouteRecord {
  /** `METHOD /location`, the method in upper case. */
  subject: string;
  method: string;
  location: string;
  source: DoctorSource;
  guards: GuardRecord[];
  /** Set when the route takes callers no guard admitted by design, and why. */
  publicBy?: PublicBy;
  /** The `DefaultRoutes` function the route mounts for a data controller. */
  defaultRoute?: DefaultRouteName;
  /** Full id of the page whose own route path is the longest prefix of the route's location. */
  ownerPage?: string;
}

/** A call to a route that a block option or an action makes: the URL as declared, and its method. */
export interface RouteCall {
  url: string;
  method: string;
}

/** A custom row action, custom button or page header button that declared a gate and calls a route. */
export interface ActionRecord {
  kind: "row-action" | "button" | "header-button";
  name: string;
  /** The permission id the gate resolves to. */
  gateId: string;
  call: RouteCall;
}

export interface PageRecord {
  fullId: string;
  /** Block options `fetchUrl` and `submitUrl` at any depth, extensions included. */
  blockCalls: RouteCall[];
  actions: ActionRecord[];
}

/** A data controller and what the field checks read of it. */
export interface DataControllerRecord {
  name: string;
  /** The table class name, such as `Order`. */
  tableName: string;
  source: DoctorSource;
  /** Its model property is injected by a provider that reads no request, so every tenant reads one model. */
  modelFixed: boolean;
  /** Fields declared with `@Select`. */
  selectFields: string[];
  /** The `defaultGranted` permission that lets every member read the select route, when there is one. */
  selectGrantedBy?: string;
  mountsExport: boolean;
  /** Fields declared with `@Exported`. */
  exportedFields: string[];
  /** Fields some TableView over the controller shows as a visible column. */
  visibleColumns: string[];
  /** TableViews mounted over the controller. */
  mountedViews: number;
  /** Full ids of the pages that mount a TableView over the controller. */
  pages: string[];
}

/** Everything the checks read, as plain data: the registries are touched once, to build it. */
export interface Inventory {
  saasMode: boolean;
  routes: RouteRecord[];
  pages: PageRecord[];
  dataControllers: DataControllerRecord[];
}
