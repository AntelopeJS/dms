import fs from "node:fs";
import path from "node:path";
import type { TypecheckError } from "@antelopejs/interface-dms-builder";
import {
  Node,
  type ObjectLiteralExpression,
  Project,
  type SourceFile,
  ts,
} from "ts-morph";
import { literalString, propertyKey } from "./constant-value";
import { isInsideFolder } from "./file-paths";
import {
  createProject,
  projectSourcePaths,
  resolveProjectRoot,
} from "./project";

/** The names of the project configuration file, at the project root. */
export const CONFIG_FILES = ["antelope.config.ts", "antelope.config.mts"];
const MODULE_ENTRY = path.join("src", "index.ts");
const LOCAL_SOURCE = "local";

/** One local module of the project the builder may write into. */
export interface ModuleRoot {
  /** The module's id in the project configuration; empty for an unconfigured project. */
  id: string;
  /** Absolute path of the module's root, where its `package.json` and `src/` sit. */
  root: string;
  /** Whether this is the project's own module, the default target of every operation. */
  isProject: boolean;
}

/** The project configuration file, when the project has one. */
export function findConfigFile(): string | undefined {
  const root = resolveProjectRoot();
  return CONFIG_FILES.map((name) => path.join(root, name)).find((candidate) =>
    fs.existsSync(candidate),
  );
}

/** The configuration's top-level object: `defineConfig({ … })` or a bare `{ … }`, exported by default. */
export function configObject(
  file: SourceFile,
): ObjectLiteralExpression | undefined {
  const exported = file.getExportAssignment(
    (assignment) => !assignment.isExportEquals(),
  );
  const expression = exported?.getExpression();
  if (Node.isObjectLiteralExpression(expression)) {
    return expression;
  }
  if (Node.isCallExpression(expression)) {
    const [argument] = expression.getArguments();
    return Node.isObjectLiteralExpression(argument) ? argument : undefined;
  }
  return undefined;
}

/**
 * The value of a property of an object literal, by its name as written: identifier or string
 * literal. Of a key written twice, the last copy, which JavaScript keeps.
 */
export function propertyNamed(
  object: ObjectLiteralExpression,
  name: string,
): Node | undefined {
  return object
    .getProperties()
    .filter(Node.isPropertyAssignment)
    .findLast((property) => propertyKey(property.getNameNode()) === name)
    ?.getInitializer();
}

/** A module entry's local root, when its source is a local path written as a string. */
function localRoot(
  entry: Node | undefined,
  projectRoot: string,
): string | undefined {
  if (!Node.isObjectLiteralExpression(entry)) {
    return undefined;
  }
  const source = propertyNamed(entry, "source");
  if (!Node.isObjectLiteralExpression(source)) {
    return undefined;
  }
  if (literalString(propertyNamed(source, "type")) !== LOCAL_SOURCE) {
    return undefined;
  }
  const relative = literalString(propertyNamed(source, "path"));
  return relative === undefined
    ? undefined
    : path.resolve(projectRoot, relative);
}

/**
 * The project's local modules the builder may write into: each configured with a literal local
 * path inside the project's folder and an `src/index.ts`, which is looked for on each call. Modules
 * from packages, and local modules elsewhere on disk, are not the project's sources and are never edited.
 */
export function projectModules(): ModuleRoot[] {
  const projectRoot = resolveProjectRoot();
  const configPath = findConfigFile();
  const stamp = configPath ? fs.statSync(configPath).mtimeMs : 0;
  const key = `${projectRoot}\0${configPath ?? ""}\0${stamp}`;
  if (cached?.key !== key) {
    cached = { key, modules: readModules(projectRoot, configPath) };
  }
  const present = cached.modules.filter((module) =>
    fs.existsSync(path.join(module.root, MODULE_ENTRY)),
  );
  return present.some((module) => module.isProject)
    ? present
    : [{ id: "", root: projectRoot, isProject: true }, ...present];
}

interface CachedModules {
  key: string;
  /** Each configured local module, whether its `src/index.ts` exists or not. */
  modules: ModuleRoot[];
}

let cached: CachedModules | undefined;

function readModules(
  projectRoot: string,
  configPath: string | undefined,
): ModuleRoot[] {
  if (!configPath) {
    return [];
  }
  const file = new Project({
    useInMemoryFileSystem: false,
  }).addSourceFileAtPath(configPath);
  const config = configObject(file);
  const object = config && propertyNamed(config, "modules");
  if (!Node.isObjectLiteralExpression(object)) {
    return [];
  }
  const roots: ModuleRoot[] = [];
  for (const property of object.getProperties()) {
    if (!Node.isPropertyAssignment(property)) {
      continue;
    }
    const root = localRoot(property.getInitializer(), projectRoot);
    if (!root || !isInsideFolder(projectRoot, root)) {
      continue;
    }
    roots.push({
      id: propertyKey(property.getNameNode()),
      root,
      isProject: root === projectRoot,
    });
  }
  return roots;
}

/** The ids of every module the configuration lists, whatever their source. */
export function configuredModuleIds(): string[] {
  const configPath = findConfigFile();
  if (!configPath) {
    return [];
  }
  const file = new Project().addSourceFileAtPath(configPath);
  const config = configObject(file);
  const object = config && propertyNamed(config, "modules");
  if (!Node.isObjectLiteralExpression(object)) {
    return [];
  }
  return object
    .getProperties()
    .filter(Node.isPropertyAssignment)
    .map((property) => propertyKey(property.getNameNode()));
}

/** The module an operation targets: the one named, or the project's own. */
export function targetModule(id?: string): ModuleRoot | undefined {
  const modules = projectModules();
  return id === undefined
    ? modules.find((module) => module.isProject)
    : modules.find((module) => module.id === id);
}

/** The module a source file belongs to: the innermost module root that contains it. */
export function moduleOfFile(filepath: string): ModuleRoot | undefined {
  return projectModules()
    .filter((module) => isInsideFolder(module.root, filepath))
    .sort((left, right) => right.root.length - left.root.length)[0];
}

/** Whether a source file is the entry of the module it belongs to. */
export function isModuleEntry(filepath: string): boolean {
  const module = moduleOfFile(filepath);
  return (
    module !== undefined &&
    path.relative(module.root, filepath) === MODULE_ENTRY
  );
}

/**
 * The project's sources and every other module's, in one ts-morph project: each file resolves its
 * imports from its own module's `node_modules`, and one typecheck covers every module an operation
 * touched. The project's `rootDir` names its own `src` and the other modules lie outside it; the
 * builder never emits, so the shared project checks types without one.
 */
export function createModulesProject(): Project {
  const project = createProject(resolveProjectRoot());
  const others = projectModules().filter((module) => !module.isProject);
  if (others.length === 0) {
    return project;
  }
  project.compilerOptions.set({ rootDir: undefined });
  for (const module of others) {
    project.addSourceFilesAtPaths(path.join(module.root, "src", "**", "*.ts"));
  }
  return project;
}

/**
 * Add each source a fresh {@link createModulesProject} loads that the project
 * does not hold yet. A file created since the project was built then joins
 * it, so a refresh keeps it current instead of the copy an import first
 * resolved, and the `rootDir` goes once another module has sources. Each file is listed from the disk and added on its own: a glob
 * through the project's file system fails on a directory deleted since.
 */
export function addModuleSources(project: Project): void {
  const held = new Set<string>(
    project.getSourceFiles().map((file) => file.getFilePath()),
  );
  const others = projectModules().filter((module) => !module.isProject);
  if (others.length > 0 && project.compilerOptions.get().rootDir) {
    project.compilerOptions.set({ rootDir: undefined });
  }
  const listed = [
    ...projectSourcePaths(resolveProjectRoot()),
    ...others.flatMap((module) =>
      ts.sys.readDirectory(path.join(module.root, "src"), [".ts"], undefined, [
        "**/*",
      ]),
    ),
  ];
  for (const filePath of listed) {
    if (!held.has(filePath)) {
      project.addSourceFileAtPathIfExists(filePath);
    }
  }
}

/**
 * Why an operation cannot target `module` with what it names, if it cannot: an unknown module, or
 * a declaration that lives in another module's sources. A module loads only its own sources, so a
 * page or resource importing another module's file would typecheck here and fail at startup.
 */
export function moduleMismatch(
  module: string | undefined,
  declaredIn: string | undefined,
  what: string,
): string | undefined {
  if (module === undefined) {
    return undefined;
  }
  const target = targetModule(module);
  if (!target) {
    const known = projectModules().map(
      (candidate) => candidate.id || "(project)",
    );
    return `unknown module "${module}"; the project's modules are ${known.join(", ")}`;
  }
  if (!declaredIn?.endsWith(".ts")) {
    return undefined;
  }
  const owner = moduleOfFile(declaredIn);
  return owner && owner.root !== target.root
    ? `${what} lives in ${writtenModule(owner)}, not ${writtenModule(target)}; a module can only use its own declarations`
    : undefined;
}

/**
 * The relative imports of `file` that reach into another module's sources. The builder's shared
 * project sets no `rootDir`, so they typecheck here, while a module compiles and loads only its own
 * sources: the project's build fails with TS6059, or the module fails at startup.
 */
export function foreignImports(file: SourceFile): TypecheckError[] {
  const own = moduleOfFile(file.getFilePath());
  return [...file.getImportDeclarations(), ...file.getExportDeclarations()]
    .filter((declaration) => declaration.isModuleSpecifierRelative())
    .flatMap((declaration) => {
      const target = declaration.getModuleSpecifierSourceFile();
      const owner = target && moduleOfFile(target.getFilePath());
      if (!own || !owner || owner.root === own.root) {
        return [];
      }
      return [
        {
          file: file.getFilePath(),
          line: declaration.getStartLineNumber(),
          message: `"${declaration.getModuleSpecifierValue()}" belongs to ${writtenModule(owner)} and ${moduleName(own)} cannot import it: a module compiles and loads only its own sources. Write it in ${writtenModule(owner)}: create the page or resource with \`module: "${owner.id}"\` and, for a page, a category that module declares or a built-in one such as \`pages\`.`,
        },
      ];
    });
}

/** A module as a refusal names it: by its id, or in words when the configuration does not list the project's own. */
function writtenModule(module: ModuleRoot): string {
  return module.id === "" ? moduleName(module) : `module "${module.id}"`;
}

function moduleName(module: ModuleRoot): string {
  return module.isProject
    ? "the project's own module"
    : `module "${module.id}"`;
}
