import { DesignError } from "../design-error";
import { THEME_FILE } from "../envelope";
import { type DesignFiles, RESOLVER_FILE } from "../import/apply";
import { parseFile } from "../import/dtcg-tree";
import { isJsonList } from "../import/json-values";
import { refuseLongSource } from "../import/proposal";
import {
  isJsonObject,
  isString,
  type JsonObject,
  type JsonValue,
  property,
} from "../json";
import { formatPointer, fragmentPointer } from "../json-pointer";
import { type DesignReader, parseDesign } from "../read-design";
import { resolvePath } from "../relative-path";
import { compact } from "../token-json";

/** The `$extensions` key under which an export carries what DTCG has no place for: `theme.json`, the vision, the resolver's path. */
export const EXPORT_EXTENSION = "com.antelopejs.dms";

const FILES = "com.antelopejs.dms.files";

function jsonText(value: JsonValue): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function objectAt(value: JsonObject, key: string): JsonObject {
  const child = property(value, key);
  return child !== undefined && isJsonObject(child) ? child : {};
}

function without(value: JsonObject, key: string): JsonObject {
  return Object.fromEntries(
    Object.entries(value).filter(([each]) => each !== key),
  );
}

function withEntry(
  value: JsonObject,
  key: string,
  entry: JsonObject,
): JsonObject {
  const rest = without(value, key);
  return Object.keys(entry).length === 0 ? rest : { ...rest, [key]: entry };
}

function replaceReferences(
  value: JsonValue,
  replace: (reference: string) => string | undefined,
): JsonValue {
  if (isJsonList(value))
    return value.map((each) => replaceReferences(each, replace));
  if (!isJsonObject(value)) return value;
  const reference = property(value, "$ref");
  const replaced = isString(reference) ? replace(reference) : undefined;
  return Object.fromEntries(
    Object.entries(value).map(([key, each]) => [
      key,
      key === "$ref" && replaced !== undefined
        ? replaced
        : replaceReferences(each, replace),
    ]),
  );
}

function readJson(read: DesignReader, file: string): JsonValue {
  const text = read(file);
  if (text === undefined)
    throw new DesignError([{ file, message: "does not exist" }]);
  return parseFile(file, text);
}

function relativeTo(from: string, path: string): string {
  const fromParts = from.split("/").slice(0, -1);
  const parts = path.split("/");
  let shared = 0;
  while (shared < fromParts.length && fromParts[shared] === parts[shared])
    shared++;
  return [
    ...fromParts.slice(shared).map(() => ".."),
    ...parts.slice(shared),
  ].join("/");
}

/**
 * The design system `read` returns as one DTCG 2025.10 resolver document,
 * for another tool or to bring it back with {@link importDtcg}: each token
 * file under `$defs`, each reference to it pointing there, and `theme.json`,
 * the vision and the resolver's path under `$extensions` at
 * {@link EXPORT_EXTENSION}. Logos are named, not carried. Returns undefined
 * when there is no `theme.json`; throws a {@link DesignError} when the design
 * system does not read.
 */
export function exportDtcg(read: DesignReader): string | undefined {
  const design = parseDesign(read);
  if (design === undefined) return undefined;
  const theme = readJson(read, THEME_FILE);
  const resolverFile = design.envelope.resolver;
  const document =
    resolverFile === undefined
      ? { version: "2025.10", resolutionOrder: [] }
      : readJson(read, resolverFile);
  const files: Record<string, JsonValue> = {};
  const bundled = replaceReferences(document, (reference) => {
    if (reference.startsWith("#") || resolverFile === undefined)
      return undefined;
    const path = resolvePath(resolverFile, reference);
    if (path === undefined || !design.files.includes(path)) return undefined;
    files[path] = readJson(read, path);
    return formatPointer(["$defs", FILES, path]);
  });
  if (!isJsonObject(bundled) || !isJsonObject(theme)) return undefined;
  const carried = compact([
    ["theme", theme],
    ["resolver", resolverFile],
    ["vision", design.vision],
  ]);
  const withFiles = withEntry(bundled, "$defs", {
    ...objectAt(bundled, "$defs"),
    [FILES]: files,
  });
  return jsonText(
    withEntry(withFiles, "$extensions", {
      ...objectAt(bundled, "$extensions"),
      [EXPORT_EXTENSION]: carried,
    }),
  );
}

function refuseOutside(path: string): void {
  if (resolvePath(THEME_FILE, path) !== path)
    throw new DesignError([
      {
        file: path,
        message:
          "must be a plain relative path that stays inside the design directory",
      },
    ]);
}

/**
 * The design files of a DTCG resolver document: one {@link exportDtcg}
 * wrote, whose files come back as they were, or another tool's, written as
 * `tokens/design.resolver.json` with `theme.json` naming it. The files are
 * read back as a design system before they are returned; compiling it is the
 * caller's, over the DMS default it may reference. Every path returned stays
 * inside the design directory. Throws a {@link DesignError} when the text is
 * not JSON, is longer than 16,000,000 characters, names a file outside the
 * design directory, or the files do not read.
 */
export function importDtcg(text: string): DesignFiles {
  refuseLongSource([text]);
  const document = parseFile("design.resolver.json", text);
  if (!isJsonObject(document))
    throw new DesignError([
      { message: "a DTCG resolver document is a JSON object" },
    ]);
  const carried = objectAt(objectAt(document, "$extensions"), EXPORT_EXTENSION);
  const exported = Object.keys(carried).length > 0;
  const named = property(carried, "resolver");
  const resolverFile = exported
    ? isString(named)
      ? named
      : undefined
    : RESOLVER_FILE;
  const files = new Map<string, string>();
  for (const [path, json] of Object.entries(
    objectAt(objectAt(document, "$defs"), FILES),
  )) {
    refuseOutside(path);
    files.set(path, jsonText(json));
  }
  const theme =
    resolverFile === undefined
      ? objectAt(carried, "theme")
      : { ...objectAt(carried, "theme"), resolver: resolverFile };
  if (resolverFile !== undefined) {
    refuseOutside(resolverFile);
    const own = withEntry(
      withEntry(document, "$defs", without(objectAt(document, "$defs"), FILES)),
      "$extensions",
      without(objectAt(document, "$extensions"), EXPORT_EXTENSION),
    );
    const restored = replaceReferences(own, (reference) => {
      const pointer = reference.startsWith("#")
        ? fragmentPointer(reference.slice(1))
        : undefined;
      const [defs, key, path] = pointer ?? [];
      return defs === "$defs" &&
        key === FILES &&
        path !== undefined &&
        pointer?.length === 3
        ? relativeTo(resolverFile, path)
        : undefined;
    });
    files.set(resolverFile, jsonText(restored));
  }
  files.set(THEME_FILE, jsonText(theme));
  const vision = property(theme, "vision");
  const carriedVision = property(carried, "vision");
  if (isString(vision) && isString(carriedVision)) {
    const visionFile = resolvePath(THEME_FILE, vision) ?? vision;
    refuseOutside(visionFile);
    if (files.has(visionFile))
      throw new DesignError([
        {
          file: visionFile,
          message: "holds the vision and another file of the document",
        },
      ]);
    files.set(visionFile, carriedVision);
  }
  parseDesign((file) => files.get(file));
  return Object.fromEntries(files);
}
