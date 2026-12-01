import { z } from "zod";
import { AXES, type Axis, type AxisCondition } from "./axes";
import { isJsonObject, isString, type JsonValue, property } from "./json";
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

/** Every axis context, in the order of {@link AXES}. */
const CONDITIONS: readonly AxisCondition[] = [
  { axis: "theme", context: "light" },
  { axis: "theme", context: "dark" },
  { axis: "contrast", context: "normal" },
  { axis: "contrast", context: "increased" },
];

const sources = z.array(z.json());
const metadata = {
  description: z.string().optional(),
  $extensions: z.record(z.string(), z.json()).optional(),
};

const resolverSchema = z.strictObject({
  $schema: z.string().optional(),
  $defs: z.json().optional(),
  $extensions: z.record(z.string(), z.json()).optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  version: z.literal("2025.10"),
  sets: z
    .record(z.string(), z.strictObject({ ...metadata, sources }))
    .optional(),
  modifiers: z
    .record(
      z.string(),
      z.strictObject({
        ...metadata,
        default: z.string().optional(),
        contexts: z.record(z.string(), sources),
      }),
    )
    .optional(),
  resolutionOrder: z.array(z.json()),
});

type ResolverDocument = z.output<typeof resolverSchema>;

const POINTER = /^#\/(sets|modifiers)\/([^/]+)$/u;

interface Step {
  readonly kind: "sets" | "modifiers";
  readonly name: string;
}

function isAxis(name: string): name is Axis {
  return Object.hasOwn(AXES, name);
}

function isMessage(step: Step | string): step is string {
  return typeof step === "string";
}

function own<T>(
  record: Readonly<Record<string, T>> | undefined,
  key: string,
): T | undefined {
  return record !== undefined && Object.hasOwn(record, key)
    ? record[key]
    : undefined;
}

function stepOf(entry: JsonValue): Step | string {
  if (!isJsonObject(entry) || !Object.hasOwn(entry, "$ref")) {
    return "inline sets and modifiers are not supported: declare it under sets or modifiers and reference it";
  }
  const reference = property(entry, "$ref");
  if (Object.keys(entry).length !== 1 || !isString(reference)) {
    return "a reference holds a $ref string and nothing else";
  }
  const match = POINTER.exec(reference);
  const name = match?.[2]?.replaceAll("~1", "/").replaceAll("~0", "~");
  if (match === null || name === undefined) {
    return `${reference} must point at #/sets/<name> or #/modifiers/<name>`;
  }
  return { kind: match[1] === "sets" ? "sets" : "modifiers", name };
}

class ResolverReader {
  readonly #cache = new Map<string, readonly SourceToken[]>();

  constructor(
    private readonly source: SourceFiles,
    private readonly file: string,
  ) {}

  report(path: string, message: string): void {
    this.source.issues.push({ file: this.file, path, message });
  }

  tokensOf(entry: JsonValue, path: string): readonly SourceToken[] {
    if (!isJsonObject(entry) || !Object.hasOwn(entry, "$ref")) {
      return readTokens(entry, this.file, this.source.issues);
    }
    const reference = property(entry, "$ref");
    if (Object.keys(entry).length !== 1 || !isString(reference)) {
      this.report(path, "a reference holds a $ref string and nothing else");
      return [];
    }
    if (reference.startsWith("#")) {
      this.report(
        path,
        "a source is a token file or inline tokens: sets and modifiers are referenced from resolutionOrder only",
      );
      return [];
    }
    const file = resolvePath(this.file, reference);
    if (file === undefined) {
      this.report(
        path,
        `${reference} must be a relative path that stays inside the design directory`,
      );
      return [];
    }
    const cached = this.#cache.get(file);
    if (cached !== undefined) return cached;
    const json = readJson(this.source, file);
    const tokens =
      json === undefined ? [] : readTokens(json, file, this.source.issues);
    this.#cache.set(file, tokens);
    return tokens;
  }

  setLayers(
    document: ResolverDocument,
    name: string,
    path: string,
  ): TokenLayer[] {
    const set = own(document.sets, name);
    if (set === undefined) {
      this.report(path, `#/sets/${name} names no set`);
      return [];
    }
    return set.sources.map((entry, index) => ({
      when: undefined,
      tokens: this.tokensOf(entry, `sets.${name}.sources.${index}`),
    }));
  }

  modifierLayers(
    document: ResolverDocument,
    name: string,
    path: string,
  ): TokenLayer[] {
    const modifier = own(document.modifiers, name);
    if (modifier === undefined) {
      this.report(path, `#/modifiers/${name} names no modifier`);
      return [];
    }
    if (!isAxis(name)) {
      this.report(
        `modifiers.${name}`,
        `the DMS compiles the modifiers ${Object.keys(AXES).join(" and ")} only`,
      );
      return [];
    }
    const expected = CONDITIONS.filter((condition) => condition.axis === name);
    const declared = Object.keys(modifier.contexts);
    if (
      declared.length !== expected.length ||
      !expected.every(({ context }) => declared.includes(context))
    ) {
      const contexts = expected.map(({ context }) => context).join(" and ");
      this.report(`modifiers.${name}.contexts`, `must be exactly ${contexts}`);
      return [];
    }
    if (
      modifier.default !== undefined &&
      !declared.includes(modifier.default)
    ) {
      this.report(`modifiers.${name}.default`, "must name one of the contexts");
    }
    return expected.flatMap((when) =>
      (own(modifier.contexts, when.context) ?? []).map((entry, index) => ({
        when,
        tokens: this.tokensOf(
          entry,
          `modifiers.${name}.contexts.${when.context}.${index}`,
        ),
      })),
    );
  }
}

/** The token layers of the DTCG resolver document `file`, in resolution order. */
export function readResolver(source: SourceFiles, file: string): TokenLayer[] {
  const json = readJson(source, file);
  if (json === undefined) return [];
  const parsed = resolverSchema.safeParse(json);
  if (!parsed.success) {
    source.issues.push(...schemaIssues(file, parsed.error));
    return [];
  }
  const reader = new ResolverReader(source, file);
  return parsed.data.resolutionOrder.flatMap((entry, index) => {
    const path = `resolutionOrder.${index}`;
    const step = stepOf(entry);
    if (isMessage(step)) {
      reader.report(path, step);
      return [];
    }
    return step.kind === "sets"
      ? reader.setLayers(parsed.data, step.name, path)
      : reader.modifierLayers(parsed.data, step.name, path);
  });
}
