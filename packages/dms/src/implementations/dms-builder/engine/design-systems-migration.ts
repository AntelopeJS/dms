import fs from "node:fs";
import path from "node:path";
import type { DesignJsonObject } from "@antelopejs/interface-dms-builder";
import {
  draftDirectory,
  draftPathProblem,
  hasMockup,
  MOCKUPS_DIRECTORY,
  mockupsWithDrafts,
  savedFiles,
} from "./design-draft-files";
import { builderFiles } from "./design-system-files";
import { jsonObjectSchema } from "./design-update";
import {
  type DesignSystemName,
  designSystemNameSchema,
  freeDesignSystemName,
  stageDesignSystem,
} from "./design-systems";
import { FileBatch } from "./file-batch";
import { resolveProjectPath } from "./project";

const SPEC_FILE = "spec.json";
const SPEC_INDENT = 2;
const AFTER_KEYS = ["title", "version"];

/** A mockup whose draft became a design system, and the system's name. */
export interface MigratedDraft {
  mockup: string;
  system: DesignSystemName;
}

function specPath(mockup: string): string {
  return path.join(resolveProjectPath(), MOCKUPS_DIRECTORY, mockup, SPEC_FILE);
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
  if (draftPathProblem(mockup) !== undefined) return undefined;
  const spec = readSpecObject(mockup);
  if (spec === undefined) return undefined;
  const directory = draftDirectory(mockup);
  const files = builderFiles(directory);
  const batch = new FileBatch();
  let system: DesignSystemName | undefined;
  if (files.size > 0) {
    system = freeDesignSystemName(wanted.data);
    stageDesignSystem(batch, system, files);
    batch.stageWrite(specPath(mockup), withDesign(spec, system));
  }
  for (const file of savedFiles(directory).keys()) {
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
  for (const mockup of mockupsWithDrafts()) {
    const system = migrateDraft(mockup);
    if (system !== undefined) migrated.push({ mockup, system });
  }
  return migrated;
}
