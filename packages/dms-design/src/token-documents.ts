import type { DesignIssue } from "./design-error";
import {
  DMS_EXTENSION,
  dmsExtensionSchema,
  type DmsMetadata,
  type StylesheetPackage,
} from "./dms-extension";
import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  property,
} from "./json";
import type { Pointer } from "./json-pointer";
import {
  ALIAS,
  LITERAL_SCHEMAS,
  type RawValues,
  TOKEN_TYPES,
  type TokenType,
  TYPES_WITHOUT_CSS,
} from "./token-values";

/** A `$value` that is a whole-token alias; its type is the declared one, else the target's. */
export interface AliasValue {
  readonly kind: "alias";
  readonly type: TokenType | undefined;
  readonly target: string;
}

/** A literal `$value` of its type, as the schema of the type parses it. */
export type LiteralValue<T extends TokenType = TokenType> = {
  readonly [P in T]: {
    readonly kind: "literal";
    readonly type: P;
    readonly literal: RawValues[P];
  };
}[T];

/** A token as a source file declares it. */
export interface SourceToken {
  /** The names of its groups and its own, joined by dots: `color.brand.500`. */
  readonly path: string;
  /** The file that declares it, relative to the design directory. */
  readonly file: string;
  readonly value: AliasValue | LiteralValue;
  /** Its `$description`, or that of the nearest group that has one. */
  readonly description: string | undefined;
  /**
   * Whether `$extensions` `com.antelopejs.dms` `public`, on the token or the
   * nearest group that sets it, puts the token in the contract the DMS gives
   * agents and sketches.
   */
  readonly public: boolean;
  /**
   * The package whose stylesheet already declares the token's variable, from
   * `com.antelopejs.dms` `declaredBy`: the compiled CSS leaves the token out.
   */
  readonly declaredBy: StylesheetPackage | undefined;
}

export const TOKEN_NAME = /^[\w-]+$/u;
const GROUP_PROPERTIES = new Set([
  "$type",
  "$description",
  "$extensions",
  "$deprecated",
]);
const ROOT_PROPERTIES = new Set([...GROUP_PROPERTIES, "$schema"]);
const TOKEN_PROPERTIES = new Set([...GROUP_PROPERTIES, "$value"]);
const UNSUPPORTED_PROPERTIES = new Map([
  [
    "$extends",
    "group extension is not supported: declare the tokens in the group",
  ],
  ["$root", "root tokens are not supported: give the token a name"],
  [
    "$ref",
    "JSON Pointer references are not supported: alias a whole token, such as {color.clay.800}",
  ],
]);

const TOKEN_COUNT = 200_000;

/** Counts the tokens and groups visited by the reads that share it, up to the most a resolver document may expand to. */
export class TokenBudget {
  #visited = 0;

  /** Counts one more, and answers whether it may be visited. */
  take(): boolean {
    this.#visited += 1;
    return this.#visited <= TOKEN_COUNT;
  }

  get isSpent(): boolean {
    return this.#visited > TOKEN_COUNT;
  }

  /** The problem to report on `file` once {@link isSpent}. */
  issue(file: string): DesignIssue {
    return {
      file,
      message: `expands to more than ${TOKEN_COUNT} tokens and groups, the most a resolver document may`,
    };
  }
}

interface DocumentPlace {
  readonly file: string;
  readonly at: Pointer;
  readonly overrides: {
    readonly file: string;
    readonly homes: ReadonlyMap<string, Pointer>;
  };
  readonly budget: TokenBudget;
}

interface Walk {
  readonly fileOf: (path: readonly string[]) => string;
  readonly placeOf: (path: readonly string[]) => Pointer;
  readonly issues: DesignIssue[];
  readonly tokens: SourceToken[];
  readonly budget: TokenBudget;
}

interface Inherited extends DmsMetadata {
  readonly type: TokenType | undefined;
  readonly description: string | undefined;
}

const ROOT: Inherited = {
  type: undefined,
  description: undefined,
  public: false,
  declaredBy: undefined,
};

function descriptionOf(
  node: JsonObject,
  inherited: Inherited,
): string | undefined {
  const own = property(node, "$description");
  return isString(own) ? own : inherited.description;
}

function isTokenType(value: JsonValue): value is TokenType {
  return TOKEN_TYPES.some((type) => type === value);
}

function isAlias(value: JsonValue): value is string {
  return isString(value) && ALIAS.test(value);
}

function report(walk: Walk, path: readonly string[], message: string): void {
  walk.issues.push({
    file: walk.fileOf(path),
    path: walk.placeOf(path).join("."),
    message,
  });
}

function reportType(
  walk: Walk,
  declared: JsonValue,
  path: readonly string[],
): void {
  const withoutCss = TYPES_WITHOUT_CSS.find((type) => type === declared);
  report(
    walk,
    [...path, "$type"],
    withoutCss === undefined
      ? `must be one of ${TOKEN_TYPES.join(", ")}`
      : `${withoutCss} tokens have no CSS form in the DMS: split the value into tokens of the types it holds`,
  );
}

function checkProperty(
  walk: Walk,
  key: string,
  value: JsonValue,
  path: readonly string[],
): void {
  const unsupported = UNSUPPORTED_PROPERTIES.get(key);
  if (unsupported !== undefined) report(walk, [...path, key], unsupported);
  else if ((key === "$description" || key === "$schema") && !isString(value)) {
    report(walk, [...path, key], "must be a string");
  } else if (key === "$extensions" && !isJsonObject(value)) {
    report(walk, [...path, key], "must be an object of vendor keys");
  } else if (
    key === "$deprecated" &&
    value !== true &&
    value !== false &&
    !isString(value)
  ) {
    report(walk, [...path, key], "must be true, false or a string");
  }
}

function checkProperties(
  walk: Walk,
  node: JsonObject,
  path: readonly string[],
  allowed: ReadonlySet<string>,
): void {
  for (const [key, value] of Object.entries(node)) {
    if (!key.startsWith("$")) continue;
    if (allowed.has(key) || UNSUPPORTED_PROPERTIES.has(key))
      checkProperty(walk, key, value, path);
    else report(walk, [...path, key], "is not a DTCG property");
  }
}

function literalOf<T extends TokenType>(
  type: T,
  raw: JsonValue,
  onError: (path: readonly PropertyKey[], message: string) => void,
): LiteralValue<T> | undefined {
  const parsed = LITERAL_SCHEMAS[type].safeParse(raw);
  if (parsed.success) return { kind: "literal", type, literal: parsed.data };
  for (const issue of parsed.error.issues) onError(issue.path, issue.message);
  return undefined;
}

function dmsMetadata(
  walk: Walk,
  node: JsonObject,
  path: readonly string[],
  inherited: DmsMetadata,
): DmsMetadata {
  const extensions = property(node, "$extensions");
  const own =
    extensions !== undefined && isJsonObject(extensions)
      ? property(extensions, DMS_EXTENSION)
      : undefined;
  const parsed = dmsExtensionSchema.safeParse(own ?? {});
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const where = [DMS_EXTENSION, ...issue.path.map(String)].join(" ");
      report(walk, [...path, "$extensions"], `${where}: ${issue.message}`);
    }
  }
  return {
    public: parsed.data?.public ?? inherited.public,
    declaredBy: parsed.data?.declaredBy ?? inherited.declaredBy,
  };
}

function visitToken(
  walk: Walk,
  token: JsonObject,
  path: readonly string[],
  inherited: Inherited,
): void {
  checkProperties(walk, token, path, TOKEN_PROPERTIES);
  for (const key of Object.keys(token)) {
    if (!key.startsWith("$"))
      report(walk, [...path, key], "a token cannot hold tokens or groups");
  }
  const declared = property(token, "$type");
  if (declared !== undefined && !isTokenType(declared)) {
    reportType(walk, declared, path);
    return;
  }
  const type = declared ?? inherited.type;
  const raw = property(token, "$value");
  const file = walk.fileOf(path);
  if (raw === undefined) return;
  const facts = {
    path: path.join("."),
    file,
    description: descriptionOf(token, inherited),
    ...dmsMetadata(walk, token, path, inherited),
  };
  if (isAlias(raw)) {
    const target = raw.slice(1, -1);
    walk.tokens.push({
      ...facts,
      value: { kind: "alias", type: declared, target },
    });
    return;
  }
  if (type === undefined) {
    report(
      walk,
      path,
      "has no $type: set one on the token or on a group above it",
    );
    return;
  }
  const value = literalOf(type, raw, (where, message) =>
    report(walk, [...path, "$value", ...where.map(String)], message),
  );
  if (value !== undefined) walk.tokens.push({ ...facts, value });
}

function visitGroup(
  walk: Walk,
  group: JsonObject,
  path: readonly string[],
  inherited: Inherited,
): void {
  checkProperties(
    walk,
    group,
    path,
    path.length === 0 ? ROOT_PROPERTIES : GROUP_PROPERTIES,
  );
  const declared = property(group, "$type");
  if (declared !== undefined && !isTokenType(declared)) {
    reportType(walk, declared, path);
    return;
  }
  const scope: Inherited = {
    type: declared ?? inherited.type,
    description: descriptionOf(group, inherited),
    ...dmsMetadata(walk, group, path, inherited),
  };
  for (const [key, child] of Object.entries(group)) {
    if (key.startsWith("$")) continue;
    if (!walk.budget.take()) return;
    const childPath = [...path, key];
    if (!TOKEN_NAME.test(key)) {
      report(
        walk,
        childPath,
        "a name holds letters, digits, - and _ only, since it becomes part of a CSS variable name",
      );
    } else if (!isJsonObject(child)) {
      report(
        walk,
        childPath,
        "must be a token (an object with $value) or a group (an object)",
      );
    } else if (Object.hasOwn(child, "$value")) {
      visitToken(walk, child, childPath, scope);
    } else {
      visitGroup(walk, child, childPath, scope);
    }
  }
}

export function readTokens(
  document: JsonValue,
  issues: DesignIssue[],
  { file, at, overrides, budget }: DocumentPlace,
): SourceToken[] {
  if (!isJsonObject(document)) {
    issues.push({
      file,
      ...(at.length > 0 && { path: at.join(".") }),
      message: "must be a JSON object of tokens and groups",
    });
    return [];
  }
  const walk: Walk = {
    fileOf: ([key]) => (overrides.homes.has(key) ? overrides.file : file),
    placeOf: (path) => {
      const [key, ...rest] = path;
      const home = overrides.homes.get(key);
      return home === undefined ? [...at, ...path] : [...home, ...rest];
    },
    issues,
    tokens: [],
    budget,
  };
  visitGroup(walk, document, [], ROOT);
  return walk.tokens;
}
