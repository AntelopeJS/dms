import fs from "node:fs";
import path from "node:path";
import type { FrontendLayer } from "@antelopejs/interface-dms-builder";
import { isString } from "./scalar-guards";
import { isPlainObject } from "./plain-object";
import { withLineEndsOf } from "./project-config-text";

/** The `package.json` field `@antelopejs/dms-frontend` reads a module's frontend registration from. */
const DECLARATION_FIELD = "dmsFrontend";
const MANIFEST_FILE = "package.json";
const DEFAULT_INDENTATION = "  ";
const INDENTED_KEY = /^([ \t]+)"/m;
const TYPESCRIPT_EXTENSION = /\.ts$/;
const BYTE_ORDER_MARK = /^\uFEFF/;

export interface PackageManifest {
  name?: string;
  main?: string;
  [DECLARATION_FIELD]?: string;
}

function isPackageManifest(value: unknown): value is PackageManifest {
  return (
    isPlainObject(value) &&
    (value.name === undefined || isString(value.name)) &&
    (value.main === undefined || isString(value.main)) &&
    (value[DECLARATION_FIELD] === undefined ||
      isString(value[DECLARATION_FIELD]))
  );
}

export function manifestPath(directory: string): string {
  return path.join(directory, MANIFEST_FILE);
}

export function readManifest(directory: string): PackageManifest | undefined {
  let parsed: unknown;
  try {
    const text = fs.readFileSync(manifestPath(directory), "utf8");
    parsed = JSON.parse(text.replace(BYTE_ORDER_MARK, ""));
  } catch {
    return undefined;
  }
  return isPackageManifest(parsed) ? parsed : undefined;
}

/**
 * Whether the package that ships the layer, the one above its source
 * directory as the frontend loader reads it, names a frontend module.
 * `ajs dms dev`, `build` and `start` read a project's frontend modules from
 * that field, not from what the backend registers at run time.
 */
export function isLayerDeclared(layer: FrontendLayer): boolean {
  const declared = readManifest(path.dirname(layer.sourcePath))?.[
    DECLARATION_FIELD
  ];
  return isString(declared) && declared !== "";
}

export function compiledModulePath(
  main: string,
  sourceFromEntry: string,
): string {
  const compiledDirectory = path.posix.dirname(main.split(path.sep).join("/"));
  const compiled = sourceFromEntry
    .split(path.sep)
    .join("/")
    .replace(TYPESCRIPT_EXTENSION, ".js");
  return path.posix.join(compiledDirectory, compiled);
}

export function manifestWithDeclaration(
  directory: string,
  compiledPath: string,
): string | undefined {
  let text: string;
  let parsed: unknown;
  try {
    text = fs.readFileSync(manifestPath(directory), "utf8");
    parsed = JSON.parse(text.replace(BYTE_ORDER_MARK, ""));
  } catch {
    return undefined;
  }
  if (!isPackageManifest(parsed)) {
    return undefined;
  }
  const indentation = INDENTED_KEY.exec(text)?.[1] ?? DEFAULT_INDENTATION;
  const manifest = { ...parsed, [DECLARATION_FIELD]: compiledPath };
  const mark = BYTE_ORDER_MARK.exec(text)?.[0] ?? "";
  return withLineEndsOf(
    text,
    `${mark}${JSON.stringify(manifest, null, indentation)}\n`,
  );
}
