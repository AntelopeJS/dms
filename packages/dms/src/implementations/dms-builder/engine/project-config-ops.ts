import fs from "node:fs";
import path from "node:path";
import type {
  FileChange,
  OpResult,
  ProjectConfigOpts,
  ProjectConfigResult,
  ProjectConfigStep,
} from "@antelopejs/interface-dms-builder";
import { assignsVariable } from "./env-lines";
import { replaceFile } from "./atomic-write";
import { isInsideFolder } from "./file-paths";
import { findConfigFile } from "./modules";
import { invalidConfig, stale, unsupported } from "./ops";
import { contentVersion } from "./page-structure";
import { type ConfigDraft, openDraft, StepRefusal } from "./project-config";
import { applyStep } from "./project-config-steps";
import { withLineEndsOf } from "./project-config-text";
import { ensureEnvFileLoaded } from "./project-env-loading";
import { isScaffoldRefusal } from "./project-scaffold";
import { invalidateResourceIndex } from "./resource-index";
import { invalidateSourceIndex } from "./source-index";
import {
  diffText,
  openWritableProject,
  resetWritableProject,
  Transaction,
} from "./writable";

const ENV_EXAMPLE = ".env.example";

interface PlannedWrite {
  change: FileChange;
  /** What the file held when the step read it; undefined for a file it creates. */
  before: string | undefined;
  content: string;
}

function plannedWrites(draft: ConfigDraft): PlannedWrite[] {
  const after = withLineEndsOf(draft.before, draft.file.getFullText());
  const writes: PlannedWrite[] = [
    {
      change: {
        path: draft.path,
        kind: "modify",
        diff: diffText(draft.before, after),
      },
      before: draft.before,
      content: after,
    },
  ];
  for (const edit of draft.edits) {
    writes.push({
      change: {
        path: edit.path,
        kind: "modify",
        diff: diffText(edit.before, edit.content),
      },
      before: edit.before,
      content: edit.content,
    });
  }
  for (const scaffold of draft.scaffolds) {
    for (const [file, content] of scaffold.files) {
      writes.push({
        change: { path: file, kind: "create", diff: diffText("", content) },
        before: undefined,
        content,
      });
    }
  }
  return writes;
}

/** `.env.example` with a line for each variable it does not mention yet, when the project has one. */
function envExampleWrite(draft: ConfigDraft): PlannedWrite | undefined {
  const file = path.join(path.dirname(draft.path), ENV_EXAMPLE);
  if (!fs.existsSync(file) || draft.variables.length === 0) {
    return undefined;
  }
  const before = fs.readFileSync(file, "utf8");
  const missing = draft.variables.filter(
    (variable) => !assignsVariable(before, variable),
  );
  if (missing.length === 0) {
    return undefined;
  }
  const separator = before.endsWith("\n") || before === "" ? "" : "\n";
  const lines = missing.map((variable) => `${variable}=`).join("\n");
  const content = withLineEndsOf(before, `${before}${separator}${lines}\n`);
  return {
    change: { path: file, kind: "modify", diff: diffText(before, content) },
    before,
    content,
  };
}

type ScaffoldCheck =
  | { ok: true; transaction?: Transaction }
  | { ok: false; result: OpResult<ProjectConfigResult> };

function insideScaffold(draft: ConfigDraft, file: string): boolean {
  return draft.scaffolds.some((scaffold) =>
    isInsideFolder(scaffold.root, file),
  );
}

/**
 * Stages the scaffolds' sources and typechecks them; none, when there are none. Only the new
 * modules' own files are checked: an error elsewhere in the project is not this batch's to refuse.
 * The new modules lie outside the project's `rootDir`, so the check sets none, as
 * `createModulesProject` does once they are configured; a refused check drops that project.
 */
function checkScaffolds(draft: ConfigDraft): ScaffoldCheck {
  if (draft.scaffolds.length === 0) {
    return { ok: true };
  }
  const project = openWritableProject();
  project.compilerOptions.set({ rootDir: undefined });
  const transaction = new Transaction(project);
  for (const scaffold of draft.scaffolds) {
    for (const [file, text] of scaffold.sources) {
      transaction.track(project.createSourceFile(file, text), true);
    }
  }
  const errors = transaction
    .typecheckErrors()
    .filter((error) => insideScaffold(draft, error.file));
  if (errors.length > 0) {
    transaction.rollback();
    resetWritableProject();
    return {
      ok: false,
      result: {
        ok: false,
        error: { code: "typecheck_failed", diagnostics: errors },
      },
    };
  }
  return { ok: true, transaction };
}

/** The refusal when a file the steps read was saved from outside since, which a write would overwrite. */
function changedOutside(writes: PlannedWrite[]): OpResult<never> | undefined {
  for (const { change, before } of writes) {
    if (before === undefined) {
      continue;
    }
    const text = fs.existsSync(change.path)
      ? fs.readFileSync(change.path, "utf8")
      : "";
    if (text !== before) {
      return stale(change.path, contentVersion(text));
    }
  }
  return undefined;
}

/**
 * Writes each file, then the scaffolds' sources; when any of it fails, puts back the files
 * written before and removes the scaffolded folders, so a retry finds the project as it was.
 */
function writeAllOrNone(
  draft: ConfigDraft,
  writes: PlannedWrite[],
  transaction: Transaction | undefined,
): FileChange[] {
  const written: { path: string; before: string | undefined }[] = [];
  try {
    for (const write of writes) {
      const file = write.change.path;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      replaceFile(file, write.content);
      written.push({ path: file, before: write.before });
    }
    return transaction?.flush() ?? [];
  } catch (error) {
    for (const { path: file, before } of written.reverse()) {
      if (before === undefined) {
        fs.rmSync(file, { force: true });
      } else {
        replaceFile(file, before);
      }
    }
    for (const scaffold of draft.scaffolds) {
      fs.rmSync(scaffold.root, { recursive: true, force: true });
    }
    resetWritableProject();
    throw error;
  }
}

/** Writes the configuration and the other files, then the scaffolds' sources once they typecheck; nothing when one was saved from outside meanwhile. */
function commitDraft(
  draft: ConfigDraft,
  writes: PlannedWrite[],
): OpResult<ProjectConfigResult> {
  const checked = checkScaffolds(draft);
  if (!checked.ok) {
    return checked.result;
  }
  const changed = changedOutside(writes);
  if (changed) {
    resetWritableProject();
    return changed;
  }
  const entries = writeAllOrNone(draft, writes, checked.transaction);
  resetWritableProject();
  invalidateSourceIndex();
  invalidateResourceIndex();
  const changes = [...writes.map((write) => write.change), ...entries];
  return {
    ok: true,
    data: { files: changes.map((change) => change.path) },
    changes,
  };
}

function scaffoldSourceChanges(draft: ConfigDraft): FileChange[] {
  return draft.scaffolds.flatMap((scaffold) =>
    [...scaffold.sources].map(([file, text]) => ({
      path: file,
      kind: "create" as const,
      diff: diffText("", text),
    })),
  );
}

function steppedDraft(
  configPath: string,
  steps: ProjectConfigStep[],
  prepare: ((draft: ConfigDraft) => void) | undefined,
): ConfigDraft {
  const draft = openDraft(configPath);
  prepare?.(draft);
  for (const step of steps) {
    applyStep(draft, step);
  }
  ensureEnvFileLoaded(draft);
  return draft;
}

/** The text of the configuration once steps a dry run accepted are applied. */
export function configurationAfter(
  steps: ProjectConfigStep[],
  prepare?: (draft: ConfigDraft) => void,
): string {
  const configPath = findConfigFile();
  return configPath
    ? steppedDraft(configPath, steps, prepare).file.getFullText()
    : "";
}

/**
 * Applies project-config steps as one edit of `antelope.config.ts`: every step is validated on a
 * draft first, and nothing is written when one is refused. A dry run answers the changes only.
 * `prepare` edits the draft before the steps, for a change no step names.
 */
export function configureProject(
  steps: ProjectConfigStep[],
  opts: ProjectConfigOpts = {},
  prepare?: (draft: ConfigDraft) => void,
): OpResult<ProjectConfigResult> {
  const configPath = findConfigFile();
  if (!configPath) {
    return unsupported<ProjectConfigResult>(
      "the project has no antelope.config.ts",
    );
  }
  let draft: ConfigDraft;
  try {
    draft = steppedDraft(configPath, steps, prepare);
  } catch (error) {
    if (error instanceof StepRefusal || isScaffoldRefusal(error)) {
      return invalidConfig<ProjectConfigResult>(error.message);
    }
    throw error;
  }
  const example = envExampleWrite(draft);
  const writes = [...plannedWrites(draft), ...(example ? [example] : [])];
  if (opts.dryRun) {
    const changes = [
      ...writes.map((write) => write.change),
      ...scaffoldSourceChanges(draft),
    ];
    return {
      ok: true,
      data: { files: changes.map((change) => change.path) },
      changes,
    };
  }
  return commitDraft(draft, writes);
}
