import fs from "node:fs";
import path from "node:path";
import type { DesignJsonObject } from "@antelopejs/interface-dms-builder";
import {
  BRAND_DIRECTORY,
  builderFiles,
  FONT_DIRECTORY,
  LAYOUT_FILES,
} from "./design-system-files";
import { jsonObjectSchema } from "./design-update";
import {
  type DesignSystemName,
  designSystemNameSchema,
  freeDesignSystemName,
  hasMockup,
  MOCKUPS_DIRECTORY,
  stageDesignSystem,
} from "./design-systems";
import { FileBatch } from "./file-batch";
import { resolveProjectPath } from "./project";

const SPEC_FILE = "spec.json";
const SPEC_INDENT = 2;
const AFTER_KEYS = ["title", "version"];
const LEGACY_DRAFT_DIRECTORY = "design-draft";
const LEGACY_DRAFT_OWNED = [
  "",
  "base.json",
  "tokens",
  ...LAYOUT_FILES,
  BRAND_DIRECTORY,
  FONT_DIRECTORY,
];

/** A mockup whose draft became a design system, and the system's name. */
export interface MigratedDraft {
  mockup: string;
  system: DesignSystemName;
}

function mockupsDirectory(): string {
  return path.join(resolveProjectPath(), MOCKUPS_DIRECTORY);
}

/** The folder of the design draft 0.27 kept for `mockup`, `mockups/<name>/design-draft/`. */
function legacyDraftDirectory(mockup: string): string {
  return path.join(mockupsDirectory(), mockup, LEGACY_DRAFT_DIRECTORY);
}

/** The mockups that still hold a 0.27 design draft, by name. */
function mockupsWithLegacyDrafts(): string[] {
  const directory = mockupsDirectory();
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        fs.existsSync(path.join(directory, entry.name, LEGACY_DRAFT_DIRECTORY)),
    )
    .map((entry) => entry.name)
    .sort();
}

function isLink(filePath: string): boolean {
  try {
    return fs.lstatSync(filePath).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The entries of the draft's logo and font folders, links included, by relative path. */
function legacyAssetLinks(directory: string): string[] {
  return [BRAND_DIRECTORY, FONT_DIRECTORY].flatMap((folder) => {
    const assets = path.join(directory, folder);
    if (!fs.existsSync(assets) || isLink(assets)) return [];
    return fs.readdirSync(assets).map((name) => path.join(folder, name));
  });
}

/**
 * Whether the mockup's folder, its draft or a file the draft owns leads
 * elsewhere through a link, so reading or removing the draft would reach
 * outside it.
 */
function legacyDraftLeadsOut(mockup: string): boolean {
  const folder = path.join(mockupsDirectory(), mockup);
  if (
    fs.realpathSync(folder) !==
    path.join(fs.realpathSync(mockupsDirectory()), mockup)
  ) {
    return true;
  }
  const directory = legacyDraftDirectory(mockup);
  return [...LEGACY_DRAFT_OWNED, ...legacyAssetLinks(directory)].some((file) =>
    isLink(path.join(directory, file)),
  );
}

/** Every file under `directory`, by relative path. */
function legacyDraftFiles(directory: string): string[] {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(directory, path.join(entry.parentPath, entry.name)),
    );
}

function specPath(mockup: string): string {
  return path.join(mockupsDirectory(), mockup, SPEC_FILE);
}

function readSpecObject(mockup: string): DesignJsonObject | undefined {
  try {
    const parsed = jsonObjectSchema.safeParse(
      JSON.parse(fs.readFileSync(specPath(mockup), "utf8")),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** `spec` with `design` set to `system`: where it was, else after `title`, else after `version`, else first. Every other key keeps its place. */
function withDesign(spec: DesignJsonObject, system: DesignSystemName): string {
  const keys = Object.keys(spec);
  const without = keys.filter((key) => key !== "design");
  const existing = keys.indexOf("design");
  const anchor = AFTER_KEYS.map((key) => without.indexOf(key)).find(
    (index) => index >= 0,
  );
  const at = existing >= 0 ? existing : (anchor ?? -1) + 1;
  without.splice(at, 0, "design");
  const next = Object.fromEntries(
    without.map((key) => [key, key === "design" ? system : spec[key]]),
  );
  return `${JSON.stringify(next, null, SPEC_INDENT)}\n`;
}

function migrateDraft(mockup: string): DesignSystemName | undefined {
  const wanted = designSystemNameSchema.safeParse(mockup);
  if (!wanted.success || !hasMockup(mockup)) return undefined;
  if (legacyDraftLeadsOut(mockup)) return undefined;
  const spec = readSpecObject(mockup);
  if (spec === undefined) return undefined;
  const directory = legacyDraftDirectory(mockup);
  const files = builderFiles(directory);
  const batch = new FileBatch();
  let system: DesignSystemName | undefined;
  if (files.size > 0) {
    system = freeDesignSystemName(wanted.data);
    stageDesignSystem(batch, system, files);
    batch.stageWrite(specPath(mockup), withDesign(spec, system));
  }
  for (const file of legacyDraftFiles(directory)) {
    batch.stageRemoval(path.join(directory, file));
  }
  batch.flush();
  fs.rmSync(directory, { recursive: true, force: true });
  return system;
}

/**
 * Turns each mockup's design draft into a design system named after the
 * mockup, and points the mockup's spec at it with `design`. A name taken gets
 * the next free suffix. A draft with no design file only goes away. It reads
 * the draft's own files, so a draft that fell behind `design/` keeps its
 * values, and it never touches `design/`. A mockup whose spec or draft path
 * cannot be read or written safely is left as it is. Running it again finds
 * no draft and changes nothing.
 */
export function migrateDesignDrafts(): MigratedDraft[] {
  const migrated: MigratedDraft[] = [];
  for (const mockup of mockupsWithLegacyDrafts()) {
    const system = migrateDraft(mockup);
    if (system !== undefined) migrated.push({ mockup, system });
  }
  return migrated;
}
