import fs from "node:fs";
import {
  DesignError,
  type DesignIssue,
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

export async function pendingThemeLayer(
  directory: string,
  project: DesignSource | undefined,
): Promise<ThemeLayerMigration | undefined> {
  const plan = await planThemeMigration(directory, project);
  return plan !== undefined && plan.report.moved.length > 0
    ? plan.report
    : undefined;
}

export type RequestedMigration =
  | { readonly plan: ThemeMigrationPlan | undefined }
  | { readonly designIssues: readonly DesignIssue[] };

export async function themeMigration(
  update: DesignUpdate,
  files: DesignFiles,
): Promise<RequestedMigration> {
  if (update.migrateThemeLayer !== true) return { plan: undefined };
  let project: DesignSource | undefined;
  try {
    project = parseDesign((file) => files.texts.get(file));
  } catch (error) {
    if (error instanceof DesignError) return { designIssues: error.issues };
    throw error;
  }
  return { plan: await planThemeMigration(files.directory, project) };
}

export function providedFonts(
  plan: ThemeMigrationPlan | undefined,
): ReadonlySet<string> {
  return new Set(plan?.copies.map((copy) => copy.to));
}

export function migratedLogoFiles(
  plan: ThemeMigrationPlan | undefined,
): ReadonlySet<string> {
  return new Set(plan?.writes.map((write) => write.filePath));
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

/** Stages what the migration writes and deletes in the design, but no deletion of a file of `kept`, which the update names again. */
export function stageMigratedDesign(
  plan: ThemeMigrationPlan,
  kept: ReadonlySet<string>,
  batch: FileBatch,
): void {
  for (const copy of plan.copies) batch.stageWrite(copy.to, copy.bytes);
  for (const write of plan.writes)
    batch.stageWrite(write.filePath, write.bytes);
  for (const removal of plan.removals)
    if (!kept.has(removal)) batch.stageRemoval(removal);
}

export function stageLayerEdits(
  plan: ThemeMigrationPlan,
  batch: FileBatch,
): void {
  for (const edit of plan.edits) {
    if (edit.after === null) batch.stageRemoval(edit.filePath);
    else batch.stageWrite(edit.filePath, edit.after);
  }
}
