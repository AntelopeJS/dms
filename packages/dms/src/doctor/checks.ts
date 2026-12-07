import {
  DOCTOR_CHECKS,
  type DoctorCheck,
  type DoctorFinding,
} from "./findings";
import type {
  DataControllerRecord,
  DefaultRouteName,
  GuardRecord,
  Inventory,
  RouteRecord,
} from "./inventory";
import { actionCalls, blockCalls, pagesReaching } from "./resolve-calls";

const PRIMARY_KEY = "_id";

const DEFAULT_ROUTE_REPLACEMENT: Record<DefaultRouteName, string> = {
  get: "Get",
  list: "List",
  new: "New",
  edit: "Edit",
  delete: "Delete",
};

function isAuthGuard(guard: GuardRecord): boolean {
  return guard.kind !== "IfAuthUser";
}

/** A route no auth guard protects and nothing marks public. */
function isUnguarded(route: RouteRecord): boolean {
  return !route.guards.some(isAuthGuard) && route.publicBy === undefined;
}

function isUnderGate(permissionId: string, gateId: string): boolean {
  return permissionId === gateId || permissionId.startsWith(`${gateId}.`);
}

/** Whether one guard of a route checks the gate: the owner, the permission or a table action at or under it. */
function guardChecks(guard: GuardRecord, gateId: string): boolean {
  if (guard.kind === "AuthOwnerOnly") return true;
  if (guard.permissionId !== undefined) {
    return isUnderGate(guard.permissionId, gateId);
  }
  return (
    guard.tableAction?.permissionIds.every((id) => isUnderGate(id, gateId)) ??
    false
  );
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)].sort();
}

function unguardedRoute(inventory: Inventory): DoctorFinding[] {
  return inventory.routes.filter(isUnguarded).map((route) => ({
    check: "unguarded-route",
    subject: route.subject,
    source: route.source,
    message: `Anyone can call ${route.subject}, signed in or not: it carries no auth guard.`,
    fix: "Guard the route or its controller with an auth guard such as AuthUserWithPermission.",
    pages: pagesReaching(inventory, route),
  }));
}

function actionPermissionUnchecked(inventory: Inventory): DoctorFinding[] {
  const unchecked = actionCalls(inventory).filter(
    ({ route, action }) =>
      action !== undefined &&
      !route.guards.some((guard) => guardChecks(guard, action.gateId)),
  );
  const byRoute = Map.groupBy(unchecked, ({ route }) => route);
  return [...byRoute].map(([route, calls]) => {
    const gates = unique(
      calls.flatMap(({ action }) => (action ? [action.gateId] : [])),
    );
    const names = unique(
      calls.flatMap(({ action }) =>
        action ? [`${action.kind} "${action.name}"`] : [],
      ),
    );
    return {
      check: "action-permission-unchecked",
      subject: route.subject,
      source: route.source,
      message: `The permission on ${names.join(", ")} only hides it: ${route.subject} does not check ${gates.join(", ")}, so any caller its guards admit can call it.`,
      fix: `Guard the route with AuthUserWithPermission(<the action or component>) so it checks ${gates.join(", ")}.`,
      pages: unique(calls.map(({ page }) => page)),
    };
  });
}

function blockUrlUnguarded(inventory: Inventory): DoctorFinding[] {
  const reached = blockCalls(inventory).filter(({ route }) =>
    isUnguarded(route),
  );
  const routes = [...new Set(reached.map(({ route }) => route))];
  return routes.map((route) => ({
    check: "block-url-unguarded",
    subject: route.subject,
    source: route.source,
    message: `A block of a page calls ${route.subject}, which carries no auth guard: anyone can call it.`,
    fix: "Guard the route the block calls with an auth guard such as AuthUserWithPermission.",
    pages: pagesReaching(inventory, route),
  }));
}

function defaultRoutes(inventory: Inventory): DoctorFinding[] {
  return inventory.routes.flatMap((route) => {
    if (route.defaultRoute === undefined) return [];
    return [
      {
        check: "default-routes" as const,
        subject: route.subject,
        source: route.source,
        message: `${route.subject} is a DefaultRoutes endpoint: it checks no permission and no field access, so any caller can read or change the table's rows.`,
        fix: `Mount TableViewRoutes.${DEFAULT_ROUTE_REPLACEMENT[route.defaultRoute]} instead: it checks the caller's permission and field access.`,
        pages: pagesReaching(inventory, route),
      },
    ];
  });
}

function untenantedModel(inventory: Inventory): DoctorFinding[] {
  if (!inventory.saasMode) return [];
  return inventory.dataControllers
    .filter((controller) => controller.modelFixed)
    .map((controller) => ({
      check: "untenanted-model",
      subject: controller.tableName,
      source: controller.source,
      message: `${controller.name} reads ${controller.tableName} through one model for every tenant, so a tenant can read the rows of another.`,
      fix: "Register the table in the dms-tenant schema and inject it with @TenantScopedModel, so each tenant reads its own rows.",
      pages: controller.pages,
    }));
}

function fieldFindings(
  inventory: Inventory,
  check: DoctorCheck,
  fields: (
    controller: DataControllerRecord,
  ) => Omit<DoctorFinding, "check" | "source" | "pages">[],
): DoctorFinding[] {
  return inventory.dataControllers.flatMap((controller) =>
    fields(controller).map((finding) => ({
      ...finding,
      check,
      source: controller.source,
      pages: controller.pages,
    })),
  );
}

function selectFieldDefaultGranted(inventory: Inventory): DoctorFinding[] {
  return fieldFindings(
    inventory,
    "select-field-default-granted",
    (controller) => {
      const { selectGrantedBy } = controller;
      if (selectGrantedBy === undefined) return [];
      return controller.selectFields.map((field) => ({
        subject: `${controller.name}.${field}`,
        message: `The select route of ${controller.name} answers ${field} to every member, because ${selectGrantedBy} is granted to every member.`,
        fix: `Remove @Select from ${field}, or stop granting ${selectGrantedBy} to every member.`,
      }));
    },
  );
}

function exportedFieldHidden(inventory: Inventory): DoctorFinding[] {
  return fieldFindings(inventory, "exported-field-hidden", (controller) => {
    if (!controller.mountsExport || controller.mountedViews === 0) return [];
    return controller.exportedFields
      .filter(
        (field) =>
          field !== PRIMARY_KEY && !controller.visibleColumns.includes(field),
      )
      .map((field) => ({
        subject: `${controller.name}.${field}`,
        message: `The export of ${controller.name} writes ${field}, which no table view over it shows as a visible column: a member who may export receives a value the dashboard never shows.`,
        fix: `Show ${field} in a visible column, or remove @Exported from it.`,
      }));
  });
}

/** One pure function per check, over the inventory the registries were read into. */
export const CHECKS: Record<
  DoctorCheck,
  (inventory: Inventory) => DoctorFinding[]
> = {
  "unguarded-route": unguardedRoute,
  "action-permission-unchecked": actionPermissionUnchecked,
  "block-url-unguarded": blockUrlUnguarded,
  "default-routes": defaultRoutes,
  "untenanted-model": untenantedModel,
  "select-field-default-granted": selectFieldDefaultGranted,
  "exported-field-hidden": exportedFieldHidden,
};

/** Every finding of every check, unsorted and unsuppressed. */
export function runChecks(inventory: Inventory): DoctorFinding[] {
  return DOCTOR_CHECKS.flatMap((check) => CHECKS[check](inventory));
}
