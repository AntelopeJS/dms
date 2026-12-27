import {
  Node,
  type ObjectLiteralExpression,
  type PropertyAssignment,
  type ShorthandPropertyAssignment,
} from "ts-morph";
import { buildCatalog } from "./catalog";
import {
  constantRef,
  enumMemberRef,
  type LiteralResult,
  type NamedConstant,
  optionMember,
  propertyKey,
  scalarLiteral,
  templateRef,
} from "./constant-value";
import { importedName, unwrapExpression } from "./expression";
import { type LiteralObject, type LiteralValue } from "./guards";
import { findResourceBySymbol } from "./resource-index";

/** The result of reading an object literal: always an object, opaque or not. */
export interface ObjectLiteralResult extends LiteralResult {
  value: LiteralObject;
}

/** The constants of a value read inside another, placed within that other. */
function nestedConstants(
  inner: LiteralResult | undefined,
  ...keys: (string | number)[]
): NamedConstant[] {
  return (inner?.constants ?? []).map((constant) => ({
    ...constant,
    path: [...keys, ...constant.path],
  }));
}

function opaqueExpr(node: Node): ObjectLiteralResult {
  return { value: { $expr: node.getText() }, fullyLiteral: false };
}

function isLocallyDeclared(callee: Node): boolean {
  if (!Node.isIdentifier(callee)) {
    return false;
  }
  return callee
    .getDefinitionNodes()
    .some(
      (definition) =>
        definition.getSourceFile() === callee.getSourceFile() &&
        !Node.isImportSpecifier(definition) &&
        !Node.isImportClause(definition),
    );
}

/** The options a factory call passes: none or one object literal, read; undefined for any other arguments. */
function callOptions(
  args: Node[],
): { config: ObjectLiteralResult | undefined } | undefined {
  const arg = args[0] && unwrapExpression(args[0]);
  if (args.length > 1 || (arg && !Node.isObjectLiteralExpression(arg))) {
    return undefined;
  }
  return { config: arg ? objectLiteralToValue(arg) : undefined };
}

/**
 * A DataType instantiation inside a config value — a Form field's `type`. Read
 * back as a `$dataType` sentinel so the value stays editable and re-emittable
 * rather than falling through to an opaque expression. The emitter writes a
 * DataType back as `new X(config)` and nothing else, so a call with a second
 * argument is not read: it falls through to an opaque expression, which keeps
 * the argument that would otherwise be dropped on the next write.
 */
function dataTypeCall(node: Node): LiteralResult | undefined {
  if (!Node.isNewExpression(node)) {
    return undefined;
  }
  const callee = importedName(
    node.getExpression(),
    buildCatalog().dataTypes.map((entry) => entry.import),
  );
  const descriptor = buildCatalog().dataTypes.find(
    (candidate) => candidate.import.name === callee,
  );
  const options = descriptor && callOptions(node.getArguments());
  if (!descriptor || !options) {
    return undefined;
  }
  const { config } = options;
  const value: LiteralObject = { $dataType: descriptor.id };
  if (config && Object.keys(config.value).length > 0) {
    value.config = config.value;
  }
  return {
    value,
    fullyLiteral: config ? config.fullyLiteral : true,
    constants: nestedConstants(config, "config"),
  };
}

/**
 * A nested factory call inside a config value — a ChartCard's `chart`. Read back
 * as a `$block` sentinel so the value stays editable rather than opaque.
 */
function blockCall(node: Node): LiteralResult | undefined {
  if (!Node.isCallExpression(node)) {
    return undefined;
  }
  const callee = node.getExpression();
  const name = importedName(
    callee,
    buildCatalog().blocks.map((entry) => entry.import),
  );
  const options = name && callOptions(node.getArguments());
  if (!name || !options) {
    return undefined;
  }
  const { config } = options;
  return {
    value: {
      $block: {
        type: name,
        config: config?.value ?? {},
      },
    },
    fullyLiteral: config ? config.fullyLiteral : true,
    constants: nestedConstants(config, "$block", "config"),
  };
}

/**
 * A table's DataAPI class inside a config value — a relation field's
 * `dataApiController`. Read back as the `$ref` the builder writes it from, so
 * the table stays chosen in the panel rather than the whole block turning
 * opaque on its first save.
 */
function resourceRef(node: Node): LiteralResult | undefined {
  if (!Node.isIdentifier(node) || isLocallyDeclared(node)) {
    return undefined;
  }
  const found = findResourceBySymbol(node.getText());
  if (found?.as !== "dataApi") {
    return undefined;
  }
  return { value: { $ref: { resource: found.ref } }, fullyLiteral: true };
}

export function propertyName(
  prop: PropertyAssignment | ShorthandPropertyAssignment,
): string {
  return propertyKey(prop.getNameNode());
}

function literalToValue(node: Node | undefined): LiteralResult {
  if (!node) {
    return { value: undefined, fullyLiteral: true };
  }
  node = unwrapExpression(node);
  const scalar = scalarLiteral(node);
  if (scalar) {
    return scalar;
  }
  if (Node.isObjectLiteralExpression(node)) {
    return objectLiteralToValue(node);
  }
  if (Node.isArrayLiteralExpression(node)) {
    return arrayLiteralToValue(node);
  }
  return codeValue(node);
}

/** The readers of a value written as code rather than a literal, tried in order. */
const CODE_READERS = [
  dataTypeCall,
  blockCall,
  resourceRef,
  constantRef,
  enumMemberRef,
  templateRef,
];

/** The value code stands for, when a reader resolves it; otherwise the code, opaque. */
function codeValue(node: Node): LiteralResult {
  for (const read of CODE_READERS) {
    const result = read(node);
    if (result) return result;
  }
  return opaqueExpr(node);
}

export function objectLiteralToValue(node: Node): ObjectLiteralResult {
  node = unwrapExpression(node);
  if (!Node.isObjectLiteralExpression(node)) {
    return opaqueExpr(node);
  }
  const result: LiteralObject = {};
  const constants: NamedConstant[] = [];
  let fullyLiteral = true;
  for (const prop of node.getProperties()) {
    if (
      (!Node.isPropertyAssignment(prop) &&
        !Node.isShorthandPropertyAssignment(prop)) ||
      Node.isComputedPropertyName(prop.getNameNode())
    ) {
      fullyLiteral = false;
      continue;
    }
    const key = propertyName(prop);
    if (key === "__proto__" || Object.hasOwn(result, key))
      return opaqueExpr(node);
    const child = literalToValue(
      Node.isShorthandPropertyAssignment(prop)
        ? prop.getNameNode()
        : prop.getInitializer(),
    );
    result[key] = child.value;
    constants.push(...nestedConstants(child, key));
    fullyLiteral = fullyLiteral && child.fullyLiteral;
  }
  return { value: result, fullyLiteral, constants };
}

/** What a block's options object lets the builder edit, and what it locks. */
export interface EditableOptions {
  config: LiteralObject;
  lockedOptions: Record<string, string>;
  reason?: string;
}

/**
 * A top-level option of an object literal read as the data it holds: literals,
 * `const`s holding them, shorthand included, and templates of such constants.
 * An option written as other code reads back as absent.
 */
export function optionValue(
  obj: ObjectLiteralExpression,
  name: string,
): LiteralValue | undefined {
  const prop = optionMember(obj, name);
  const node =
    prop && Node.isShorthandPropertyAssignment(prop)
      ? prop.getNameNode()
      : prop && Node.isPropertyAssignment(prop)
        ? prop.getInitializer()
        : undefined;
  if (!node) return undefined;
  const read = literalToValue(node);
  return read.fullyLiteral ? read.value : undefined;
}

/** Top-level options are the edit boundary; nested code locks its whole option. */
export function editableOptions(node: Node | undefined): EditableOptions {
  const config: LiteralObject = {};
  const lockedOptions: Record<string, string> = {};
  if (!node) return { config, lockedOptions };
  node = unwrapExpression(node);
  if (!Node.isObjectLiteralExpression(node)) {
    return {
      config,
      lockedOptions,
      reason: "Computed or shared configuration: edit it in code",
    };
  }
  const names = new Set<string>();
  for (const prop of node.getProperties()) {
    if (
      (!Node.isPropertyAssignment(prop) &&
        !Node.isShorthandPropertyAssignment(prop)) ||
      Node.isComputedPropertyName(prop.getNameNode())
    ) {
      return {
        config: {},
        lockedOptions: {},
        reason:
          "Spreads, methods or computed keys can affect other options: edit this configuration in code",
      };
    }
    const key = propertyName(prop);
    if (names.has(key) || key === "__proto__") {
      return {
        config: {},
        lockedOptions: {},
        reason: "Duplicate or prototype keys require editing in code",
      };
    }
    names.add(key);
    const read = literalToValue(
      Node.isShorthandPropertyAssignment(prop)
        ? prop.getNameNode()
        : prop.getInitializer(),
    );
    if (read.fullyLiteral) config[key] = read.value;
    else
      lockedOptions[key] =
        "Defined by an expression in code; preserved unchanged on save";
  }
  return { config, lockedOptions };
}

function arrayLiteralToValue(node: Node): LiteralResult {
  if (!Node.isArrayLiteralExpression(node)) {
    return opaqueExpr(node);
  }
  const items: LiteralValue[] = [];
  const constants: NamedConstant[] = [];
  let fullyLiteral = true;
  for (const [index, element] of node.getElements().entries()) {
    const child = literalToValue(element);
    items.push(child.value);
    constants.push(...nestedConstants(child, index));
    fullyLiteral = fullyLiteral && child.fullyLiteral;
  }
  return { value: items, fullyLiteral, constants };
}
