import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { THEME_FILE } from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignTokenFile,
} from "@antelopejs/interface-dms-builder";
import { jsonObjectSchema } from "./design-update";
import { contentVersion } from "./page-structure";
import { resolveProjectRoot } from "./project";

/** The project's design system, at its root. */
export const DESIGN_DIRECTORY = "design";

export const VISION_FILE = "vision.md";

export const TOKEN_DIRECTORY = "tokens";

export const RESOLVER_FILE = `${TOKEN_DIRECTORY}/design.resolver.json`;

const TOKEN_FILE_NAMES: Readonly<Record<DesignTokenFile, string>> = {
  base: "base.tokens.json",
  light: "light.tokens.json",
  dark: "dark.tokens.json",
};

export const TOKEN_FILES: readonly DesignTokenFile[] = [
  "base",
  "light",
  "dark",
];

/** A token file's path in the design directory. */
export function tokenFilePath(file: DesignTokenFile): string {
  return `${TOKEN_DIRECTORY}/${TOKEN_FILE_NAMES[file]}`;
}

/** The `theme.json` fields that name files the builder writes. */
export const BUILDER_THEME_FIELDS = ["vision", "resolver"] as const;

/**
 * The resolver document the builder writes: `base` under every input, then
 * the file of the theme context. It lists every token file, so it never
 * changes; a token file without tokens holds `{}`.
 */
const RESOLVER: DesignJsonObject = {
  $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
  version: "2025.10",
  sets: {
    base: { sources: [{ $ref: TOKEN_FILE_NAMES.base }] },
  },
  modifiers: {
    theme: {
      default: "light",
      contexts: {
        light: [{ $ref: TOKEN_FILE_NAMES.light }],
        dark: [{ $ref: TOKEN_FILE_NAMES.dark }],
      },
    },
  },
  resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
};

/** The files of the layout, each read for the version. */
const LAYOUT_FILES = [
  THEME_FILE,
  VISION_FILE,
  RESOLVER_FILE,
  ...TOKEN_FILES.map(tokenFilePath),
];

/** What a design file says when it does not parse: its path and why. */
export interface FileProblem {
  file: string;
  message: string;
}

/** The project's design directory as read from disk. */
export interface DesignFiles {
  /** Absolute path. */
  directory: string;
  /** The text of each file of the layout, by its path in the directory. */
  texts: ReadonlyMap<string, string>;
  /** The first file of the layout that is not one to read: a folder, or a link out of the directory. */
  refused: FileProblem | undefined;
  version: string;
}

export function designDirectory(): string {
  return path.join(resolveProjectRoot(), DESIGN_DIRECTORY);
}

function isInside(directory: string, filePath: string): boolean {
  const relative = path.relative(directory, filePath);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

type FileRead =
  | { kind: "missing" }
  | { kind: "text"; text: string }
  | { kind: "refused"; message: string };

/** Reads a file of the directory whose real path is `root`, as `readDesign` does: never through a link out of it. */
function readInside(root: string, file: string): FileRead {
  const filePath = path.join(root, file);
  if (!fs.existsSync(filePath)) return { kind: "missing" };
  const real = fs.realpathSync(filePath);
  if (!isInside(root, real)) {
    return {
      kind: "refused",
      message: "leads out of the design directory through a link",
    };
  }
  return fs.statSync(real).isFile()
    ? { kind: "text", text: fs.readFileSync(real, "utf8") }
    : { kind: "refused", message: "is not a file" };
}

/** Hash of the texts of the layout's files, a missing file reading as empty. */
export function designVersion(texts: ReadonlyMap<string, string>): string {
  return contentVersion(
    LAYOUT_FILES.map((file) => texts.get(file) ?? "").join("\0"),
  );
}

export function readDesignFiles(): DesignFiles {
  const directory = designDirectory();
  const root = fs.existsSync(directory)
    ? fs.realpathSync(directory)
    : directory;
  const texts = new Map<string, string>();
  let refused: FileProblem | undefined;
  for (const file of LAYOUT_FILES) {
    const read = readInside(root, file);
    if (read.kind === "text") texts.set(file, read.text);
    if (read.kind === "refused") refused ??= { file, message: read.message };
  }
  return { directory, texts, refused, version: designVersion(texts) };
}

export function isJsonObject(
  value: DesignJson | undefined,
): value is DesignJsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type ParsedFile =
  | { kind: "missing" }
  | { kind: "object"; json: DesignJsonObject }
  | { kind: "problem"; problem: FileProblem };

function parseObject(
  texts: ReadonlyMap<string, string>,
  file: string,
): ParsedFile {
  const text = texts.get(file);
  if (text === undefined) return { kind: "missing" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return {
      kind: "problem",
      problem: { file, message: `is not valid JSON: ${String(error)}` },
    };
  }
  const parsed = jsonObjectSchema.safeParse(json);
  return parsed.success
    ? { kind: "object", json: parsed.data }
    : { kind: "problem", problem: { file, message: "is not a JSON object" } };
}

/**
 * Why the builder cannot rewrite the design in place, when it is laid out in
 * a way the builder does not write: the files would be rewritten in bulk and
 * lose what the builder does not model.
 */
function layoutProblem(
  theme: DesignJsonObject,
  resolver: DesignJsonObject | undefined,
): string | undefined {
  if (theme.vision !== undefined && theme.vision !== VISION_FILE) {
    return `${THEME_FILE} names ${JSON.stringify(theme.vision)} as its vision, where the builder writes ${VISION_FILE}`;
  }
  if (theme.resolver !== undefined && theme.resolver !== RESOLVER_FILE) {
    return `${THEME_FILE} names ${JSON.stringify(theme.resolver)} as its resolver, where the builder writes ${RESOLVER_FILE}`;
  }
  if (
    theme.resolver !== undefined &&
    !isDeepStrictEqual(resolver ?? {}, RESOLVER)
  ) {
    return `${RESOLVER_FILE} is not the one the builder writes: it lists other token files or other modifiers`;
  }
  return undefined;
}

/** The design as the builder edits it, or why it cannot. */
export type ReadDocument =
  | { kind: "document"; document: DesignDocument }
  | { kind: "layout"; reason: string }
  | { kind: "problem"; problem: FileProblem };

function withoutBuilderFields(theme: DesignJsonObject): DesignJsonObject {
  return Object.fromEntries(
    Object.entries(theme).filter(
      ([key]) => !BUILDER_THEME_FIELDS.some((field) => field === key),
    ),
  );
}

/**
 * The project's design as a {@link DesignDocument}, read from its files. A
 * design in another layout gives the reason the builder cannot write it; a
 * file of the layout that is not a JSON object, or not one to read, gives its
 * problem.
 */
export function readDocument(files: DesignFiles): ReadDocument {
  if (files.refused !== undefined) {
    return { kind: "problem", problem: files.refused };
  }
  const theme = parseObject(files.texts, THEME_FILE);
  if (theme.kind === "problem") return theme;
  const themeJson = theme.kind === "object" ? theme.json : {};
  const resolver = parseObject(files.texts, RESOLVER_FILE);
  if (resolver.kind === "problem") return resolver;
  const reason = layoutProblem(
    themeJson,
    resolver.kind === "object" ? resolver.json : undefined,
  );
  if (reason !== undefined) return { kind: "layout", reason };
  const tokens: Record<DesignTokenFile, DesignJsonObject> = {
    base: {},
    light: {},
    dark: {},
  };
  if (themeJson.resolver !== undefined) {
    for (const file of TOKEN_FILES) {
      const parsed = parseObject(files.texts, tokenFilePath(file));
      if (parsed.kind === "problem") return parsed;
      if (parsed.kind === "object") tokens[file] = parsed.json;
    }
  }
  const document: DesignDocument = {
    theme: withoutBuilderFields(themeJson),
    tokens,
  };
  const vision = files.texts.get(VISION_FILE);
  if (themeJson.vision !== undefined && vision !== undefined) {
    document.vision = vision;
  }
  return { kind: "document", document };
}

function jsonText(value: DesignJsonObject): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function hasTokens(document: DesignDocument): boolean {
  return TOKEN_FILES.some(
    (file) => Object.keys(document.tokens[file]).length > 0,
  );
}

/**
 * The text of each file of the layout that `document` writes, by its path in
 * the design directory; `null` for a file it does not have. A design without
 * tokens has no resolver nor token files, and one without vision no
 * `vision.md`.
 */
export function documentTexts(
  document: DesignDocument,
): Map<string, string | null> {
  const withTokens = hasTokens(document);
  const theme: DesignJsonObject = { ...document.theme };
  if (document.vision !== undefined) theme.vision = VISION_FILE;
  if (withTokens) theme.resolver = RESOLVER_FILE;
  const texts = new Map<string, string | null>([
    [THEME_FILE, jsonText(theme)],
    [VISION_FILE, document.vision ?? null],
    [RESOLVER_FILE, withTokens ? jsonText(RESOLVER) : null],
  ]);
  for (const file of TOKEN_FILES) {
    texts.set(
      tokenFilePath(file),
      withTokens ? jsonText(document.tokens[file]) : null,
    );
  }
  return texts;
}
