import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { DesignError, THEME_FILE } from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJson,
  DesignJsonObject,
  DesignTokenFile,
} from "@antelopejs/interface-dms-builder";
import { jsonObjectSchema } from "./design-update";
import { contentVersion } from "./page-structure";
import { DESIGN_DIRECTORY } from "./design-systems";
import { resolveProjectPath } from "./project";

export { DESIGN_DIRECTORY } from "./design-systems";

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

export function tokenFilePath(file: DesignTokenFile): string {
  return `${TOKEN_DIRECTORY}/${TOKEN_FILE_NAMES[file]}`;
}

export const BUILDER_THEME_FIELDS = ["vision", "resolver"] as const;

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

export const LAYOUT_FILES = [
  THEME_FILE,
  VISION_FILE,
  RESOLVER_FILE,
  ...TOKEN_FILES.map(tokenFilePath),
];

export interface FileProblem {
  file: string;
  message: string;
}

export interface DesignFiles {
  directory: string;
  texts: ReadonlyMap<string, string>;
  refused: FileProblem | undefined;
  version: string;
}

export function designDirectory(): string {
  return path.join(resolveProjectPath(), DESIGN_DIRECTORY);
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

export function designVersion(texts: ReadonlyMap<string, string>): string {
  return contentVersion(
    LAYOUT_FILES.map((file) => texts.get(file) ?? "").join("\0"),
  );
}

function realRoot(directory: string): string {
  return fs.existsSync(directory) ? fs.realpathSync(directory) : directory;
}

/** The text of `file`, a path inside `design/`, read as the layout's own files are: undefined when missing, a DesignError when it leads out of `design/` or is not a file. */
export function readDesignFile(
  files: DesignFiles,
  file: string,
): string | undefined {
  const known = files.texts.get(file);
  if (known !== undefined) return known;
  const read = readInside(realRoot(files.directory), file);
  if (read.kind === "refused") {
    throw new DesignError([{ file, message: read.message }]);
  }
  return read.kind === "text" ? read.text : undefined;
}

export function readDesignFiles(
  directory: string = designDirectory(),
): DesignFiles {
  const root = realRoot(directory);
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

function unnamedFiles(
  theme: DesignJsonObject,
  texts: ReadonlyMap<string, string>,
): string[] {
  const named = [
    ...(theme.vision === undefined ? [] : [VISION_FILE]),
    ...(theme.resolver === undefined
      ? []
      : [RESOLVER_FILE, ...TOKEN_FILES.map(tokenFilePath)]),
  ];
  return LAYOUT_FILES.filter(
    (file) => file !== THEME_FILE && texts.has(file) && !named.includes(file),
  );
}

function layoutProblem(
  theme: DesignJsonObject,
  resolver: DesignJsonObject | undefined,
  texts: ReadonlyMap<string, string>,
): string | undefined {
  const unnamed = unnamedFiles(theme, texts);
  if (unnamed.length > 0) {
    return `${THEME_FILE} does not name ${unnamed.join(", ")}, which an update would overwrite or delete: name each in ${THEME_FILE} or move it elsewhere`;
  }
  if (theme.vision !== undefined && theme.vision !== VISION_FILE) {
    return `${THEME_FILE} names ${JSON.stringify(theme.vision)} as its vision, where the builder writes ${VISION_FILE}`;
  }
  if (theme.resolver !== undefined && theme.resolver !== RESOLVER_FILE) {
    return `${THEME_FILE} names ${JSON.stringify(theme.resolver)} as its resolver, where the builder writes ${RESOLVER_FILE}`;
  }
  if (theme.resolver === undefined) return undefined;
  if (resolver === undefined) {
    return `${THEME_FILE} names ${RESOLVER_FILE} as its resolver, but ${RESOLVER_FILE} does not exist`;
  }
  if (!isDeepStrictEqual(resolver, RESOLVER)) {
    return `${RESOLVER_FILE} is not the one the builder writes: it lists other token files or other modifiers`;
  }
  return undefined;
}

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
    files.texts,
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
