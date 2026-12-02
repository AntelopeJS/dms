import fs from "node:fs";
import {
  DesignError,
  type DesignSource,
  parseDesign,
} from "@antelopejs/dms-design";
import type {
  DesignUpdate,
  OpResult,
  ThemeLayerMigration,
} from "@antelopejs/interface-dms-builder";
import type { DesignFiles } from "./design-layout";
import {
  planThemeMigration,
  type ThemeMigrationPlan,
} from "./design-migration";
import type { FileBatch } from "./file-batch";

function readText(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return undefined;
  }
}

function projectSource(files: DesignFiles): DesignSource | undefined {
  try {
    return parseDesign((file) => files.texts.get(file));
  } catch (error) {
    if (error instanceof DesignError) return undefined;
    throw error;
  }
}

export async function pendingThemeLayer(
  directory: string,
  project: DesignSource | undefined,
): Promise<ThemeLayerMigration | undefined> {
  const plan = await planThemeMigration(directory, project);
  return plan !== undefined && plan.report.moved.length > 0
    ? plan.report
    : undefined;
}

export async function themeMigration(
  update: DesignUpdate,
  files: DesignFiles,
): Promise<ThemeMigrationPlan | undefined> {
  return update.migrateThemeLayer === true
    ? planThemeMigration(files.directory, projectSource(files))
    : undefined;
}

export function providedFonts(
  plan: ThemeMigrationPlan | undefined,
): ReadonlySet<string> {
  return new Set(plan?.copies.map((copy) => copy.to));
}

export function layerStaleError(
  plan: ThemeMigrationPlan | undefined,
  currentVersion: string,
): OpResult<never> | undefined {
  const changed = plan?.edits.find(
    (edit) => readText(edit.filePath) !== edit.before,
  );
  return changed === undefined
    ? undefined
    : {
        ok: false,
        error: { code: "stale", ref: changed.filePath, currentVersion },
      };
}

export function stageThemeMigration(
  plan: ThemeMigrationPlan,
  batch: FileBatch,
): void {
  for (const edit of plan.edits) {
    if (edit.after === null) batch.stageRemoval(edit.filePath);
    else batch.stageWrite(edit.filePath, edit.after);
  }
  for (const copy of plan.copies) {
    batch.stageWrite(copy.to, fs.readFileSync(copy.from));
  }
  for (const write of plan.writes)
    batch.stageWrite(write.filePath, write.bytes);
  for (const removal of plan.removals) batch.stageRemoval(removal);
}
