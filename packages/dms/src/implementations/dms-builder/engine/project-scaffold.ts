import fs from "node:fs";
import path from "node:path";
import { ts } from "ts-morph";
import { z } from "zod";
import { landsInFolder, posixRelative } from "./file-paths";
import { isString } from "./scalar-guards";
import type { LocalModuleRoot } from "@antelopejs/interface-dms-builder";
import { slugIssue } from "./ops-blocks";
import {
  DEFAULT_COMPILER_OPTIONS,
  indentationText,
  resolveProjectRoot,
} from "./project";
import { DMS_PAGE_MODULE, isModuleRoot } from "./scan";
import { listCategoryRecords } from "./source-index";
import { isPlainObject } from "./plain-object";

const INTERFACE_PACKAGE = /^@antelopejs\/interface-/;
/** The interface packages the code the builder writes imports. */
const BUILDER_CODE_INTERFACE_NAMES = [
  "@antelopejs/interface-api",
  "@antelopejs/interface-core",
  "@antelopejs/interface-data-api",
  "@antelopejs/interface-database",
  "@antelopejs/interface-database-decorators",
  "@antelopejs/interface-dms",
] as const;
const DMS_PACKAGE = "@antelopejs/dms";
const DmsManifestSchema = z.object({
  name: z.literal(DMS_PACKAGE),
  dependencies: z.record(z.string(), z.string()),
});

interface DmsPackage {
  folder: string;
  dependencies: Record<string, string>;
}

/** This DMS package: the folder of the first `package.json` above this file that names it, and the dependencies it declares. */
export function dmsPackage(): DmsPackage {
  for (
    let folder = __dirname;
    folder !== path.dirname(folder);
    folder = path.dirname(folder)
  ) {
    const file = path.join(folder, "package.json");
    const manifest = fs.existsSync(file)
      ? DmsManifestSchema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")))
      : undefined;
    if (manifest?.success) {
      return { folder, dependencies: manifest.data.dependencies };
    }
  }
  throw new Error(`no package.json of ${DMS_PACKAGE} above ${__dirname}`);
}

/**
 * The interface packages the code the builder writes imports, at the ranges this DMS package
 * declares for them: a module it scaffolds depends on them, so what it later writes there resolves
 * and builds once the restart that follows has installed them, and it loads beside this DMS on the
 * copies this DMS was built against. The project's own range wins for one it declares.
 *
 * @throws When this DMS package declares no range for one of them.
 */
export function builderCodeInterfaces(): Record<string, string> {
  const { dependencies } = dmsPackage();
  return Object.fromEntries(
    BUILDER_CODE_INTERFACE_NAMES.map((name) => {
      if (!Object.hasOwn(dependencies, name)) {
        throw new Error(`${DMS_PACKAGE} declares no range for ${name}`);
      }
      return [name, dependencies[name]];
    }),
  );
}
/**
 * The build tooling a module needs, at these ranges when the project does not declare its own.
 * TypeScript always stays at this range: a module compiles `commonjs` with `bundler` resolution,
 * which an older compiler refuses.
 */
const DEFAULT_TOOLING = {
  typescript: "^6.0.3",
  rimraf: "^6.1.3",
  "@types/node": "^24.0.0",
} satisfies Record<string, string>;
/**
 * What a module's build needs whatever the project's tsconfig says: a CommonJS emit from `src`
 * into `dist`, with its incremental state in `dist`, which the build deletes, so no state left
 * outside claims the emit is current once `dist` is gone.
 */
const MODULE_OPTIONS = {
  module: "commonjs",
  moduleResolution: "bundler",
  rootDir: "src",
  outDir: "dist",
  tsBuildInfoFile: "dist/.tsbuildinfo",
};
/**
 * The project's options a module overrides: those that stop or break its emit or write it outside
 * `dist`, and those that name what only the project installs or holds. A module installs `@types/node` alone.
 */
const PROJECT_OPTIONS_OVERRIDDEN = {
  noEmit: false,
  emitDeclarationOnly: false,
  outFile: null,
  declarationDir: null,
  allowImportingTsExtensions: false,
  verbatimModuleSyntax: false,
  types: ["node"],
  typeRoots: null,
  baseUrl: null,
  paths: null,
};
const ENTRY_TEXT =
  "export function construct(): void {}\n\nexport async function start(): Promise<void> {}\n";
/** The file of a module's root, beside its entry. */
const ROOT_FILE = "module";

/** The root's file: the `RegisterModule` call of `root`. */
function rootText(root: LocalModuleRoot): string {
  const indent = indentationText(resolveProjectRoot());
  const fields = [
    ["id", root.id],
    ["title", root.title],
    ["icon", root.icon],
    ["description", root.description],
  ]
    .map(([name, value]) => `${indent}${name}: ${JSON.stringify(value)},`)
    .join("\n");
  return `import { RegisterModule } from ${JSON.stringify(DMS_PAGE_MODULE)};\n\nRegisterModule({\n${fields}\n});\n`;
}

/**
 * The module's TypeScript sources by absolute path: the entry, and with a root, the root's file,
 * which the entry imports first. Every page import the builder adds to the entry comes after that
 * one, so the root is registered before a page that names it.
 */
function moduleSources(
  src: string,
  root: LocalModuleRoot | undefined,
): Map<string, string> {
  const entry = path.join(src, "index.ts");
  if (root === undefined) {
    return new Map([[entry, ENTRY_TEXT]]);
  }
  return new Map([
    [path.join(src, `${ROOT_FILE}.ts`), rootText(root)],
    [entry, `import "./${ROOT_FILE}";\n\n${ENTRY_TEXT}`],
  ]);
}

/**
 * Refuses a root whose id is not a slug or that a `RegisterModule` call of the project already
 * registers: it registers into one registry, so a second call with that id throws at startup.
 */
function checkRoot(root: LocalModuleRoot): void {
  const issue = slugIssue(
    root.id,
    "be a module root id",
    `the path segment of /modules/${root.id}`,
  );
  if (issue !== undefined) {
    throw new ScaffoldRefusal(issue);
  }
  if (
    listCategoryRecords().some(
      (category) => isModuleRoot(category) && category.moduleId === root.id,
    )
  ) {
    throw new ScaffoldRefusal(
      `the project already registers a module root "${root.id}"`,
    );
  }
}

/** A module about to be created: its files, by absolute path, and the source its entry names. */
export interface Scaffold {
  id: string;
  /** The id of the DMS module root it registers, when it registers one. */
  rootId?: string;
  root: string;
  /** Its TypeScript sources, by absolute path: written once they typecheck, its `src/index.ts` entry among them. */
  sources: Map<string, string>;
  /** Its other files, by absolute path. */
  files: Map<string, string>;
  source: LocalSource;
}

type Versions = Record<string, string> | null | never[];

interface PackageManifest {
  dependencies?: Versions;
  devDependencies?: Versions;
  packageManager?: string | null;
}

class ScaffoldRefusal extends Error {}

function isVersions(value: unknown): value is Versions {
  if (value === null || Array.isArray(value)) {
    return true;
  }
  return isPlainObject(value) && Object.values(value).every(isString);
}

function isPackageManifest(value: unknown): value is PackageManifest {
  return (
    isPlainObject(value) &&
    (value.dependencies === undefined || isVersions(value.dependencies)) &&
    (value.devDependencies === undefined ||
      isVersions(value.devDependencies)) &&
    (value.packageManager === undefined ||
      value.packageManager === null ||
      isString(value.packageManager))
  );
}

/** A JSON file of the project, read as TypeScript reads one: comments and trailing commas allowed. */
function readJson<T>(
  file: string,
  isReadable: (value: unknown) => value is T,
): T | undefined {
  if (!fs.existsSync(file)) {
    return undefined;
  }
  const read = ts.parseConfigFileTextToJson(
    file,
    fs.readFileSync(file, "utf8"),
  );
  if (read.error) {
    throw new ScaffoldRefusal(
      `${path.basename(file)} cannot be read: ${ts.flattenDiagnosticMessageText(read.error.messageText, " ")}`,
    );
  }
  if (!isReadable(read.config)) {
    throw new ScaffoldRefusal(
      `${path.basename(file)} cannot be read: its fields are not of the types the builder reads`,
    );
  }
  return read.config;
}

/** The spec protocols only a pnpm workspace resolves. */
const WORKSPACE_PROTOCOLS = ["workspace:", "catalog:"];

const PATH_SPEC = /^(?<protocol>file:|link:|(?=\.\.?\/))(?<target>.*)$/s;

/**
 * A path spec relative to `from` (`file:`, `link:` or a bare `./` or `../` path), rewritten to
 * name the same target from `to`. An absolute or home-relative (`~`) spec names it from anywhere.
 */
function rebasedSpec(spec: string, from: string, to: string): string {
  const local = PATH_SPEC.exec(spec)?.groups;
  if (
    local === undefined ||
    local.target === "~" ||
    local.target.startsWith("~/") ||
    path.isAbsolute(local.target)
  ) {
    return spec;
  }
  return `${local.protocol}${relativeTarget(to, path.resolve(from, local.target))}`;
}

/** `target` as a path spec names it from `to`: `./` or `../` first, with `/` separators. */
function relativeTarget(to: string, target: string): string {
  const relative = path.relative(to, target).split(path.sep).join("/");
  return relative.startsWith("../") ? relative : `./${relative}`;
}

/**
 * A `workspace:` or `catalog:` spec of the project, as a `link:` to the folder the project resolves
 * `name` to: the module installs outside the workspace, where neither protocol resolves, and links
 * the project's copy. Left as it is when the project has not installed `name`.
 */
function linkedWorkspaceSpec(
  name: string,
  spec: string,
  from: string,
  to: string,
): string {
  const installed = path.join(from, "node_modules", name);
  if (
    !WORKSPACE_PROTOCOLS.some((protocol) => spec.startsWith(protocol)) ||
    !fs.existsSync(installed)
  ) {
    return spec;
  }
  return `link:${relativeTarget(to, fs.realpathSync(installed))}`;
}

function rebasedVersions(
  versions: Versions | undefined,
  from: string,
  to: string,
): Versions | undefined {
  if (versions === undefined || versions === null || Array.isArray(versions)) {
    return versions;
  }
  return Object.fromEntries(
    Object.entries(versions).map(([name, spec]) => [
      name,
      linkedWorkspaceSpec(name, rebasedSpec(spec, from, to), from, to),
    ]),
  );
}

/** The project's manifest with its path specs resolving from the module's folder `root`. */
function seenFrom(
  project: PackageManifest,
  projectRoot: string,
  root: string,
): PackageManifest {
  return {
    ...project,
    dependencies: rebasedVersions(project.dependencies, projectRoot, root),
    devDependencies: rebasedVersions(
      project.devDependencies,
      projectRoot,
      root,
    ),
  };
}

function picked(
  versions: Record<string, string> | never[] | undefined,
  keep: (name: string) => boolean,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(versions ?? {}).filter(([name]) => keep(name)),
  );
}

/**
 * The module's manifest: the project's interface dependencies and build tooling, at its ranges,
 * and the record of the connection whose tables it holds, when it holds one's.
 */
function manifestText(
  id: string,
  project: PackageManifest,
  connection: string | undefined,
): string {
  const all = Object.assign({}, project.devDependencies, project.dependencies);
  const tooling = picked(
    all,
    (name) => Object.hasOwn(DEFAULT_TOOLING, name) && name !== "typescript",
  );
  const manifest = {
    name: id,
    version: "0.0.1",
    private: true,
    main: "dist/index.js",
    scripts: { build: "rimraf dist && tsc", typecheck: "tsc --noEmit" },
    dependencies: {
      ...builderCodeInterfaces(),
      ...picked(all, (name) => INTERFACE_PACKAGE.test(name)),
    },
    devDependencies: {
      ...DEFAULT_TOOLING,
      ...tooling,
    },
    packageManager: project.packageManager,
    antelopeJs: { baseUrl: "dist" },
    dmsBuilder: connection ? { database: { connection } } : undefined,
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * The module's tsconfig: it extends the project's, so the module compiles as the project does,
 * bases included, less what the module overrides; the builder's defaults when the project has none.
 */
function tsconfigText(
  root: string,
  projectTsconfig: string | undefined,
): string {
  const config =
    projectTsconfig === undefined
      ? { compilerOptions: { ...DEFAULT_COMPILER_OPTIONS, ...MODULE_OPTIONS } }
      : {
          extends: path
            .relative(root, projectTsconfig)
            .split(path.sep)
            .join("/"),
          compilerOptions: { ...PROJECT_OPTIONS_OVERRIDDEN, ...MODULE_OPTIONS },
          files: [],
          exclude: [],
        };
  return `${JSON.stringify({ ...config, include: ["src/**/*.ts"] }, null, 2)}\n`;
}

/** Whether a folder of the project holds no source: installed packages, or a tool's hidden files. */
function isUnwatchedFolder(name: string): boolean {
  return name === "node_modules" || name.startsWith(".");
}

/**
 * The files of a new local module at `relativePath` under the project, and the source its entry
 * names: watched and rebuilt on change, as the project's own module is. Refused when the path
 * leaves the project, through a link in it too, lies in no source folder or already exists.
 */
export function scaffoldLocalModule(
  id: string,
  relativePath: string,
  connection?: string,
  moduleRoot?: LocalModuleRoot,
): Scaffold {
  const projectRoot = resolveProjectRoot();
  const root = localModuleRoot(relativePath);
  if (
    !landsInFolder(projectRoot, root) ||
    path.relative(projectRoot, root).split(path.sep).some(isUnwatchedFolder)
  ) {
    throw new ScaffoldRefusal(
      `module path "${relativePath}" is no source folder of the project: it follows a link out of it, or lies in node_modules or a hidden folder`,
    );
  }
  if (fs.existsSync(root)) {
    throw new ScaffoldRefusal(`module path "${relativePath}" already exists`);
  }
  if (moduleRoot !== undefined) {
    checkRoot(moduleRoot);
  }
  const project = seenFrom(
    readJson(path.join(projectRoot, "package.json"), isPackageManifest) ?? {},
    projectRoot,
    root,
  );
  const projectTsconfig = path.join(projectRoot, "tsconfig.json");
  return {
    id,
    rootId: moduleRoot?.id,
    root,
    sources: moduleSources(path.join(root, "src"), moduleRoot),
    files: new Map([
      [path.join(root, "package.json"), manifestText(id, project, connection)],
      [
        path.join(root, "tsconfig.json"),
        tsconfigText(
          root,
          fs.existsSync(projectTsconfig) ? projectTsconfig : undefined,
        ),
      ],
    ]),
    source: localSource(root),
  };
}

/** The folder of a local module at `relativePath` under the project; refused when it leaves it. */
export function localModuleRoot(relativePath: string): string {
  const projectRoot = resolveProjectRoot();
  const root = path.resolve(projectRoot, relativePath);
  if (!root.startsWith(projectRoot + path.sep)) {
    throw new ScaffoldRefusal(
      `module path "${relativePath}" leaves the project`,
    );
  }
  return root;
}

/** A local module's `source` in `antelope.config.ts`. */
export type LocalSource = {
  type: "local";
  path: string;
  watchDir: string[];
  installCommand: string[];
  reloadCommand: string[];
};

/**
 * The source of a local module's entry: watched and rebuilt on change, as the project's own is. It
 * installs into its own folder, outside any pnpm workspace that holds the project: there a plain
 * `pnpm install` reinstalls the whole workspace and leaves the module without its dependencies.
 */
export function localSource(root: string): LocalSource {
  return {
    type: "local",
    path: posixRelative(resolveProjectRoot(), root),
    watchDir: ["src"],
    installCommand: ["pnpm install --ignore-workspace", "pnpm run build"],
    reloadCommand: ["pnpm exec tsc"],
  };
}

/** Refuses a step on a local module folder, with the reason the caller is told. */
export function refuseFolder(message: string): never {
  throw new ScaffoldRefusal(message);
}

export function isScaffoldRefusal(error: unknown): error is ScaffoldRefusal {
  return error instanceof ScaffoldRefusal;
}
