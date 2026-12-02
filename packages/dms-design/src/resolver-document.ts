import { z } from "zod";
import { AXES, type Axis, type AxisCondition } from "./axes";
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
import { readJson, schemaIssues, type SourceFiles } from "./source-files";
import { readTokens, type SourceToken } from "./token-documents";

/**
 * The tokens of one source of the resolver, with the axis context they apply
 * under. A set applies under every input, so its `when` is undefined.
 */
export interface TokenLayer {
  readonly when: AxisCondition | undefined;
  readonly tokens: readonly SourceToken[];
}

const CONDITIONS: readonly AxisCondition[] = [
  ...AXES.theme.map((context): AxisCondition => ({ axis: "theme", context })),
  ...AXES.contrast.map((context): AxisCondition => ({
    axis: "contrast",
    context,
  })),
];

const sources = z.array(z.json());
const metadata = {
  description: z.string().optional(),
  $extensions: z.record(z.string(), z.json()).optional(),
};
const setSchema = z.strictObject({ ...metadata, sources });
const modifierSchema = z.strictObject({
  ...metadata,
  default: z.string().optional(),
  contexts: z.record(z.string(), sources),
});

const resolverSchema = z.strictObject({
  $schema: z.string().optional(),
  $defs: z.json().optional(),
  $extensions: z.record(z.string(), z.json()).optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  version: z.literal("2025.10"),
  sets: z.record(z.string(), setSchema).optional(),
  modifiers: z.record(z.string(), modifierSchema).optional(),
  resolutionOrder: z.array(z.json()),
});

type Position = "source" | "resolutionOrder";

interface Landing {
  readonly value: JsonValue;
  readonly file: string;
  readonly place: Pointer | undefined;
  readonly overriddenKeys: ReadonlySet<string>;
  readonly overridesAt: Pointer;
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

function declaredAt(
  place: Pointer | undefined,
): { readonly kind: "sets" | "modifiers"; readonly name: string } | undefined {
  if (place?.length !== 2) return undefined;
  const [kind, name] = place;
  return kind === "sets" || kind === "modifiers" ? { kind, name } : undefined;
}

function entriesUnder(
  landing: Landing,
  key: string,
): { readonly at: Pointer; readonly followed: readonly string[] } {
  return landing.place !== undefined && !landing.overriddenKeys.has(key)
    ? { at: [...landing.place, key], followed: landing.followed }
    : {
        at: [...landing.overridesAt, key],
        followed: landing.followed.slice(0, -1),
      };
}

class ResolverReader {
  readonly #files = new Map<string, JsonValue | undefined>();
  readonly #inlineNames = new Map<string, Pointer>();

  constructor(
    private readonly source: SourceFiles,
    private readonly file: string,
    private readonly document: JsonValue,
  ) {}

  orderLayers(entry: JsonValue, index: number): TokenLayer[] {
    const at = ["resolutionOrder", String(index)];
    if (!isReference(entry)) return this.inlineLayers(entry, at);
    const landing = this.follow(entry, at, "resolutionOrder", []);
    if (landing === undefined) return [];
    const declared = declaredAt(landing.place);
    if (declared?.kind === "sets") return this.setLayers(landing);
    if (declared?.kind === "modifiers") {
      return this.modifierLayers(
        declared.name,
        ["modifiers", declared.name],
        landing,
      );
    }
    this.report(
      at,
      `${landing.place === undefined ? landing.file : formatPointer(landing.place)} is neither a set, #/sets/<name>, nor a modifier, #/modifiers/<name>`,
    );
    return [];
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
      overriddenKeys: new Set(),
      overridesAt: at,
      followed: [],
    };
    return type === "set"
      ? this.setLayers(landing)
      : this.modifierLayers(name, [...at, "name"], landing);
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

  private sourceTokens(
    entry: JsonValue,
    at: Pointer,
    followed: readonly string[],
  ): (readonly SourceToken[])[] {
    if (!isReference(entry)) {
      return [readTokens(entry, this.file, this.source.issues)];
    }
    const landing = this.follow(entry, at, "source", followed);
    if (landing === undefined) return [];
    if (declaredAt(landing.place)?.kind === "sets") {
      return this.setTokens(landing);
    }
    return [
      readTokens(landing.value, landing.file, this.source.issues, {
        file: this.file,
        keys: landing.overriddenKeys,
      }),
    ];
  }

  private setLayers(landing: Landing): TokenLayer[] {
    return this.setTokens(landing).map((tokens) => ({
      when: undefined,
      tokens,
    }));
  }

  private setTokens(landing: Landing): (readonly SourceToken[])[] {
    const set = this.parse(setSchema, landing);
    if (set === undefined) return [];
    const { at, followed } = entriesUnder(landing, "sources");
    return set.sources.flatMap((entry, index) =>
      this.sourceTokens(entry, [...at, String(index)], followed),
    );
  }

  private modifierLayers(
    name: string,
    namedAt: Pointer,
    landing: Landing,
  ): TokenLayer[] {
    if (!isAxis(name)) {
      this.report(
        namedAt,
        `the DMS compiles the modifiers ${Object.keys(AXES).join(" and ")} only`,
      );
      return [];
    }
    const modifier = this.parse(modifierSchema, landing);
    if (modifier === undefined) return [];
    const expected = CONDITIONS.filter((condition) => condition.axis === name);
    const declared = Object.keys(modifier.contexts);
    const { at, followed } = entriesUnder(landing, "contexts");
    if (
      declared.length !== expected.length ||
      !expected.every(({ context }) => declared.includes(context))
    ) {
      const contexts = expected.map(({ context }) => context).join(" and ");
      this.report(at, `must be exactly ${contexts}`);
      return [];
    }
    if (
      modifier.default !== undefined &&
      !declared.includes(modifier.default)
    ) {
      this.report(
        entriesUnder(landing, "default").at,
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

  private parse<T>(schema: z.ZodType<T>, landing: Landing): T | undefined {
    const parsed = schema.safeParse(landing.value);
    if (parsed.success) return parsed.data;
    this.source.issues.push(
      ...schemaIssues(this.file, parsed.error, landing.overridesAt),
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
    return {
      ...landing,
      value: { ...landing.value, ...beside },
      overriddenKeys: new Set([
        ...landing.overriddenKeys,
        ...Object.keys(beside),
      ]),
      overridesAt: at,
    };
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
      ? this.follow(value, place, position, [...followed, written])
      : {
          value,
          file: this.file,
          place,
          overriddenKeys: new Set(),
          overridesAt: at,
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
      : {
          value,
          file,
          place: undefined,
          overriddenKeys: new Set(),
          overridesAt: at,
          followed,
        };
  }
}

export function readResolver(source: SourceFiles, file: string): TokenLayer[] {
  const json = readJson(source, file);
  if (json === undefined) return [];
  const parsed = resolverSchema.safeParse(json);
  if (!parsed.success) {
    source.issues.push(...schemaIssues(file, parsed.error));
    return [];
  }
  const reader = new ResolverReader(source, file, json);
  return parsed.data.resolutionOrder.flatMap((entry, index) =>
    reader.orderLayers(entry, index),
  );
}
