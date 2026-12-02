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

/**
 * The project's design as its files hold it: undefined when it has none, or
 * when it does not parse, which the update then reports with its issues.
 */
function projectSource(files: DesignFiles): DesignSource | undefined {
  try {
    return parseDesign((file) => files.texts.get(file));
  } catch (error) {
    if (error instanceof DesignError) return undefined;
    throw error;
  }
}

/**
 * What the project's frontend layer still holds of its theme, for
 * `GetDesign`: undefined when the migration would move nothing.
 */
export async function pendingThemeLayer(
  directory: string,
  project: DesignSource | undefined,
): Promise<ThemeLayerMigration | undefined> {
  const plan = await planThemeMigration(directory, project);
  return plan !== undefined && plan.report.moved.length > 0
    ? plan.report
    : undefined;
}

/** The plan of the theme layer's move, when the update asks for it. */
export async function themeMigration(
  update: DesignUpdate,
  files: DesignFiles,
): Promise<ThemeMigrationPlan | undefined> {
  return update.migrateThemeLayer === true
    ? planThemeMigration(files.directory, projectSource(files))
    : undefined;
}

/** The font files the plan copies into the design, which no download needs to fetch. */
export function providedFonts(
  plan: ThemeMigrationPlan | undefined,
): ReadonlySet<string> {
  return new Set(plan?.copies.map((copy) => copy.to));
}

/**
 * A `stale` refusal naming the first file of the layer the plan rewrites
 * that changed since the plan read it: the write would drop that change.
 */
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

/** Stages what the plan writes outside the design's own files: the layer's edits, and the copied font and logo files. */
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
