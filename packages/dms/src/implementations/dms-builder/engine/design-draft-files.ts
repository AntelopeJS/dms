import fs from "node:fs";
import path from "node:path";
import type { DesignEdits, OpResult } from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { FONT_DIRECTORY } from "./design-fonts";
import { LAYOUT_FILES } from "./design-layout";
import { BRAND_DIRECTORY } from "./design-logos";
import { jsonObjectSchema, jsonValue } from "./design-update";
import { FileBatch, removeIfEmpty } from "./file-batch";
import { resolveProjectPath } from "./project";

export const MOCKUPS_DIRECTORY = "mockups";
const SPEC_FILE = "spec.json";
const SETTINGS_FILE = "settings.json";
export const DRAFT_DIRECTORY = "design-draft";
export const BASE_FILE = "base.json";
export const UNDO_DIRECTORY = path.join(".antelope", "design-drafts");
export const UNDO_FILE = "undo.json";
const ASSET_DIRECTORIES = [BRAND_DIRECTORY, FONT_DIRECTORY];
const MOCKUP_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/u;

const documentSchema = z.object({
  theme: jsonObjectSchema,
  vision: z.string().optional(),
  tokens: z.object({
    base: jsonObjectSchema,
    light: jsonObjectSchema,
    dark: jsonObjectSchema,
  }),
});

export const baseSchema = z.object({
  version: z.string(),
  document: documentSchema,
  assets: z.array(z.string()),
  overlaps: z.array(z.object({ pointer: z.string(), base: jsonValue })),
});

/**
 * `design/` as the draft last followed it: its version, values and asset
 * files, and the overlaps found when it moved, with their value before.
 */
export type DraftBase = z.infer<typeof baseSchema>;

const settingsSchema = z.looseObject({
  designEdits: z.enum(["draft", "direct"]).optional(),
});

export const undoSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("applied"), designVersion: z.string() }),
  z.object({ kind: z.literal("discarded") }),
]);

function mockupsDirectory(): string {
  return path.join(resolveProjectPath(), MOCKUPS_DIRECTORY);
}

export function draftDirectory(mockup: string): string {
  return path.join(mockupsDirectory(), mockup, DRAFT_DIRECTORY);
}

export function undoDirectory(mockup: string): string {
  return path.join(resolveProjectPath(), UNDO_DIRECTORY, mockup);
}

export function hasMockup(mockup: string): boolean {
  return (
    MOCKUP_NAME.test(mockup) &&
    fs.existsSync(path.join(mockupsDirectory(), mockup, SPEC_FILE))
  );
}

export function staleError(
  ref: string,
  currentVersion: string,
): OpResult<never> {
  return { ok: false, error: { code: "stale", ref, currentVersion } };
}

export function readJson<T>(
  filePath: string,
  schema: z.ZodType<T>,
): T | undefined {
  try {
    const parsed = schema.safeParse(
      JSON.parse(fs.readFileSync(filePath, "utf8")),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** What the draft engine keeps in a JSON file of its own. */
type DraftJson =
  | DraftBase
  | z.infer<typeof settingsSchema>
  | z.infer<typeof undoSchema>;

export function jsonText(value: DraftJson): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Where the mockup editor writes the design system: `mockups/settings.json`'s `designEdits`, `draft` without one. */
export function designEdits(): DesignEdits {
  return (
    readJson(path.join(mockupsDirectory(), SETTINGS_FILE), settingsSchema)
      ?.designEdits ?? "draft"
  );
}

/** The mockups that hold a draft, by name. */
export function mockupsWithDrafts(): string[] {
  const directory = mockupsDirectory();
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        fs.existsSync(path.join(directory, entry.name, DRAFT_DIRECTORY)),
    )
    .map((entry) => entry.name)
    .sort();
}

/** Writes where the mockup editor writes the design system into `mockups/settings.json`, keeping its other settings. */
export function writeDesignEdits(edits: DesignEdits): OpResult<DesignEdits> {
  const filePath = path.join(mockupsDirectory(), SETTINGS_FILE);
  const settings = readJson(filePath, settingsSchema) ?? {};
  settings.designEdits = edits;
  const batch = new FileBatch();
  batch.stageWrite(filePath, jsonText(settings));
  return { ok: true, data: edits, changes: batch.flush() };
}

/** The relative paths of the logo and font files of a design directory. */
export function assetFiles(directory: string): string[] {
  return ASSET_DIRECTORIES.flatMap((folder) => {
    const assets = path.join(directory, folder);
    if (!fs.existsSync(assets)) return [];
    return fs
      .readdirSync(assets, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(folder, entry.name));
  }).sort();
}

/** Every file the builder owns in a design directory, by relative path. */
export function builderFiles(directory: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const file of [...LAYOUT_FILES, ...assetFiles(directory)]) {
    const filePath = path.join(directory, file);
    if (fs.existsSync(filePath) && fs.lstatSync(filePath).isFile()) {
      files.set(file, fs.readFileSync(filePath));
    }
  }
  return files;
}

/** Stages `directory` to hold exactly `files` among the files the builder owns. */
export function stageMirror(
  batch: FileBatch,
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): void {
  for (const file of builderFiles(directory).keys()) {
    if (!files.has(file)) batch.stageRemoval(path.join(directory, file));
  }
  for (const [file, bytes] of files) {
    batch.stageWrite(path.join(directory, file), bytes);
  }
}

export function removeEmptyFolders(directory: string): void {
  for (const folder of ["tokens", ...ASSET_DIRECTORIES]) {
    removeIfEmpty(path.join(directory, folder));
  }
  removeIfEmpty(directory);
}

function isLink(filePath: string): boolean {
  try {
    return fs.lstatSync(filePath).isSymbolicLink();
  } catch {
    return false;
  }
}

/**
 * Why the mockup's draft cannot be read or written where it is: the
 * mockup's folder, the draft or a file the builder owns in it leads
 * elsewhere through a link, so a write would land outside the draft.
 */
export function draftPathProblem(mockup: string): string | undefined {
  const folder = path.join(mockupsDirectory(), mockup);
  if (
    fs.realpathSync(folder) !==
    path.join(fs.realpathSync(mockupsDirectory()), mockup)
  ) {
    return `${MOCKUPS_DIRECTORY}/${mockup} leads out of ${MOCKUPS_DIRECTORY}/ through a link`;
  }
  const directory = draftDirectory(mockup);
  const owned = [
    "",
    BASE_FILE,
    "tokens",
    ...LAYOUT_FILES,
    ...ASSET_DIRECTORIES,
    ...assetLinks(directory),
  ];
  const linked = owned.find((file) => isLink(path.join(directory, file)));
  return linked === undefined
    ? undefined
    : `${MOCKUPS_DIRECTORY}/${mockup}/${path.join(DRAFT_DIRECTORY, linked)} is a link: a draft holds its own files`;
}

/** The entries of the draft's logo and font folders, links included, by relative path. */
function assetLinks(directory: string): string[] {
  return ASSET_DIRECTORIES.flatMap((folder) => {
    const assets = path.join(directory, folder);
    if (!fs.existsSync(assets) || isLink(assets)) return [];
    return fs.readdirSync(assets).map((name) => path.join(folder, name));
  });
}

/** Why the undo of a mockup's apply or discard cannot be kept where it goes: a folder on its way is a link. */
export function undoPathProblem(mockup: string): string | undefined {
  const root = resolveProjectPath();
  const linked = [
    ".antelope",
    UNDO_DIRECTORY,
    path.join(UNDO_DIRECTORY, mockup),
  ].find((folder) => isLink(path.join(root, folder)));
  return linked === undefined
    ? undefined
    : `${linked} is a link: the undo of a draft stays in the project`;
}

export function writeUndo(
  mockup: string,
  record: z.infer<typeof undoSchema>,
  saved: Record<string, ReadonlyMap<string, Buffer>>,
): void {
  const directory = undoDirectory(mockup);
  fs.rmSync(directory, { recursive: true, force: true });
  for (const [folder, files] of Object.entries(saved)) {
    for (const [file, bytes] of files) {
      const filePath = path.join(directory, folder, file);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, bytes);
    }
  }
  fs.writeFileSync(path.join(directory, UNDO_FILE), jsonText(record));
}

export function savedFiles(directory: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const filePath = path.join(entry.parentPath, entry.name);
    files.set(path.relative(directory, filePath), fs.readFileSync(filePath));
  }
  return files;
}
