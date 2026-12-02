import fs from "node:fs";
import path from "node:path";
import type {
  FrontendLayer,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { attachRollbackErrors, FileBatch } from "./file-batch";
import { isLayerDeclared, readManifest } from "./layer-declaration";
import { ENTRY_FILE, SCAFFOLD_ENTRY_SOURCE } from "./layer-entry";
import { declareLayer } from "./layer-registration";
import { commit, unsupported } from "./ops";
import { resolveProjectRoot } from "./project";
import {
  proposedLayerPath,
  resolveProjectLayer,
  SCAFFOLD_LAYER_DIRECTORY,
} from "./project-layer";
import {
  openWritableProject,
  resolveRootBarrel,
  Transaction,
} from "./writable";

/**
 * The `@antelopejs/dms-frontend` releases the frontend modules of a layer the builder creates run
 * on, written into its `package.json`.
 */
const FRONTEND_LOADER_RANGE = ">=0.11.4 <0.12.0";

const FALLBACK_PROJECT_NAME = "project";
const LAYER_NAME_SUFFIX = "-frontend";
const INVALID_PACKAGE_NAME_CHARACTERS = /[^a-z0-9-]+/g;
const LOADER_PACKAGE = "@antelopejs/dms-frontend";

/** The project's package name with a suffix: `shop` gives `shop-frontend`. */
function deriveLayerName(root: string): string {
  const projectName = (readManifest(root)?.name ?? FALLBACK_PROJECT_NAME)
    .split("/")
    .pop()
    ?.toLowerCase()
    .replace(INVALID_PACKAGE_NAME_CHARACTERS, "-");
  return `${projectName || FALLBACK_PROJECT_NAME}${LAYER_NAME_SUFFIX}`;
}

/**
 * The layer's `package.json` text. Its `engines` entry names the loader
 * releases it runs on, as the loader asks of every module.
 */
function layerManifest(layerName: string): string {
  const manifest = {
    name: layerName,
    version: "0.0.0",
    private: true,
    type: "module",
    main: `./${ENTRY_FILE}`,
    engines: { [LOADER_PACKAGE]: FRONTEND_LOADER_RANGE },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** The files a layer the builder creates starts with, by their path in the layer. */
function starterFiles(layerName: string): ReadonlyMap<string, string> {
  return new Map([
    ["package.json", layerManifest(layerName)],
    [ENTRY_FILE, SCAFFOLD_ENTRY_SOURCE],
  ]);
}

/**
 * Where the project's entry runs from once built: the directory of its
 * package's `main`, which `__dirname` names at run time. A project without
 * one runs its sources in place.
 */
function runtimeDirectory(root: string, barrelPath: string): string {
  const main = readManifest(root)?.main;
  return main
    ? path.dirname(path.resolve(root, main))
    : path.dirname(barrelPath);
}

/** Skips any file that already exists. */
function stageLayerFiles(layerDirectory: string, layerName: string): FileBatch {
  const batch = new FileBatch();
  for (const [relativePath, content] of starterFiles(layerName)) {
    const filePath = path.join(layerDirectory, relativePath);
    if (!fs.existsSync(filePath)) {
      batch.stageWrite(filePath, content);
    }
  }
  return batch;
}

/**
 * Writes the layer's files and the project's `package.json`, then commits the
 * registration staged in `transaction`. If the registration fails, the files
 * are rolled back, so the project is never left with a layer directory
 * nothing declares.
 */
function writeLayer(
  transaction: Transaction,
  layer: FrontendLayer,
  batch: FileBatch,
): OpResult<FrontendLayer> {
  const fileChanges = batch.flush();
  let registration: OpResult<FrontendLayer>;
  try {
    registration = commit(transaction, layer);
  } catch (error) {
    const rollbackErrors = batch.rollback();
    if (error instanceof Error) {
      attachRollbackErrors(error, rollbackErrors);
    }
    throw error;
  }
  if (!registration.ok) {
    batch.rollback();
    return registration;
  }
  return {
    ...registration,
    changes: [...fileChanges, ...registration.changes],
  };
}

/**
 * Declares `layer` as the project's frontend module (see {@link declareLayer})
 * and writes it with the files staged in `batch`, all or none.
 */
function declareAndWrite(
  layer: FrontendLayer,
  batch: FileBatch,
): OpResult<FrontendLayer> {
  const root = resolveProjectRoot();
  const project = openWritableProject();
  const barrel = resolveRootBarrel(project);
  if (!barrel) {
    return unsupported(
      "the project has no src/index.ts to register a frontend layer from",
    );
  }
  const transaction = new Transaction(project);
  const declaration = declareLayer(project, transaction, barrel, root, {
    name: layer.name,
    runtimeRelativePath: path
      .relative(runtimeDirectory(root, barrel.getFilePath()), layer.sourcePath)
      .split(path.sep)
      .join("/"),
  });
  if (!declaration.ok) {
    transaction.rollback();
    return unsupported(declaration.detail);
  }
  const errors = transaction.typecheckErrors();
  if (errors.length > 0) {
    transaction.rollback();
    return {
      ok: false,
      error: { code: "typecheck_failed", diagnostics: errors },
    };
  }
  batch.stageWrite(declaration.manifest.path, declaration.manifest.text);
  return writeLayer(transaction, layer, batch);
}

/**
 * Creates the project's frontend layer (`frontend-vue/` at the project root,
 * with a `package.json` and an entry) and declares it as the project's
 * frontend module, registered from `start()`, above the DMS. Files already in
 * the directory are kept.
 */
function scaffoldLayer(): OpResult<FrontendLayer> {
  const layerDirectory = proposedLayerPath();
  const layer = {
    name: deriveLayerName(resolveProjectRoot()),
    sourcePath: layerDirectory,
  };
  return declareAndWrite(layer, stageLayerFiles(layerDirectory, layer.name));
}

/**
 * A project that has no layer gets one. A layer the project registers without
 * declaring it, which no frontend loads, is declared. A layer that is
 * declared is returned, and nothing is written.
 */
export async function createFrontendLayer(): Promise<OpResult<FrontendLayer>> {
  const existing = await resolveProjectLayer();
  if (!existing) {
    return scaffoldLayer();
  }
  const entry = path.join(existing.sourcePath, ENTRY_FILE);
  if (!fs.statSync(entry, { throwIfNoEntry: false })?.isFile()) {
    return unsupported(
      `the layer at ${existing.sourcePath} has no ${ENTRY_FILE}: add it there, or stop registering that directory for the builder to create ${SCAFFOLD_LAYER_DIRECTORY}/`,
    );
  }
  if (isLayerDeclared(existing)) {
    return { ok: true, data: existing, changes: [] };
  }
  return declareAndWrite(existing, new FileBatch());
}
