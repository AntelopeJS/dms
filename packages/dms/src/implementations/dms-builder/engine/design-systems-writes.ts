import fs from "node:fs";
import path from "node:path";
import { THEME_FILE } from "@antelopejs/dms-design";
import type { FileChange, OpResult } from "@antelopejs/interface-dms-builder";
import { builderFiles } from "./design-system-files";
import { documentTexts } from "./design-layout";
import { resolveProjectPath } from "../../../config";
import {
  DEFAULT_DESIGN_SYSTEM,
  type DesignSystemName,
  designSystemDirectory,
  freeDesignSystemName,
  platformFilePath,
  stageDesignSystem,
} from "./design-systems";
import { FileBatch } from "./file-batch";

/**
 * Makes `name`, a system the project lists, the platform system, by writing
 * `design-systems/platform.json` whole in one atomic write.
 */
export function setPlatformDesignSystem(
  name: DesignSystemName,
  root: string = resolveProjectPath(),
): void {
  const batch = new FileBatch();
  batch.stageWrite(
    platformFilePath(root),
    `${JSON.stringify({ platform: name })}\n`,
  );
  batch.flush();
}

/** The theme file the builder writes into an empty folder: the one file a blank system holds, which compiles to the DMS default. */
function blankTheme(): Buffer {
  const text = documentTexts({
    theme: {},
    tokens: { base: {}, light: {}, dark: {} },
  }).get(THEME_FILE);
  return Buffer.from(text ?? "{}\n", "utf8");
}

/**
 * Creates a design system under `wanted`, or under the next free name
 * (`wanted-2`, `wanted-3`) when taken: a copy of the builder files of the
 * system `from`, or a blank one. It always holds a theme file, which keeps its
 * folder in git.
 */
export function createDesignSystem(
  wanted: DesignSystemName,
  from?: DesignSystemName,
): OpResult<{ name: DesignSystemName }> {
  const files =
    from === undefined
      ? new Map<string, Buffer>()
      : builderFiles(designSystemDirectory(from));
  if (!files.has(THEME_FILE)) files.set(THEME_FILE, blankTheme());
  const name = freeDesignSystemName(wanted);
  const batch = new FileBatch();
  stageDesignSystem(batch, name, files);
  return { ok: true, data: { name }, changes: batch.flush() };
}

/**
 * Removes the folder of the design system `name`, the files of its logos and
 * fonts included, and answers one change per file removed. `default` is
 * `design/`, which this never removes.
 */
export function deleteDesignSystem(
  name: DesignSystemName,
  root: string = resolveProjectPath(),
): FileChange[] {
  if (name === DEFAULT_DESIGN_SYSTEM) {
    throw new Error(
      `"${DEFAULT_DESIGN_SYSTEM}" is the design/ folder: a design system is never removed from there`,
    );
  }
  const directory = designSystemDirectory(name, root);
  const batch = new FileBatch();
  for (const entry of fs.readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isDirectory()) {
      batch.stageRemoval(path.join(entry.parentPath, entry.name));
    }
  }
  const changes = batch.flush();
  fs.rmSync(directory, { recursive: true, force: true });
  return changes;
}
