import fs from "node:fs";
import path from "node:path";
import type {
  FrontendLayer,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { attachRollbackErrors, FileBatch } from "./file-batch";
import { posixRelative } from "./file-paths";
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
import { dmsPackage } from "./project-scaffold";
import {
  openWritableProject,
  resolveRootBarrel,
  Transaction,
} from "./writable";

const FALLBACK_PROJECT_NAME = "project";
const LAYER_NAME_SUFFIX = "-frontend";
const INVALID_PACKAGE_NAME_CHARACTERS = /[^a-z0-9-]+/g;
const LOADER_PACKAGE = "@antelopejs/dms-frontend";
/** The manifest of the DMS's own layer, in the DMS package. */
const DMS_LAYER_MANIFEST = "frontend-vue/package.json";
const DmsLayerSchema = z.object({
  engines: z.object({ [LOADER_PACKAGE]: z.string() }),
});

/** The `@antelopejs/dms-frontend` range the DMS's own layer supports: a project's layer is drawn by the same release. */
function loaderRange(): string {
  const file = path.join(dmsPackage().folder, DMS_LAYER_MANIFEST);
  return DmsLayerSchema.parse(JSON.parse(fs.readFileSync(file, "utf8")))
    .engines[LOADER_PACKAGE];
}

function deriveLayerName(root: string): string {
  const projectName = (readManifest(root)?.name ?? FALLBACK_PROJECT_NAME)
    .split("/")
    .pop()
    ?.toLowerCase()
    .replace(INVALID_PACKAGE_NAME_CHARACTERS, "-");
  return `${projectName || FALLBACK_PROJECT_NAME}${LAYER_NAME_SUFFIX}`;
}

function layerManifest(layerName: string): string {
  const manifest = {
    name: layerName,
    version: "0.0.0",
    private: true,
    type: "module",
    main: `./${ENTRY_FILE}`,
    engines: { [LOADER_PACKAGE]: loaderRange() },
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function starterFiles(layerName: string): ReadonlyMap<string, string> {
  return new Map([
    ["package.json", layerManifest(layerName)],
    [ENTRY_FILE, SCAFFOLD_ENTRY_SOURCE],
  ]);
}

function runtimeDirectory(root: string, barrelPath: string): string {
  const main = readManifest(root)?.main;
  return main
    ? path.dirname(path.resolve(root, main))
    : path.dirname(barrelPath);
}

function stageMissingLayerFiles(
  layerDirectory: string,
  layerName: string,
): FileBatch {
  const batch = new FileBatch();
  for (const [relativePath, content] of starterFiles(layerName)) {
    const filePath = path.join(layerDirectory, relativePath);
    if (!fs.existsSync(filePath)) {
      batch.stageWrite(filePath, content);
    }
  }
  return batch;
}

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
    runtimeRelativePath: posixRelative(
      runtimeDirectory(root, barrel.getFilePath()),
      layer.sourcePath,
    ),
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

function scaffoldLayer(): OpResult<FrontendLayer> {
  const layerDirectory = proposedLayerPath();
  const layer = {
    name: deriveLayerName(resolveProjectRoot()),
    sourcePath: layerDirectory,
  };
  return declareAndWrite(
    layer,
    stageMissingLayerFiles(layerDirectory, layer.name),
  );
}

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
