import fs from "node:fs";
import path from "node:path";
import type {
  ConfigValue,
  ImportOverrideInput,
} from "@antelopejs/interface-dms-builder";
import {
  type ArrayLiteralExpression,
  Node,
  type ObjectLiteralElementLike,
  type ObjectLiteralExpression,
  Project,
  type PropertyAssignment,
  type SourceFile,
  SyntaxKind,
  ts,
} from "ts-morph";
import { keepComments } from "./kept-comments";
import { hasUnreadableMember, shorthandNamed } from "./literal-overrides";
import { literalString, propertyKey } from "./constant-value";
import { configObject } from "./modules";
import { indentationText, resolveProjectRoot } from "./project";
import { keyText, literalText } from "./project-config-text";
import type { Scaffold } from "./project-scaffold";
import { isPlainObject } from "./plain-object";

export const ENV_OVERRIDES = "envOverrides";
export const MODULES = "modules";
export const IMPORT_OVERRIDES = "importOverrides";

/**
 * The configuration being edited, in memory until every step has been accepted. Edits are text
 * edits, after which every node is found again by its path from the configuration's root.
 */
export interface ConfigDraft {
  path: string;
  before: string;
  file: SourceFile;
  unit: string;
  scaffolds: Scaffold[];
  variables: string[];
  /** Files other than the configuration a step rewrites, with their content before. */
  edits: FileEdit[];
  /**
   * The only interfaces a module this batch removes can be a source through, when the caller
   * knows them: an override of another interface whose source is not a literal does not hold it.
   */
  sourceInterfaces?: ReadonlySet<string>;
}

/** A file a step rewrites whole. */
export interface FileEdit {
  path: string;
  before: string;
  content: string;
}

/** A step the configuration cannot take, with the reason the caller is told. */
export class StepRefusal extends Error {}

export function refuse(message: string): never {
  throw new StepRefusal(message);
}

/** The property JavaScript keeps for `name`: the last one written. */
export function propertyNamed(
  owner: ObjectLiteralExpression,
  name: string,
): PropertyAssignment | undefined {
  return owner
    .getProperties()
    .filter(Node.isPropertyAssignment)
    .findLast((property) => propertyKey(property.getNameNode()) === name);
}

/**
 * The one property of the object written as `name: value`, or nothing when none is. Refuses a
 * key written twice, since an edit of either copy may not be the one that takes effect, and one
 * written as a shorthand, a method or an accessor.
 */
export function soleProperty(
  owner: ObjectLiteralExpression,
  name: string,
  where: string,
): PropertyAssignment | undefined {
  const property = soleMember(owner, name, where);
  if (property !== undefined && !Node.isPropertyAssignment(property)) {
    refuse(`"${where}" in the configuration is not written as \`key: value\``);
  }
  return property;
}

/** The one member of the object named `name`, whatever its form, refusing a key written twice. */
function soleMember(
  owner: ObjectLiteralExpression,
  name: string,
  where: string,
): ObjectLiteralElementLike | undefined {
  const copies = owner.getProperties().filter((property) => {
    const nameNode = Node.isSpreadAssignment(property)
      ? undefined
      : property.getNameNode();
    return nameNode !== undefined && propertyKey(nameNode) === name;
  });
  if (copies.length > 1) {
    refuse(
      `"${where}" is written ${copies.length} times in the configuration; keep one`,
    );
  }
  return copies[0];
}

/** The object literal `node`, written at `key` of the object at `path`, refused when it has a spread. */
function plainObject(
  node: Node | undefined,
  path: string[],
  key: string,
): ObjectLiteralExpression {
  if (
    !Node.isObjectLiteralExpression(node) ||
    node.getProperties().some(Node.isSpreadAssignment)
  ) {
    refuseUnreadable(path, key);
  }
  return node;
}

function rootObject(draft: ConfigDraft): ObjectLiteralExpression {
  return plainObject(configObject(draft.file), [], "export default");
}

/** The object literal at `path` from the configuration's root, or nothing when a key is absent. */
export function objectAt(
  draft: ConfigDraft,
  path: string[],
): ObjectLiteralExpression | undefined {
  let current = rootObject(draft);
  for (const [index, key] of path.entries()) {
    const where = path.slice(0, index + 1).join(".");
    const member = soleMember(current, key, where);
    if (!member) {
      return undefined;
    }
    if (!Node.isPropertyAssignment(member)) {
      refuseUnreadable(path.slice(0, index), key);
    }
    current = plainObject(member.getInitializer(), path.slice(0, index), key);
  }
  return current;
}

function indentAt(text: string, position: number): string {
  const lineStart = text.lastIndexOf("\n", position - 1) + 1;
  return text.slice(lineStart).replace(/[^\t ][\s\S]*$/, "");
}

/** How much deeper than its object's line the first property on a later line starts, if it does. */
function nestingStep(text: string, owner: ObjectLiteralExpression) {
  const base = indentAt(text, owner.getStart());
  const property = owner
    .getProperties()
    .find((each) => each.getStartLineNumber() > owner.getStartLineNumber());
  const indent = property && indentAt(text, property.getStart());
  return indent && indent.length > base.length && indent.startsWith(base)
    ? indent.slice(base.length)
    : undefined;
}

/**
 * The indent unit the configuration's own object literals use: the smallest step from an object's
 * line to a property on a later line, so a comment's lines are never measured. The file's own
 * layout outranks the project's, which may say nothing.
 */
function configIndent(file: SourceFile): string | undefined {
  const root = configObject(file);
  if (!root) {
    return undefined;
  }
  const text = file.getFullText();
  return [
    root,
    ...root.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression),
  ]
    .map((owner) => nestingStep(text, owner))
    .filter((step) => step !== undefined)
    .reduce<string | undefined>(
      (smallest, step) =>
        smallest === undefined || step.length < smallest.length
          ? step
          : smallest,
      undefined,
    );
}

const IMPORT_SUFFIXES = ["", ".ts", ".tsx", ".mts", ".cts", "/index.ts"];

/**
 * Copies the files the configuration imports by a relative path from disk into its in-memory
 * project, so a constant imported from another file reads as it does when declared in the
 * configuration's own file.
 */
function loadImportedFiles(project: Project, file: SourceFile): void {
  const pending = [file];
  for (let next = pending.pop(); next; next = pending.pop()) {
    const from = path.dirname(next.getFilePath());
    const specifiers = [
      ...next.getImportDeclarations(),
      ...next.getExportDeclarations(),
    ].flatMap((declaration) => {
      const specifier = declaration.getModuleSpecifierValue();
      return specifier?.startsWith(".") ? [specifier] : [];
    });
    for (const specifier of specifiers) {
      const base = path.resolve(from, specifier.replace(/\.[cm]?js$/, ""));
      for (const suffix of IMPORT_SUFFIXES) {
        const candidate = base + suffix;
        if (
          project.getSourceFile(candidate) ||
          !fs.existsSync(candidate) ||
          !fs.statSync(candidate).isFile()
        ) {
          continue;
        }
        pending.push(
          project.createSourceFile(
            candidate,
            fs.readFileSync(candidate, "utf8"),
          ),
        );
        break;
      }
    }
  }
}

/** Opens the configuration for editing, refusing one the builder cannot edit safely. */
export function openDraft(configPath: string): ConfigDraft {
  const before = fs.readFileSync(configPath, "utf8");
  const project = new Project({ useInMemoryFileSystem: true });
  const file = project.createSourceFile(configPath, before);
  loadImportedFiles(project, file);
  const draft: ConfigDraft = {
    path: configPath,
    before,
    file,
    unit: configIndent(file) ?? indentationText(resolveProjectRoot()),
    scaffolds: [],
    variables: [],
    edits: [],
  };
  if (!configObject(file)) {
    refuse("the configuration is not an exported defineConfig({ … }) literal");
  }
  if (!objectAt(draft, [MODULES])) {
    refuse("the configuration has no modules literal");
  }
  return draft;
}

function lineIndent(draft: ConfigDraft, node: Node): string {
  return indentAt(draft.file.getFullText(), node.getStart());
}

export function replace(
  draft: ConfigDraft,
  start: number,
  end: number,
  text: string,
): void {
  draft.file.replaceText([start, end], text);
}

/** A literal written for a property line starting with `base`. */
function rebased(value: string, base: string): string {
  return value.replace(/\n/g, `\n${base}`);
}

/** Where the comments that follow `position` on its line end, or `position` when none does. */
export function endOfLineComments(text: string, position: number): number {
  return ts.getTrailingCommentRanges(text, position)?.at(-1)?.end ?? position;
}

/** Each property of an object written on one line, with the comments around it, and the comments after the last. */
function spacedProperties(owner: ObjectLiteralExpression): string[] {
  const text = owner.getSourceFile().getFullText();
  const list = owner.compilerNode.properties;
  const end = owner.getEnd() - 1;
  const lines = list.map((property, index) => {
    const next = list[index + 1];
    const last = list.hasTrailingComma ? list.end - 1 : end;
    return `${text.slice(property.pos, next ? next.pos - 1 : last).trim()},`;
  });
  const rest = list.hasTrailingComma ? text.slice(list.end, end).trim() : "";
  return rest === "" ? lines : [...lines, rest];
}

/** The object rewritten over several lines, so a property can be added below the others. */
function expanded(
  draft: ConfigDraft,
  owner: ObjectLiteralExpression,
  extra: string,
): string {
  const base = lineIndent(draft, owner);
  const inner = base + draft.unit;
  const lines = [...spacedProperties(owner), `${extra},`];
  return `{\n${lines.map((line) => `${inner}${line}`).join("\n")}\n${base}}`;
}

/** Writes the first property of an object below the comments it holds. */
function addFirstProperty(
  draft: ConfigDraft,
  owner: ObjectLiteralExpression,
  property: string,
): void {
  const base = lineIndent(draft, owner);
  const close = owner.getEnd() - 1;
  const text = draft.file.getFullText();
  const start = text.slice(0, close).trimEnd().length;
  replace(draft, start, close, `\n${base}${draft.unit}${property},\n${base}`);
}

function isMultiline(owner: ObjectLiteralExpression): boolean {
  return owner.getStartLineNumber() !== owner.getEndLineNumber();
}

/** Adds `key: value` as the last property of the object at `path`, in the file's own layout. */
function addProperty(
  draft: ConfigDraft,
  path: string[],
  key: string,
  value: string,
): void {
  const owner =
    objectAt(draft, path) ?? refuse(`could not find ${path.join(".")}`);
  const properties = owner.getProperties();
  if (properties.length === 0 || !isMultiline(owner)) {
    const inner = lineIndent(draft, owner) + draft.unit;
    const property = `${keyText(key)}: ${rebased(value, inner)}`;
    if (properties.length === 0) {
      addFirstProperty(draft, owner, property);
      return;
    }
    replace(
      draft,
      owner.getStart(),
      owner.getEnd(),
      expanded(draft, owner, property),
    );
    return;
  }
  const indent = lineIndent(draft, properties[properties.length - 1]);
  const { end, hasTrailingComma } = owner.compilerNode.properties;
  const text = draft.file.getFullText();
  const at = endOfLineComments(text, end);
  const lead = hasTrailingComma ? "" : ",";
  replace(
    draft,
    end,
    at,
    `${lead}${text.slice(end, at)}\n${indent}${keyText(key)}: ${rebased(value, indent)},`,
  );
}

/**
 * Sets `key` on the object at `path`, replacing its value when present and keeping the comments in
 * it. A shorthand member of that name is replaced by an assignment, unless the value is an object:
 * the shorthand's value is a variable the builder cannot read. An object holding a member under a name the builder cannot
 * read, a computed name, a method or an accessor, may hold `key` there, so it is refused.
 */
export function setProperty(
  draft: ConfigDraft,
  path: string[],
  key: string,
  value: ConfigValue,
): void {
  const owner =
    objectAt(draft, path) ?? refuse(`could not find ${path.join(".")}`);
  const shorthand = shorthandNamed(owner, key);
  if (hasUnreadableMember(owner) || (shorthand && isPlainObject(value))) {
    refuseUnreadable(path, key);
  }
  soleMember(owner, key, [...path, key].join("."));
  const literal = literalText(value, draft.unit);
  if (shorthand) {
    const text = rebased(literal, lineIndent(draft, shorthand));
    replace(
      draft,
      shorthand.getStart(),
      shorthand.getEnd(),
      `${keyText(key)}: ${text}`,
    );
    return;
  }
  const existing = propertyNamed(owner, key);
  if (!existing) {
    addProperty(draft, path, key, literal);
    return;
  }
  const initializer = existing.getInitializerOrThrow();
  const text = rebased(literal, lineIndent(draft, existing));
  replace(
    draft,
    initializer.getStart(),
    initializer.getEnd(),
    keepComments(initializer.getText(), text),
  );
}

/** Where `key` of the object at `path` sits: by its key path in a module's entry, else from the root. */
function locate(path: string[], key: string): string {
  const [head, module, ...inside] = path;
  if (head !== MODULES) {
    return `"${[...path, key].join(".")}" in the configuration`;
  }
  return module === undefined
    ? `module "${key}"`
    : `${[...inside, key].join(".")} of module "${module}"`;
}

/** Refuses a write to `key` of the object at `path`, held where the builder cannot read what it would replace. */
export function refuseUnreadable(path: string[], key: string): never {
  return refuse(
    `${locate(path, key)} is held in a way the builder cannot read (a variable, a spread, a computed name, a method or an accessor), so writing it again would lose a part: write it as a plain object literal with plain names there, then try again`,
  );
}

/** The overrides a module already declares, from either spelling `importOverrides` takes. */
export function existingOverrides(
  initializer: Node | undefined,
): ImportOverrideInput[] {
  if (Node.isObjectLiteralExpression(initializer)) {
    return initializer
      .getProperties()
      .filter(Node.isPropertyAssignment)
      .map((property) => ({
        interface: propertyKey(property.getNameNode()),
        source: literalString(property.getInitializer()),
      }));
  }
  return Node.isArrayLiteralExpression(initializer)
    ? overridesOfArray(initializer)
    : [];
}

export function overrideOf(element: Node): ImportOverrideInput {
  const entry = plainObject(element, [], IMPORT_OVERRIDES);
  return {
    interface:
      literalString(propertyNamed(entry, "interface")?.getInitializer()) ?? "",
    source: literalString(propertyNamed(entry, "source")?.getInitializer()),
    id: literalString(propertyNamed(entry, "id")?.getInitializer()),
  };
}

function overridesOfArray(
  array: ArrayLiteralExpression,
): ImportOverrideInput[] {
  return array.getElements().map(overrideOf);
}
