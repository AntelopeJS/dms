import type {
  AddQueryInput,
  OpResult,
  OpWarning,
  QueryStructure,
} from "@antelopejs/interface-dms-builder";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import {
  type ClassDeclaration,
  type Identifier,
  Node,
  type SourceFile,
} from "ts-morph";
import { stringConstant } from "./constant-value";
import { invalidConfig, notFound } from "./ops";
import { defaultEndpoint, queryRef } from "./query-emit";
import {
  checkCollisions,
  compileQuery,
  openModel,
  type OpenModel,
  withRouteLabel,
} from "./query-ops";
import { dropOrphanedModelMethod, emitQuery } from "./query-ops-emit";
import {
  buildQueryStructure,
  findQueryRoute,
  findQueryRoutes,
  routeGuards,
} from "./query-structure";
import { findResourceRecord } from "./resource-index";
import type { Transaction } from "./writable";

interface SyncContext {
  page: string;
  pageFile: SourceFile;
  pageClass: ClassDeclaration;
  transaction: Transaction;
}

/** A `const` or a function of the project `name` stands for, where a block may keep its address. */
function localDefinitions(name: Identifier): Node[] {
  return name
    .getDefinitionNodes()
    .filter(
      (definition) =>
        (Node.isVariableDeclaration(definition) ||
          Node.isFunctionDeclaration(definition)) &&
        !definition.getSourceFile().isDeclarationFile(),
    );
}

/** Adds to `found` every string the code of `node` spells, in the constants and functions it names too. */
function spelledStrings(
  node: Node,
  found: Set<string>,
  seen = new Set<Node>(),
): void {
  if (seen.has(node)) {
    return;
  }
  seen.add(node);
  for (const part of [node, ...node.getDescendants()]) {
    if (Node.isIdentifier(part)) {
      for (const definition of localDefinitions(part)) {
        spelledStrings(definition, found, seen);
      }
      continue;
    }
    const text = Node.isExpression(part) ? stringConstant(part) : undefined;
    if (text !== undefined) {
      found.add(text);
    }
  }
}

/**
 * Every string the page's blocks are written with, at any depth.
 *
 * A block points at its data by URL, so what a page still needs is discovered by
 * looking for that URL in the blocks as the save wrote them, a block the draft only
 * preserves and an option locked in code included.
 */
function blockStrings(pageClass: ClassDeclaration): Set<string> {
  const found = new Set<string>();
  for (const property of pageClass.getStaticProperties()) {
    spelledStrings(property, found);
  }
  return found;
}

/** Whether `address`, without its query string, is one `route` answers, a `:name` segment taking any value. */
function asksRoute(address: string, route: string): boolean {
  const asked = address.replace(/[?#].*$/s, "").split("/");
  const served = route.split("/");
  return (
    asked.length === served.length &&
    served.every((segment, at) =>
      segment.startsWith(":") ? asked[at] !== "" : asked[at] === segment,
    )
  );
}

/** Whether a block still reads this query's route. */
function isRead(context: SyncContext, query: QueryStructure): boolean {
  const route = pageRoutePath(context.page, query.endpoint);
  return [...blockStrings(context.pageClass)].some((address) =>
    asksRoute(address, route),
  );
}

/** A query already written on the page, by name. */
function existingByName(
  pageClass: ClassDeclaration,
): Map<string, QueryStructure> {
  const found = new Map<string, QueryStructure>();
  for (const route of findQueryRoutes(pageClass)) {
    const structure = buildQueryStructure(route);
    found.set(structure.name, structure);
  }
  return found;
}

function opaqueWarning(name: string, action: string): OpWarning {
  return {
    code: "query_opaque",
    message: `query "${name}" was edited by hand and is no longer one the builder can read; it was left as it is rather than ${action}`,
  };
}

function openFor(input: AddQueryInput): OpenModel | OpResult<never> {
  const record = findResourceRecord(input.resource);
  if (!record) {
    return notFound<never>(input.resource);
  }
  const opened = openModel(record);
  return opened ?? notFound<never>(input.resource);
}

/**
 * Write one query, replacing the route already serving that name.
 *
 * The method the previous route called on the same resource is the one it may
 * rewrite, so a query that was forked off a shared method keeps editing its own
 * fork rather than wandering back onto a method other code depends on.
 *
 * The route keeps the guards of the one it replaces, or those `guardsAt` holds for its
 * endpoint: a renamed query answers the same address, so the same people.
 */
function writeQuery(
  context: SyncContext,
  input: AddQueryInput,
  previous: QueryStructure | undefined,
  guardsAt: Map<string, string[]>,
): OpWarning[] | OpResult<never> {
  const opened = openFor(input);
  if ("ok" in opened) {
    return opened;
  }
  const compiled = compileQuery(input, opened.record);
  if ("ok" in compiled) {
    return compiled;
  }
  const route = previous
    ? findQueryRoute(context.pageClass, previous.name)
    : undefined;
  const spec =
    previous && route
      ? withRouteLabel(compiled, opened.record, previous, route.method)
      : compiled;
  const collision = checkCollisions(
    context.pageClass,
    opened.modelClass,
    spec,
    route?.method,
  );
  if (collision) {
    return collision;
  }
  const guards = route
    ? routeGuards(route.method)
    : guardsAt.get(spec.endpoint);
  route?.method.remove();
  const sameResource = previous?.resource === opened.record.ref;
  const target = emitQuery({
    pageClass: context.pageClass,
    pageFile: context.pageFile,
    opened,
    spec: { ...spec, guards },
    ref: queryRef(context.page, input.name),
    transaction: context.transaction,
    current: sameResource ? previous?.modelMethod : undefined,
  });
  if ("ok" in target) {
    return target;
  }
  if (
    previous?.resource !== undefined &&
    previous.modelMethod !== undefined &&
    (!sameResource || previous.modelMethod !== target.name)
  ) {
    dropOrphanedModelMethod(
      previous.resource,
      previous.modelMethod,
      context.transaction,
    );
  }
  return spec.chain.warnings ?? [];
}

/**
 * Remove a query the draft no longer carries, with the method it called.
 *
 * A query a block still reads is kept with a warning instead: a draft that
 * forgot to list a source would otherwise break that block. One whose endpoint
 * another query of the draft serves (`isReplaced`) goes, since the block reads
 * that one from then on.
 */
function removeQuery(
  context: SyncContext,
  current: QueryStructure,
  isReplaced: boolean,
): OpWarning[] {
  if (current.opaque) {
    return [opaqueWarning(current.name, "removed")];
  }
  if (!isReplaced && isRead(context, current)) {
    return [
      {
        code: "query_kept",
        message: `query "${current.name}" is not in the draft but a block on the page still reads ${pageRoutePath(context.page, current.endpoint)}, so it was kept`,
      },
    ];
  }
  const route = findQueryRoute(context.pageClass, current.name);
  route?.method.remove();
  if (current.resource && current.modelMethod) {
    dropOrphanedModelMethod(
      current.resource,
      current.modelMethod,
      context.transaction,
    );
  }
  return [];
}

function duplicateNames(drafts: AddQueryInput[]): string | undefined {
  const seen = new Set<string>();
  for (const draft of drafts) {
    if (seen.has(draft.name)) {
      return draft.name;
    }
    seen.add(draft.name);
  }
  return undefined;
}

/**
 * Bring the page's queries in line with the draft: write the ones it carries,
 * drop the generated ones it no longer does, and leave alone any a human has
 * taken over — reported as a warning rather than silently reverted or deleted.
 *
 * Nothing is committed here. The caller holds the transaction, so the blocks and
 * the data they read land in one write and one typecheck, or not at all.
 *
 * Removals run before writes: a draft that renames a query frees its name and
 * its endpoint, and writing first would collide with what it replaces.
 */
export function syncQueries(
  context: SyncContext,
  drafts: AddQueryInput[],
): OpWarning[] | OpResult<never> {
  const duplicate = duplicateNames(drafts);
  if (duplicate) {
    return invalidConfig<never>(
      `two queries in the draft are named "${duplicate}"; a page serves one route per name`,
    );
  }
  const current = existingByName(context.pageClass);
  const guardsAt = new Map(
    findQueryRoutes(context.pageClass).map(({ endpoint, method }) => [
      endpoint,
      routeGuards(method),
    ]),
  );
  const warnings: OpWarning[] = [];

  const kept = new Set(drafts.map((draft) => draft.name));
  const served = new Set(
    drafts
      .filter((draft) => !current.get(draft.name)?.opaque)
      .map((draft) => draft.endpoint ?? defaultEndpoint(draft.name)),
  );
  for (const [name, structure] of current) {
    if (!kept.has(name)) {
      warnings.push(
        ...removeQuery(context, structure, served.has(structure.endpoint)),
      );
    }
  }

  for (const draft of drafts) {
    const previous = current.get(draft.name);
    if (previous?.opaque) {
      warnings.push(opaqueWarning(draft.name, "rewritten"));
      continue;
    }
    const written = writeQuery(context, draft, previous, guardsAt);
    if ("ok" in written) {
      return written;
    }
    warnings.push(...written);
  }
  return warnings;
}
