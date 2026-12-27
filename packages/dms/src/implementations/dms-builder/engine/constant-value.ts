import {
  Node,
  type NumericLiteral,
  type ObjectLiteralElementLike,
  type ObjectLiteralExpression,
  type SourceFile,
  SyntaxKind,
  VariableDeclarationKind,
} from "ts-morph";
import { unwrapExpression } from "./expression";
import { type LiteralValue } from "./guards";
import { isBoolean, isNumber, isString } from "./scalar-guards";

export interface LiteralResult {
  value: LiteralValue;
  fullyLiteral: boolean;
  /**
   * The named constants the value was read from, each with where it sits in
   * it: a writer puts a name back at that place, never wherever the same value
   * happens to turn up.
   */
  constants?: NamedConstant[];
}

/** A value a `const` can hold that the writer can put back as its name. */
export type ConstantValue = string | number | boolean | null;

function isConstantValue(value: LiteralValue): value is ConstantValue {
  return (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  );
}

/** A value the writer can put back as its source text. */
interface ValueName {
  /** The source text: a constant's name, an enum member, or a template literal of constants. */
  name: string;
  value: ConstantValue;
}

/** A named constant a value was read from. */
export interface NamedConstant extends ValueName {
  /** The keys and indexes leading to it from the top of the value read. */
  path: (string | number)[];
  /**
   * Every member of the enum the value was read from, so an edited value one
   * of them holds is written as that member rather than as a literal.
   */
  members?: ValueName[];
}

/**
 * The value of a `const` declared with a plain value, in the same file or
 * imported — `id: PERIOD_SCOPE` — or `undefined` for anything else.
 *
 * Only a plain value: an object held in a constant is one instance shared by
 * every reader, and writing it back as a copy would quietly split it. Only a
 * named import from another file: the writer prunes a named import once an
 * edit replaces the name with a value, and leaves a default import behind.
 */
const readingConstants = new Set<Node>();

function importedByName(node: Node): boolean {
  return (
    node.getSymbol()?.getDeclarations().some(Node.isImportSpecifier) ?? false
  );
}

/**
 * The value of each constant a file imports by name, and of each member of an
 * enum it declares, so a page's version moves when one of them changes in
 * another file: an enum member's value can be read through any import.
 */
export function importedConstants(
  sourceFile: SourceFile,
): [string, ConstantValue][] {
  const localEnums = sourceFile
    .getDescendantsOfKind(SyntaxKind.EnumDeclaration)
    .flatMap((declaration) =>
      declaration
        .getMembers()
        .map((member): [string, ConstantValue] => [
          `${declaration.getName()}.${member.getName()}`,
          member.getValue() ?? null,
        ]),
    );
  const imported = sourceFile
    .getImportDeclarations()
    .flatMap((declaration) => declaration.getNamedImports())
    .flatMap((specifier): [string, ConstantValue][] => {
      const binding = specifier.getAliasNode() ?? specifier.getNameNode();
      if (!Node.isIdentifier(binding)) return [];
      const constant = constantValue(binding);
      if (constant) return [[binding.getText(), constant.value]];
      return (enumMembers(binding) ?? []).map(
        ({ name, value }): [string, ConstantValue] => [name, value],
      );
    });
  return [...imported, ...localEnums];
}

/** Whether a member's value reaches the builder unchanged through JSON: not `NaN` or an infinity. */
function survivesJson(
  value: string | number | undefined,
): value is string | number {
  return value !== undefined && JSON.stringify(value) !== "null";
}

/**
 * Each member of the enum `owner` names whose value the checker resolves,
 * written as `owner.member`, or `undefined` when `owner` is not an enum
 * declared in the same file or imported by name.
 */
function enumMembers(owner: Node): ValueName[] | undefined {
  if (!Node.isIdentifier(owner)) {
    return undefined;
  }
  const definitions = owner.getDefinitionNodes();
  const definition = definitions[0];
  if (
    definitions.length !== 1 ||
    !Node.isEnumDeclaration(definition) ||
    (definition.getSourceFile() !== owner.getSourceFile() &&
      !importedByName(owner))
  ) {
    return undefined;
  }
  return definition.getMembers().flatMap((member) => {
    const value = member.getValue();
    return survivesJson(value) && Node.isIdentifier(member.getNameNode())
      ? [{ name: `${owner.getText()}.${member.getName()}`, value }]
      : [];
  });
}

/**
 * A member of an enum the checker resolves, `HttpMethod.get`, read as its
 * value, so an option set from an enum does not lock its block. It is reported
 * with its name and the enum's other members, and the page writer puts back
 * the member that holds the value saved, or a literal when none does.
 */
export function enumMemberRef(node: Node): LiteralResult | undefined {
  if (!Node.isPropertyAccessExpression(node)) {
    return undefined;
  }
  const owner = node.getExpression();
  const members = enumMembers(owner);
  const name = `${owner.getText()}.${node.getName()}`;
  const member = members?.find((candidate) => candidate.name === name);
  if (!members || !member) {
    return undefined;
  }
  return {
    value: member.value,
    fullyLiteral: true,
    constants: [{ path: [], ...member, members }],
  };
}

function constantValue(node: Node): { value: ConstantValue } | undefined {
  if (!Node.isIdentifier(node)) {
    return undefined;
  }
  const parent = node.getParent();
  const definitions =
    parent && Node.isShorthandPropertyAssignment(parent)
      ? (node
          .getProject()
          .getTypeChecker()
          .getShorthandAssignmentValueSymbol(parent)
          ?.getDeclarations() ?? [])
      : node.getDefinitionNodes();
  const definition = definitions[0];
  if (
    definitions.length !== 1 ||
    !definition ||
    !Node.isVariableDeclaration(definition) ||
    (definition.getSourceFile() !== node.getSourceFile() &&
      !importedByName(node)) ||
    definition.getVariableStatement()?.getDeclarationKind() !==
      VariableDeclarationKind.Const
  ) {
    return undefined;
  }
  if (readingConstants.has(definition)) return undefined;
  readingConstants.add(definition);
  let initializer: LiteralResult | undefined;
  try {
    initializer = scalarValue(definition.getInitializer());
  } finally {
    readingConstants.delete(definition);
  }
  return initializer && isConstantValue(initializer.value)
    ? { value: initializer.value }
    : undefined;
}

/**
 * A constant inside a config value, read as the value it holds, so one named
 * string does not lock the whole block. It is reported with its name, and the
 * page writer puts that back where it stood while the value there is unchanged.
 */
export function constantRef(node: Node): LiteralResult | undefined {
  const constant = constantValue(node);
  if (!constant) {
    return undefined;
  }
  const { value } = constant;
  return {
    value,
    fullyLiteral: true,
    constants: [{ path: [], name: node.getText(), value }],
  };
}

/**
 * A template literal whose every substitution is a plain constant —
 * `` `${API}/users` `` — read as the string it builds, so a route built from a
 * base URL does not lock its block. It is reported with its source text, and
 * the page writer puts the template back while the string is unchanged.
 */
export function templateRef(node: Node): LiteralResult | undefined {
  if (!Node.isTemplateExpression(node)) {
    return undefined;
  }
  let value = node.getHead().getLiteralText();
  for (const span of node.getTemplateSpans()) {
    const part = constantValue(unwrapExpression(span.getExpression()));
    if (!part) {
      return undefined;
    }
    value += String(part.value) + span.getLiteral().getLiteralText();
  }
  return {
    value,
    fullyLiteral: true,
    constants: [{ path: [], name: node.getText(), value }],
  };
}

/** The key a property's name node spells: the value of a quoted name, the text of any other. */
export function propertyKey(nameNode: Node): string {
  return Node.isStringLiteral(nameNode) ||
    Node.isNoSubstitutionTemplateLiteral(nameNode)
    ? nameNode.getLiteralValue()
    : nameNode.getText();
}

/** The member of an object literal that writes the option `name`, whether or not its author quoted the name. */
export function optionMember(
  obj: ObjectLiteralExpression,
  name: string,
): ObjectLiteralElementLike | undefined {
  return obj
    .getProperties()
    .find(
      (member) =>
        !Node.isSpreadAssignment(member) &&
        propertyKey(member.getNameNode()) === name,
    );
}

/** The number a literal spells as the compiler reads it, or nothing for one too large to be finite. */
function numericValue(literal: NumericLiteral): number | undefined {
  const value = Number(literal.compilerNode.text);
  return Number.isFinite(value) ? value : undefined;
}

/** A string, a number, a boolean or `null` written as a literal, a signed number included. */
export function scalarLiteral(node: Node): LiteralResult | undefined {
  if (
    Node.isStringLiteral(node) ||
    Node.isNoSubstitutionTemplateLiteral(node)
  ) {
    return { value: node.getLiteralValue(), fullyLiteral: true };
  }
  if (Node.isNumericLiteral(node)) {
    const value = numericValue(node);
    return value === undefined ? undefined : { value, fullyLiteral: true };
  }
  if (Node.isPrefixUnaryExpression(node)) {
    const operand = node.getOperand();
    const token = node.getOperatorToken();
    if (
      Node.isNumericLiteral(operand) &&
      (token === SyntaxKind.MinusToken || token === SyntaxKind.PlusToken)
    ) {
      const magnitude = numericValue(operand);
      if (magnitude === undefined) return undefined;
      return {
        value: token === SyntaxKind.MinusToken ? -magnitude : magnitude,
        fullyLiteral: true,
      };
    }
  }
  if (Node.isTrueLiteral(node)) {
    return { value: true, fullyLiteral: true };
  }
  if (Node.isFalseLiteral(node)) {
    return { value: false, fullyLiteral: true };
  }
  if (node.getKind() === SyntaxKind.NullKeyword) {
    return { value: null, fullyLiteral: true };
  }
  return undefined;
}

/**
 * A plain value written as a literal, a `const` holding one, an enum member or
 * a template of such constants. It reads no object, call or class, so reading
 * a name never reaches the resource index that names are read to build.
 */
function scalarValue(node: Node | undefined): LiteralResult | undefined {
  if (!node) {
    return undefined;
  }
  const unwrapped = unwrapExpression(node);
  return (
    scalarLiteral(unwrapped) ??
    constantRef(unwrapped) ??
    enumMemberRef(unwrapped) ??
    templateRef(unwrapped)
  );
}

/**
 * The string, number, boolean or `null` `node` holds: a literal, a `const` of
 * one, an enum member, or a template of such constants; undefined for any
 * other code.
 */
function scalarConstant(node: Node | undefined): ConstantValue | undefined {
  const value = scalarValue(node)?.value;
  return isConstantValue(value) ? value : undefined;
}

/** The string `node` holds, read as {@link scalarConstant} reads it; undefined for any other value or code. */
export function stringConstant(node: Node | undefined): string | undefined {
  const value = scalarConstant(node);
  return isString(value) ? value : undefined;
}

/** The number `node` holds, read as {@link scalarConstant} reads it; undefined for any other value or code. */
export function numberConstant(node: Node | undefined): number | undefined {
  const value = scalarConstant(node);
  return isNumber(value) ? value : undefined;
}

/** The boolean `node` holds, read as {@link scalarConstant} reads it; undefined for any other value or code. */
export function booleanConstant(node: Node | undefined): boolean | undefined {
  const value = scalarConstant(node);
  return isBoolean(value) ? value : undefined;
}

/**
 * The value a literal spells, a signed number included; undefined for any
 * other code, a constant included. For a reader that takes back only what an
 * emitter writes, so that code a human wrote in its place reads as nothing.
 */
export function literalScalar(
  node: Node | undefined,
): ConstantValue | undefined {
  const value = node && scalarLiteral(node)?.value;
  return isConstantValue(value) ? value : undefined;
}

/** The string a literal spells, read as {@link literalScalar} reads a value. */
export function literalString(node: Node | undefined): string | undefined {
  const value = literalScalar(node);
  return isString(value) ? value : undefined;
}
