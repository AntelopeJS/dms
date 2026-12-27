import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  property,
} from "../json";
import { LITERAL_SCHEMAS, type TokenType } from "../token-values";
import { Collector, type Placement } from "./collect";
import { FALLBACK_NOTE, parseFamilies, withGenericFamily } from "./css-text";
import { type FoundToken, parseFile, walkTokens } from "./dtcg-tree";
import {
  isJsonList,
  isNumber,
  type Reading,
  readColor,
  readLength,
  readShadow,
} from "./json-values";
import {
  type ImportContext,
  type ImportProposal,
  refuseLongSource,
} from "./proposal";
import { paletteStep, Placer, recognize } from "./targets";

/** A file an import reads: its name, a path that may hold folders, and its text. */
export interface ImportFile {
  readonly name: string;
  readonly text: string;
}

interface ModeFile {
  readonly collection: string;
  readonly mode: string | undefined;
  readonly json: JsonValue;
}

const MODE_CONTEXTS: readonly (readonly [RegExp, ImportContext])[] = [
  [/^(?:light|lightmode|lighttheme|day)$/u, "light"],
  [/^(?:dark|darkmode|darktheme|night)$/u, "dark"],
  [
    /^(?:light(?:high|increased)contrast|(?:high|increased)contrastlight|iclight|lightic|lighthc)$/u,
    "light-increased",
  ],
  [
    /^(?:dark(?:high|increased)contrast|(?:high|increased)contrastdark|icdark|darkic|darkhc)$/u,
    "dark-increased",
  ],
];

const LENGTH_SCOPES = new Set([
  "CORNER_RADIUS",
  "WIDTH_HEIGHT",
  "GAP",
  "STROKE_FLOAT",
  "EFFECT_FLOAT",
  "FONT_SIZE",
  "PARAGRAPH_SPACING",
  "PARAGRAPH_INDENT",
]);
const LENGTH_WORDS =
  /(?:^|[^a-z])(?:radius|corner|spacing|gap|padding|margin|size|width|height|blur|stroke)(?:[^a-z]|$)/iu;

function modeKey(mode: string): string {
  return mode.toLowerCase().replaceAll(/[^\da-z]+/gu, "");
}

function contextOfMode(mode: string): ImportContext | undefined {
  const key = modeKey(mode);
  return MODE_CONTEXTS.find(([pattern]) => pattern.test(key))?.[1];
}

function contextIn(
  collection: readonly ModeFile[],
  { mode }: ModeFile,
): ImportContext | undefined {
  if (mode === undefined) return "base";
  const known = collection.some(
    (file) => file.mode !== undefined && contextOfMode(file.mode) !== undefined,
  );
  if (known) return contextOfMode(mode);
  return mode === collection[0]?.mode ? "base" : undefined;
}

function modeFile(file: ImportFile): ModeFile {
  const json = parseFile(file.name, file.text);
  const extensions = isJsonObject(json)
    ? property(json, "$extensions")
    : undefined;
  const named =
    extensions !== undefined && isJsonObject(extensions)
      ? property(extensions, "com.figma.modeName")
      : undefined;
  const folders = file.name.split("/");
  const base = (folders.pop() ?? "").replace(/(?:\.tokens)?\.json$/u, "");
  const folder = folders.join("/");
  if (isString(named)) return { collection: folder, mode: named, json };
  const dot = base.lastIndexOf(".");
  return dot > 0
    ? {
        collection: [folder, base.slice(0, dot)]
          .filter((part) => part !== "")
          .join("/"),
        mode: base.slice(dot + 1),
        json,
      }
    : { collection: folder, mode: undefined, json };
}

function scopesOf(extensions: JsonObject | undefined): readonly string[] {
  if (extensions === undefined) return [];
  const nested = property(extensions, "com.figma");
  const scopes =
    property(extensions, "com.figma.scopes") ??
    (nested !== undefined && isJsonObject(nested)
      ? property(nested, "scopes")
      : undefined);
  return isJsonList(scopes) ? scopes.filter(isString) : [];
}

function readDimension(value: JsonValue): Reading {
  const length = readLength(value);
  if (length === undefined)
    return {
      kind: "invalid",
      reason: `a dimension holding ${JSON.stringify(value).slice(0, 40)}: the source gives the wrong type`,
    };
  return isNumber(value)
    ? {
        value: { type: "dimension", value: length },
        note: "a number read as px",
      }
    : { value: { type: "dimension", value: length } };
}

function readNumber(token: FoundToken, name: string): Reading {
  const { value } = token;
  if (!isNumber(value))
    return {
      kind: "invalid",
      reason: `a number holding ${JSON.stringify(value).slice(0, 40)}: the source gives the wrong type`,
    };
  const scopes = scopesOf(token.extensions);
  const length =
    scopes.some((scope) => LENGTH_SCOPES.has(scope)) ||
    (scopes.every((scope) => scope === "ALL_SCOPES") &&
      LENGTH_WORDS.test(name));
  return length
    ? {
        value: { type: "dimension", value: { value, unit: "px" } },
        note: "a number Figma uses as a length, read as px",
      }
    : { value: { type: "number", value } };
}

function readTyped(token: FoundToken, name: string): Reading {
  const { type, value } = token;
  switch (type) {
    case "color":
      return readColor(value);
    case "dimension":
      return readDimension(value);
    case "number":
      return readNumber(token, name);
    case "fontFamily": {
      const families = isString(value)
        ? parseFamilies(value)
        : isJsonList(value)
          ? value.filter(isString).filter((family) => family.trim() !== "")
          : undefined;
      if (families === undefined || families.length === 0)
        return { kind: "invalid", reason: "a font family that is not text" };
      const stack = withGenericFamily(families);
      return {
        value: { type: "fontFamily", value: stack },
        note: stack.length > families.length ? FALLBACK_NOTE : undefined,
      };
    }
    case "fontWeight": {
      const parsed = LITERAL_SCHEMAS.fontWeight.safeParse(
        isString(value) ? value.toLowerCase() : value,
      );
      return parsed.success
        ? { value: { type: "fontWeight", value: parsed.data } }
        : { kind: "invalid", reason: "a font weight the DMS cannot read" };
    }
    case "shadow": {
      const layers = readShadow(value);
      return layers === undefined
        ? { kind: "invalid", reason: "a shadow the DMS cannot read" }
        : { value: { type: "shadow", value: layers } };
    }
    case "gradient":
      return {
        kind: "type",
        reason:
          "a gradient: an import does not read stops, so write a gradient token by hand",
      };
    case "string":
    case "boolean":
      return {
        kind: "type",
        reason: `a ${type} variable: DTCG has no ${type} type and no DMS variable reads it`,
      };
    default:
      return {
        kind: "type",
        reason: `${type === undefined ? "no type" : `the type ${type}`}: not one the DMS compiles`,
      };
  }
}

function aliasOf({ value }: FoundToken): string | undefined {
  return isString(value) && /^\{[^{}]+\}$/u.test(value)
    ? value.slice(1, -1).split(".").join("/")
    : undefined;
}

/**
 * Reads Figma variables exported as DTCG files: the native export (one file
 * per mode, `com.figma.modeName`), a plugin's single-file export, or the
 * REST API files named `<collection>.<mode>.json`. Light, dark and their
 * high-contrast modes become the DMS contexts; a collection with none of them
 * takes its first mode; the other modes are left out as another theme, or as
 * a contrast the DMS lacks. Names map onto the DMS variables through the
 * Material 3 or iOS table when the file uses one, and are otherwise scored.
 * The result is a proposal the person checks before it is applied. Throws a
 * `DesignError` when a file is not JSON or the files together are
 * longer than 16,000,000 characters.
 */
export function importFigma(files: readonly ImportFile[]): ImportProposal {
  refuseLongSource(files.map((file) => file.text));
  const modes = files.map(modeFile);
  const collector = new Collector();
  const owners = new Map<string, string>();
  const byCollection = new Map<string, ModeFile[]>();
  for (const file of modes)
    byCollection.set(file.collection, [
      ...(byCollection.get(file.collection) ?? []),
      file,
    ]);
  for (const collection of byCollection.values()) {
    for (const file of collection) {
      const context = contextIn(collection, file);
      for (const token of walkTokens(file.json)) {
        const id = token.path.join("/");
        if (context === undefined) {
          const medium =
            file.mode !== undefined &&
            modeKey(file.mode).includes("mediumcontrast");
          collector.skip(
            id,
            file.mode,
            medium ? "no-context" : "alternative-theme",
            medium
              ? `the mode ${file.mode ?? ""} has no DMS context: the DMS has normal and increased contrast`
              : `the mode ${file.mode ?? ""} is another theme of the file: a project has one theme`,
          );
          continue;
        }
        const alias = aliasOf(token);
        const owner = owners.get(id) ?? file.collection;
        if (owner !== file.collection || alias === id) {
          collector.skip(
            id,
            file.mode,
            "invalid",
            "another collection holds a variable of the same name, which the import keeps",
          );
          continue;
        }
        owners.set(id, owner);
        if (alias !== undefined) {
          collector.alias(id, context, alias, file.mode);
          continue;
        }
        const reading = readTyped(token, id);
        if ("kind" in reading)
          collector.skip(id, file.mode, reading.kind, reading.reason);
        else
          collector.literal(
            id,
            context,
            reading.value,
            file.mode,
            reading.note,
          );
      }
    }
  }
  const placer = new Placer(recognize(owners.keys()));
  const place = (id: string, type: TokenType): Placement => {
    const known = placer.known(id, id);
    if (known !== undefined) return known;
    const step = type === "color" ? paletteStep(id.split("/")) : undefined;
    return step === undefined
      ? placer.guess(id, id, type)
      : placer.palette(step);
  };
  const { rows, leftovers } = collector.rows(place);
  return {
    format: "figma",
    vocabulary: placer.vocabulary,
    rows,
    roles: placer.roles(),
    leftovers,
  };
}
