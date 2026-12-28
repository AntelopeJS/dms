import type {
  RemoveConnectionStep,
  RemoveModuleStep,
} from "@antelopejs/interface-dms-builder";
import { Node, type ObjectLiteralExpression, SyntaxKind } from "ts-morph";
import { literalString, propertyKey } from "./constant-value";
import {
  type ConfigDraft,
  ENV_OVERRIDES,
  IMPORT_OVERRIDES,
  MODULES,
  objectAt,
  propertyNamed,
  refuse,
  replace,
} from "./project-config";
import {
  mayNameSource,
  moduleEntries,
  writtenModules,
} from "./project-config-readers";

const ENVIRONMENTS = "environments";
const LINE_REST = /^[ \t]*/;
const LEADING_COMMA = /,[ \t]*$/;

function lineBounds(text: string, start: number, end: number) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const newline = text.indexOf("\n", end);
  const lineEnd = newline === -1 ? text.length : newline;
  return { lineStart, lineEnd };
}

/** Removes a property or an array element, with its comma: its whole line when it has one to itself. */
export function removeNode(draft: ConfigDraft, node: Node): void {
  const text = draft.file.getFullText();
  const comma = node.getNextSiblingIfKind(SyntaxKind.CommaToken);
  let start = node.getStart();
  let end = comma?.getEnd() ?? node.getEnd();
  if (!comma) {
    start -= LEADING_COMMA.exec(text.slice(0, start))?.[0].length ?? 0;
  }
  const { lineStart, lineEnd } = lineBounds(text, start, end);
  const alone =
    text.slice(lineStart, start).trim() === "" &&
    text.slice(end, lineEnd).trim() === "";
  if (alone) {
    start = lineStart;
    end = Math.min(lineEnd + 1, text.length);
  } else if (comma) {
    end += LINE_REST.exec(text.slice(end))?.[0].length ?? 0;
  }
  replace(draft, start, end, "");
}

/** Removes `key` from the object at `path`. */
export function removeProperty(
  draft: ConfigDraft,
  path: string[],
  key: string,
): void {
  const owner =
    objectAt(draft, path) ?? refuse(`could not find ${path.join(".")}`);
  removeNode(
    draft,
    propertyNamed(owner, key) ??
      refuse(`could not find ${[...path, key].join(".")}`),
  );
}

/** Where the configuration declares modules and overrides: its root, then each environment. */
function scopesOf(draft: ConfigDraft): string[][] {
  const environments = objectAt(draft, [ENVIRONMENTS])?.getProperties() ?? [];
  return [
    [],
    ...environments
      .filter(Node.isPropertyAssignment)
      .map((property) => [ENVIRONMENTS, propertyKey(property.getNameNode())]),
  ];
}

/** The nodes of the `envOverrides` at `path` that supply the module: a whole variable, or one path of its list. */
function suppliesOf(draft: ConfigDraft, path: string[], id: string): Node[] {
  const prefix = `${MODULES}.${id}.`;
  const supplies = (node: Node | undefined) =>
    literalString(node)?.startsWith(prefix) === true;
  return (objectAt(draft, path)?.getProperties() ?? [])
    .filter(Node.isPropertyAssignment)
    .flatMap((property): Node[] => {
      const target = property.getInitializer();
      if (!Node.isArrayLiteralExpression(target)) {
        return supplies(target) ? [property] : [];
      }
      const elements = target.getElements();
      const supplying = elements.filter(supplies);
      return supplying.length === elements.length && elements.length > 0
        ? [property]
        : supplying;
    });
}

/** Removes a module's entry and the overrides that supply its configuration from one scope. */
function removeFromScope(
  draft: ConfigDraft,
  scope: string[],
  id: string,
): void {
  const overrides = [...scope, ENV_OVERRIDES];
  let [supply] = suppliesOf(draft, overrides, id);
  while (supply) {
    removeNode(draft, supply);
    [supply] = suppliesOf(draft, overrides, id);
  }
  const modules = objectAt(draft, [...scope, MODULES]);
  if (modules && propertyNamed(modules, id)) {
    removeProperty(draft, [...scope, MODULES], id);
  }
}

export function removeModule(draft: ConfigDraft, step: RemoveModuleStep): void {
  if (!objectAt(draft, [MODULES, step.id])) {
    refuse(`the project has no module "${step.id}"`);
  }
  const users = writtenModules(draft)
    .filter(
      ([id, entry]) =>
        id !== step.id &&
        mayNameSource(entry, step.id, { through: draft.sourceInterfaces }),
    )
    .map(([id]) => `"${id}"`);
  if (users.length > 0) {
    refuse(
      `module "${step.id}" is still a source in the importOverrides of ${users.join(", ")}`,
    );
  }
  for (const scope of scopesOf(draft)) {
    removeFromScope(draft, scope, step.id);
  }
}

type NamedConnection = Pick<RemoveConnectionStep, "interface" | "id">;

/** The elements of a module's `importOverrides` array that declare the connection, as written. */
function connectionElements(
  entry: ObjectLiteralExpression,
  step: NamedConnection,
): ObjectLiteralExpression[] {
  const overrides = propertyNamed(entry, IMPORT_OVERRIDES)?.getInitializer();
  if (!Node.isArrayLiteralExpression(overrides)) {
    return [];
  }
  return overrides
    .getElements()
    .filter(Node.isObjectLiteralExpression)
    .filter(
      (element) =>
        literalString(propertyNamed(element, "interface")?.getInitializer()) ===
          step.interface &&
        literalString(propertyNamed(element, "id")?.getInitializer()) ===
          step.id,
    );
}

function holdersOf(draft: ConfigDraft, step: RemoveConnectionStep): string[] {
  return moduleEntries(draft)
    .filter(([, entry]) => connectionElements(entry, step).length > 0)
    .map(([id]) => id);
}

/** Removes the connection's elements from the `importOverrides` of the module `id`; an array left empty goes with them. */
export function removeConnectionFrom(
  draft: ConfigDraft,
  id: string,
  connection: NamedConnection,
): void {
  const entry = () =>
    objectAt(draft, [MODULES, id]) ?? refuse(`could not find ${id}`);
  let [element] = connectionElements(entry(), connection);
  if (!element) {
    return;
  }
  while (element) {
    removeNode(draft, element);
    [element] = connectionElements(entry(), connection);
  }
  const overrides = propertyNamed(entry(), IMPORT_OVERRIDES)?.getInitializer();
  if (
    Node.isArrayLiteralExpression(overrides) &&
    overrides.getElements().length === 0
  ) {
    removeProperty(draft, [MODULES, id], IMPORT_OVERRIDES);
  }
}

/**
 * Removes the connection's element from each `importOverrides` that declares it, and leaves every
 * other element, comment and spelling as written; an array left empty goes with it.
 */
export function removeConnection(
  draft: ConfigDraft,
  step: RemoveConnectionStep,
): void {
  const holders = holdersOf(draft, step);
  if (holders.length === 0) {
    refuse(`no module has a connection "${step.id}" to ${step.interface}`);
  }
  for (const id of holders) {
    removeConnectionFrom(draft, id, step);
  }
}
