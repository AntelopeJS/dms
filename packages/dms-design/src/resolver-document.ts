import type { z } from "zod";
import { AXES, type Axis, type AxisCondition, CONDITIONS } from "./axes";
import type { ColorMode } from "./envelope";
import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  property,
} from "./json";
import {
  formatPointer,
  fragmentPointer,
  holds,
  type Pointer,
  valueAt,
} from "./json-pointer";
import { resolvePath } from "./relative-path";
import { contextsRefusal } from "./modifier-contexts";
import { modifierSchema, resolverSchema, setSchema } from "./resolver-schema";
import { readJson, schemaIssues, type SourceFiles } from "./source-files";
import { readTokens, type SourceToken, TokenBudget } from "./token-documents";

/**
 * The tokens of one source of the resolver, with the axis context they apply
 * under. A set applies under every input, so its `when` is undefined.
 */
export interface TokenLayer {
  readonly when: AxisCondition | undefined;
  readonly tokens: readonly SourceToken[];
}

type Position = "source" | "resolutionOrder";

const REFERENCE_DEPTH = 64;
const SOURCE_COUNT = 10_000;

interface Home {
  readonly at: Pointer;
  readonly followed: readonly string[];
}

interface Landing {
  readonly value: JsonValue;
  readonly file: string;
  readonly place: Pointer | undefined;
  readonly overrides: ReadonlyMap<string, Home>;
  readonly followed: readonly string[];
}

function isAxis(name: string): name is Axis {
  return Object.hasOwn(AXES, name);
}

function isReference(value: JsonValue): value is JsonObject {
  return isJsonObject(value) && Object.hasOwn(value, "$ref");
}

function own<T>(
  record: Readonly<Record<string, T>> | undefined,
  key: string,
): T | undefined {
  return record !== undefined && Object.hasOwn(record, key)
    ? record[key]
    : undefined;
}

function declaredAt(place: Pointer | undefined):
  | {
      readonly kind: "sets" | "modifiers";
      readonly name: string;
      readonly place: Pointer;
    }
  | undefined {
  if (place?.length !== 2) return undefined;
  const [kind, name] = place;
  return kind === "sets" || kind === "modifiers"
    ? { kind, name, place }
    : undefined;
}

function homeOf(landing: Landing, place: Pointer, key: string): Home {
  return (
    landing.overrides.get(key) ?? {
      at: [...place, key],
      followed: landing.followed,
    }
  );
}

class ResolverReader {
  readonly budget = new TokenBudget();
  readonly #files = new Map<string, JsonValue | undefined>();
  readonly #inlineNames = new Map<string, Pointer>();
  readonly #sound = new Set<string>();
  #isChecking = false;
  #depth = 0;
  #sources = 0;

  constructor(
    private readonly source: SourceFiles,
    private readonly file: string,
    private readonly document: JsonValue,
    private readonly colorModes: readonly ColorMode[],
  ) {}

  orderLayers(entry: JsonValue, index: number): TokenLayer[] {
    const at = ["resolutionOrder", String(index)];
    if (!isReference(entry)) return this.inlineLayers(entry, at);
    return this.deeper(at, [], () => this.referencedLayers(entry, at));
  }

  private referencedLayers(entry: JsonObject, at: Pointer): TokenLayer[] {
    const landing = this.follow(entry, at, "resolutionOrder", []);
    if (landing === undefined) return [];
    const declared = declaredAt(landing.place);
    if (declared?.kind === "sets")
      return this.setLayers(landing, declared.place);
    if (declared?.kind === "modifiers") {
      return this.unlessSound(landing, declared.place, () =>
        this.modifierLayers(
          declared.name,
          declared.place,
          landing,
          declared.place,
        ),
      );
    }
    this.report(
      at,
      `${landing.place === undefined ? landing.file : formatPointer(landing.place)} is neither a set, #/sets/<name>, nor a modifier, #/modifiers/<name>`,
    );
    return [];
  }

  /** Reads what the document declares and `resolutionOrder` does not reach, for its problems. */
  checkDeclared(): void {
    this.#isChecking = true;
    for (const kind of ["sets", "modifiers"] as const) {
      const declared = valueAt(this.document, [kind]);
      if (declared === undefined || !isJsonObject(declared)) continue;
      for (const [name, value] of Object.entries(declared)) {
        const place = [kind, name];
        const landing: Landing = {
          value,
          file: this.file,
          place,
          overrides: new Map(),
          followed: [formatPointer(place)],
        };
        if (kind === "sets") this.setTokens(landing, place);
        else {
          this.unlessSound(landing, place, () =>
            this.modifierLayers(name, place, landing, place),
          );
        }
      }
    }
  }

  private inlineLayers(entry: JsonValue, at: Pointer): TokenLayer[] {
    if (!isJsonObject(entry)) {
      this.report(
        at,
        "must be a reference to a set or a modifier, or an inline set or modifier with a name and a type",
      );
      return [];
    }
    const name = this.inlineName(property(entry, "name"), at);
    const type = property(entry, "type");
    if (type !== "set" && type !== "modifier") {
      this.report(
        [...at, "type"],
        type === undefined
          ? 'is required: an inline set or modifier has the type "set" or "modifier"'
          : 'must be "set" or "modifier"',
      );
      return [];
    }
    if (name === undefined) return [];
    const landing: Landing = {
      value: Object.fromEntries(
        Object.entries(entry).filter(
          ([key]) => key !== "name" && key !== "type",
        ),
      ),
      file: this.file,
      place: at,
      overrides: new Map(),
      followed: [],
    };
    return type === "set"
      ? this.setLayers(landing, at)
      : this.modifierLayers(name, [...at, "name"], landing, at);
  }

  private inlineName(
    name: JsonValue | undefined,
    at: Pointer,
  ): string | undefined {
    const namedAt = [...at, "name"];
    if (!isString(name)) {
      this.report(
        namedAt,
        name === undefined
          ? "is required: an inline set or modifier has a name"
          : "must be a string",
      );
      return undefined;
    }
    const first = this.#inlineNames.get(name);
    if (first !== undefined) {
      this.report(
        namedAt,
        `${name} already names ${first.join(".")}: each inline set or modifier has a name of its own`,
      );
      return undefined;
    }
    this.#inlineNames.set(name, at);
    return name;
  }

  private report(at: Pointer, message: string): void {
    this.source.issues.push({ file: this.file, path: at.join("."), message });
  }

  private deeper<T>(at: Pointer, refused: T, step: () => T): T {
    if (this.#depth === REFERENCE_DEPTH) {
      this.report(
        at,
        `is more than ${REFERENCE_DEPTH} references deep: a chain of references holds at most ${REFERENCE_DEPTH}`,
      );
      return refused;
    }
    this.#depth += 1;
    const result = step();
    this.#depth -= 1;
    return result;
  }

  private sourceTokens(
    entry: JsonValue,
    at: Pointer,
    followed: readonly string[],
  ): (readonly SourceToken[])[] {
    this.#sources += 1;
    if (this.#sources === SOURCE_COUNT + 1) {
      this.report(
        at,
        `takes the resolver document past ${SOURCE_COUNT} sources, the most it may expand to`,
      );
    }
    if (this.#sources > SOURCE_COUNT || this.budget.isSpent) return [];
    if (!isReference(entry)) {
      return [
        readTokens(entry, this.source.issues, {
          file: this.file,
          at,
          overrides: { file: this.file, homes: new Map() },
          budget: this.budget,
        }),
      ];
    }
    return this.deeper(at, [], () =>
      this.referencedTokens(entry, at, followed),
    );
  }

  private referencedTokens(
    entry: JsonObject,
    at: Pointer,
    followed: readonly string[],
  ): (readonly SourceToken[])[] {
    const landing = this.follow(entry, at, "source", followed);
    if (landing === undefined) return [];
    const declared = declaredAt(landing.place);
    if (declared?.kind === "sets")
      return this.setTokens(landing, declared.place);
    return [
      readTokens(landing.value, this.source.issues, {
        file: landing.file,
        at: landing.place ?? [],
        overrides: {
          file: this.file,
          homes: new Map(
            [...landing.overrides].map(([key, home]) => [key, home.at]),
          ),
        },
        budget: this.budget,
      }),
    ];
  }

  private setLayers(landing: Landing, place: Pointer): TokenLayer[] {
    return this.setTokens(landing, place).map((tokens) => ({
      when: undefined,
      tokens,
    }));
  }

  /**
   * Skips, while checking, a declaration already read as written without a
   * problem, so its sources and tokens count once against the limits.
   */
  private unlessSound<T>(
    { overrides }: Landing,
    place: Pointer,
    read: () => T[],
  ): T[] {
    if (overrides.size > 0) return read();
    const declaration = formatPointer(place);
    if (this.#isChecking && this.#sound.has(declaration)) return [];
    const { length } = this.source.issues;
    const result = read();
    if (this.source.issues.length === length) this.#sound.add(declaration);
    return result;
  }

  private setTokens(
    landing: Landing,
    place: Pointer,
  ): (readonly SourceToken[])[] {
    return this.unlessSound(landing, place, () => {
      const set = this.parse(setSchema, landing, place);
      if (set === undefined) return [];
      const { at, followed } = homeOf(landing, place, "sources");
      return set.sources.flatMap((entry, index) =>
        this.sourceTokens(entry, [...at, String(index)], followed),
      );
    });
  }

  private modifierLayers(
    name: string,
    namedAt: Pointer,
    landing: Landing,
    place: Pointer,
  ): TokenLayer[] {
    if (!isAxis(name)) {
      this.report(
        namedAt,
        `the DMS compiles the modifiers ${Object.keys(AXES).join(" and ")} only`,
      );
      return [];
    }
    const modifier = this.parse(modifierSchema, landing, place);
    if (modifier === undefined) return [];
    const expected = CONDITIONS.filter((condition) => condition.axis === name);
    const declared = Object.keys(modifier.contexts);
    const { at, followed } = homeOf(landing, place, "contexts");
    const refusal = contextsRefusal(name, expected, declared, this.colorModes);
    if (refusal !== undefined) {
      this.report(at, refusal);
      return [];
    }
    if (
      modifier.default !== undefined &&
      !declared.includes(modifier.default)
    ) {
      this.report(
        homeOf(landing, place, "default").at,
        "must name one of the contexts",
      );
    }
    return expected.flatMap((when) =>
      (own(modifier.contexts, when.context) ?? []).flatMap((entry, index) =>
        this.sourceTokens(
          entry,
          [...at, when.context, String(index)],
          followed,
        ).map((tokens) => ({ when, tokens })),
      ),
    );
  }

  private parse<T>(
    schema: z.ZodType<T>,
    landing: Landing,
    place: Pointer,
  ): T | undefined {
    const parsed = schema.safeParse(landing.value);
    if (parsed.success) return parsed.data;
    this.source.issues.push(
      ...schemaIssues(this.file, parsed.error, ([key, ...rest]) =>
        key === undefined
          ? place
          : [...homeOf(landing, place, String(key)).at, ...rest],
      ),
    );
    return undefined;
  }

  private follow(
    entry: JsonObject,
    at: Pointer,
    position: Position,
    followed: readonly string[],
  ): Landing | undefined {
    const { $ref: reference, ...beside } = entry;
    if (!isString(reference)) {
      this.report(at, "$ref must be a string");
      return undefined;
    }
    const landing = reference.startsWith("#")
      ? this.inDocument(reference, at, position, followed)
      : this.tokenFile(reference, at, followed);
    if (landing === undefined || Object.keys(beside).length === 0) {
      return landing;
    }
    if (!isJsonObject(landing.value)) {
      this.report(
        at,
        `${reference} is not an object, so the keys beside $ref have nothing to override`,
      );
      return undefined;
    }
    const overrides = new Map(landing.overrides);
    for (const key of Object.keys(beside)) {
      overrides.set(key, { at: [...at, key], followed });
    }
    return { ...landing, value: { ...landing.value, ...beside }, overrides };
  }

  private inDocument(
    reference: string,
    at: Pointer,
    position: Position,
    followed: readonly string[],
  ): Landing | undefined {
    const place = fragmentPointer(reference.slice(1));
    if (place === undefined) {
      this.report(
        at,
        `${reference} is not a JSON pointer: #/ then the keys, / written ~1 and ~ written ~0`,
      );
      return undefined;
    }
    if (place[0] === "resolutionOrder") {
      this.report(
        at,
        `${reference}: nothing may reference a resolutionOrder item`,
      );
      return undefined;
    }
    if (place[0] === "modifiers" && position === "source") {
      this.report(
        at,
        `${reference}: only resolutionOrder references a modifier, not a set or a context`,
      );
      return undefined;
    }
    const written = formatPointer(place);
    const start = followed.indexOf(written);
    if (start !== -1) {
      this.report(
        at,
        `is part of a reference cycle: ${[...followed.slice(start), written].join(" -> ")}`,
      );
      return undefined;
    }
    if (holds(place, at)) {
      this.report(
        at,
        `${reference} holds this reference, so it would include itself`,
      );
      return undefined;
    }
    const value = valueAt(this.document, place);
    if (value === undefined) {
      this.report(at, `${reference} points at nothing in the document`);
      return undefined;
    }
    return isReference(value)
      ? this.deeper(place, undefined, () =>
          this.follow(value, place, position, [...followed, written]),
        )
      : {
          value,
          file: this.file,
          place,
          overrides: new Map(),
          followed: [...followed, written],
        };
  }

  private tokenFile(
    reference: string,
    at: Pointer,
    followed: readonly string[],
  ): Landing | undefined {
    if (reference.includes("#")) {
      this.report(
        at,
        `${reference} points into a file: a reference names a whole token file`,
      );
      return undefined;
    }
    const file = resolvePath(this.file, reference);
    if (file === undefined) {
      this.report(
        at,
        `${reference} must be a plain relative path that stays inside the design directory: no percent-encoding, no control character`,
      );
      return undefined;
    }
    if (!this.#files.has(file))
      this.#files.set(file, readJson(this.source, file));
    const value = this.#files.get(file);
    return value === undefined
      ? undefined
      : { value, file, place: undefined, overrides: new Map(), followed };
  }
}

export function readResolver(
  source: SourceFiles,
  file: string,
  colorModes: readonly ColorMode[] = AXES.theme,
): TokenLayer[] {
  const json = readJson(source, file);
  if (json === undefined) return [];
  const parsed = resolverSchema.safeParse(json);
  if (!parsed.success) {
    source.issues.push(...schemaIssues(file, parsed.error));
    return [];
  }
  const reader = new ResolverReader(source, file, json, colorModes);
  const layers = parsed.data.resolutionOrder.flatMap((entry, index) =>
    reader.orderLayers(entry, index),
  );
  reader.checkDeclared();
  if (reader.budget.isSpent) source.issues.push(reader.budget.issue(file));
  return layers;
}
