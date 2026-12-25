import type {
  MutationOpts,
  OpResult,
  ResourceRoute,
} from "@antelopejs/interface-dms-builder";
import {
  type Expression,
  Node,
  type ObjectLiteralElementLike,
  type ObjectLiteralExpression,
} from "ts-morph";
import { writeRoutesRefusal } from "./connection-access";
import { propertyKey } from "./constant-value";
import { ensureNamedImport } from "./emit";
import { unwrapExpression } from "./expression";
import { keepComments } from "./kept-comments";
import { getExtendsCall } from "./literals";
import { commit, invalidConfig, notFound, unsupported } from "./ops";
import {
  RESOURCE_ROUTES,
  type RouteMember,
  routeMapExpr,
  routeMembers,
  routesFromRouteMap,
  TABLE_VIEW_MODULE,
} from "./resource-emit";
import { checkVersion } from "./resource-guards";
import { findResourceRecord } from "./resource-index";
import { openResource } from "./resource-ops";
import { Transaction } from "./writable";

function isDmsRoute(node: Node | undefined): boolean {
  return (
    Node.isPropertyAccessExpression(node) &&
    node.getText().startsWith("TableViewRoutes.")
  );
}

function routeOf(key: string): ResourceRoute | undefined {
  return routesFromRouteMap([key], false).at(0);
}

function addsOnlyOwnKeys(spread: Expression): boolean {
  const type = spread.getType();
  return (
    type.isObject() &&
    !type.getStringIndexType() &&
    type.getProperties().every((property) => !routeOf(property.getName()))
  );
}

function authorMembers(
  map: ObjectLiteralExpression,
  routes: readonly ResourceRoute[],
): RouteMember[] | "unreadable" {
  const members: RouteMember[] = [];
  for (const property of map.getProperties()) {
    const member = authorMember(property, routes);
    if (member === "unreadable") return member;
    if (member !== "dms") members.push(member);
  }
  return members;
}

function authorMember(
  property: ObjectLiteralElementLike,
  routes: readonly ResourceRoute[],
): RouteMember | "dms" | "unreadable" {
  const text = property.getText();
  if (Node.isSpreadAssignment(property)) {
    const spread = property.getExpression();
    if (isDmsRoute(spread)) return "dms";
    return addsOnlyOwnKeys(spread) ? { text } : "unreadable";
  }
  const name = property.getNameNode();
  if (Node.isComputedPropertyName(name)) return "unreadable";
  const key = propertyKey(name);
  const route = routeOf(key);
  const replaced =
    route !== undefined &&
    (!routes.includes(route) ||
      (Node.isPropertyAssignment(property) &&
        isDmsRoute(property.getInitializer())));
  return replaced ? "dms" : { key, text };
}

function constantValueOr(map: Node): Node {
  const declaration = Node.isIdentifier(map)
    ? map.getDefinitionNodes()[0]
    : undefined;
  const initializer = Node.isVariableDeclaration(declaration)
    ? declaration.getInitializer()
    : undefined;
  return unwrapExpression(initializer ?? map);
}

function isDmsMap(map: Node): boolean {
  if (!Node.isObjectLiteralExpression(map)) return isDmsRoute(map);
  const members = authorMembers(map, RESOURCE_ROUTES);
  return members !== "unreadable" && members.length === 0;
}

function patchedRouteMap(
  map: Node,
  routes: readonly ResourceRoute[],
): string | undefined {
  const written = unwrapExpression(map);
  if (!Node.isObjectLiteralExpression(written)) {
    return isDmsMap(constantValueOr(map)) ? routeMapExpr(routes) : undefined;
  }
  const kept = authorMembers(written, routes);
  if (kept === "unreadable") return undefined;
  const keys = new Set(kept.map(({ key }) => key));
  const members = [
    ...routeMembers(routes).filter(({ key }) => !key || !keys.has(key)),
    ...kept,
  ];
  return keepComments(
    written.getText(),
    kept.length === 0
      ? routeMapExpr(routes)
      : `{ ${members.map(({ text }) => text).join(", ")} }`,
  );
}

const TABLE_VIEW_ROUTES_IMPORT = "TableViewRoutes";

/**
 * Rewrite the route map of a resource's DataController, the second argument of
 * its `extends` call. The members its author added stay; a map whose members
 * the builder cannot tell apart is refused as `unsupported`.
 */
export function configureResource(
  ref: string,
  patch: { routes?: ResourceRoute[] },
  opts?: MutationOpts,
): OpResult {
  const record = findResourceRecord(ref);
  if (!record) {
    return notFound(ref);
  }
  const opened = openResource(record);
  if (!opened) {
    return notFound(ref);
  }
  const stale = checkVersion(
    ref,
    opened.databaseFile,
    opened.dataApiFile,
    opts,
  );
  if (stale) {
    return stale;
  }
  if (!patch.routes) {
    return { ok: true, data: undefined, changes: [] };
  }
  if (patch.routes.length === 0) {
    return invalidConfig("a resource must expose at least one route");
  }
  const readOnly = writeRoutesRefusal(record, patch.routes);
  if (readOnly) {
    return invalidConfig(readOnly);
  }
  const extendsCall = getExtendsCall(opened.dataApiClass);
  const routeMap = extendsCall?.getArguments()[1];
  if (!extendsCall || !routeMap) {
    return unsupported("the DataController call has no route map to patch");
  }
  const patched = patchedRouteMap(routeMap, patch.routes);
  if (patched === undefined) {
    return unsupported(
      `the route map of "${ref}" holds code the builder cannot keep: change its routes in ${record.dataApiFile}`,
    );
  }
  const transaction = new Transaction(opened.project);
  transaction.track(opened.dataApiFile);
  routeMap.replaceWithText((writer) => {
    writer.queueIndentationLevel(0);
    writer.write(patched);
  });
  ensureNamedImport(
    opened.dataApiFile,
    TABLE_VIEW_ROUTES_IMPORT,
    TABLE_VIEW_MODULE,
  );
  return commit(transaction, undefined);
}
