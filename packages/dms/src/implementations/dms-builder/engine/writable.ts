import fs from "node:fs";
import path from "node:path";
import type {
  FileChange,
  TypecheckError,
} from "@antelopejs/interface-dms-builder";
import { type StructuredPatchHunk, structuredPatch } from "diff";
import {
  type ClassDeclaration,
  type ExportDeclaration,
  type ImportDeclaration,
  type ImportSpecifier,
  Node,
  type Project,
  type SourceFile,
  SyntaxKind,
} from "ts-morph";
import { referenceStarts } from "./local-bindings";
import { getCalleeName, getExtendsCall } from "./literals";
import { stringConstant } from "./constant-value";
import { replaceFile } from "./atomic-write";
import {
  addModuleSources,
  createModulesProject,
  foreignImports,
  targetModule,
} from "./modules";
import {
  readResolutionInputs,
  type ResolutionInputs,
  resolutionInputsChanged,
} from "./resolution-inputs";
import { relevantDiagnostics } from "./save-check";

let writable: { project: Project; inputs: ResolutionInputs } | undefined;

/**
 * The project every operation edits and typechecks, as {@link openWritableProject} last left it.
 * Every read within one operation answers the same project.
 */
export function getWritableProject(): Project {
  if (!writable) {
    const inputs = readResolutionInputs();
    writable = { project: createModulesProject(), inputs };
  }
  return writable.project;
}

/**
 * The writable project in line with the disk, for an operation to start from. Once a
 * {@link ResolutionInputs} file has changed it is built again, since its module resolutions and
 * compiler options are read only when it is built; otherwise it is refreshed with
 * {@link refreshFromDisk}.
 */
export function openWritableProject(): Project {
  if (writable && resolutionInputsChanged(writable.inputs)) {
    const inputs = readResolutionInputs();
    writable = { project: createModulesProject(), inputs };
    return writable.project;
  }
  const project = getWritableProject();
  refreshFromDisk(project);
  return project;
}

/**
 * Drop the cached project so the next call builds one from the configured root
 * again. The project is resolved once per process because an app's root does not
 * move under a running server; a test suite pointing the engine at a fresh
 * fixture is the case that does move it.
 */
export function resetWritableProject(): void {
  writable = undefined;
}

/**
 * Bring the project's source files and the declaration files its program read
 * in line with the disk, adding the sources created since and dropping the
 * ones that are gone. Only a file whose text differs is parsed again, so a
 * refresh keeps every unchanged declaration it holds. A declaration file that
 * is gone keeps its last text: a reinstall or a `rimraf dist` puts it back, and
 * the importers TypeScript does not resolve again would otherwise stay unresolved.
 */
export function refreshFromDisk(project: Project): void {
  addModuleSources(project);
  for (const sourceFile of project.getSourceFiles()) {
    if (sourceFile.isInNodeModules()) {
      continue;
    }
    if (fs.existsSync(sourceFile.getFilePath())) {
      matchDisk(sourceFile);
    } else {
      project.removeSourceFile(sourceFile);
    }
  }
  const program = project.getProgram().compilerObject;
  for (const file of program.getSourceFiles()) {
    const sourceFile = project.getSourceFile(file.fileName);
    if (
      sourceFile &&
      file.isDeclarationFile &&
      !program.isSourceFileDefaultLibrary(file) &&
      fs.existsSync(file.fileName)
    ) {
      matchDisk(sourceFile);
    }
  }
}

const BYTE_ORDER_MARK = "\uFEFF";

/** The byte order mark a source starts with on disk, or nothing. */
function byteOrderMark(filepath: string): string {
  return fs.existsSync(filepath) &&
    fs.readFileSync(filepath, "utf8").startsWith(BYTE_ORDER_MARK)
    ? BYTE_ORDER_MARK
    : "";
}

/** A source's text on disk without its byte order mark, as ts-morph holds it: {@link Transaction.flush} writes the mark back. */
function readSource(filepath: string): string {
  return fs.readFileSync(filepath, "utf8").replace(/^\uFEFF/, "");
}

/**
 * Reapply a file's text from the disk when it differs. The text goes in as one
 * change: ts-morph's own refresh prints it through a writer that normalizes
 * CRLF before the editor can preserve source expressions.
 */
function matchDisk(sourceFile: SourceFile): void {
  const filepath = sourceFile.getFilePath();
  const text = readSource(filepath);
  if (text !== sourceFile.getFullText()) {
    sourceFile.applyTextChanges([
      { span: { start: 0, length: sourceFile.getEnd() }, newText: text },
    ]);
  }
}

/** The root barrel of a module: the project's own unless another is named. */
export function resolveRootBarrel(
  project: Project,
  module?: string,
): SourceFile | undefined {
  const root = targetModule(module)?.root;
  if (!root) {
    return undefined;
  }
  const candidates = [
    path.join(root, "src/index.ts"),
    path.join(root, "index.ts"),
  ];
  for (const candidate of candidates) {
    const file = project.getSourceFile(candidate);
    if (file) {
      return file;
    }
  }
  return undefined;
}

/**
 * The declarations that import or re-export `targetPath`. ts-morph reports every
 * path with `/`, so a path built with `path.join` (`\` on Windows) is read in that form.
 */
export function findImporters(
  project: Project,
  targetPath: string,
): Array<ImportDeclaration | ExportDeclaration> {
  const importers: Array<ImportDeclaration | ExportDeclaration> = [];
  const wanted = targetPath.replaceAll("\\", "/");
  for (const sourceFile of project.getSourceFiles()) {
    if (sourceFile.isInNodeModules()) {
      continue;
    }
    const declarations = [
      ...sourceFile.getImportDeclarations(),
      ...sourceFile.getExportDeclarations(),
    ];
    for (const decl of declarations) {
      if (decl.getModuleSpecifierSourceFile()?.getFilePath() === wanted) {
        importers.push(decl);
      }
    }
  }
  return importers;
}

/** Whether a declaration binds any name at all, rather than only loading a module. */
export function bindsNothing(declaration: ImportDeclaration): boolean {
  return (
    declaration.getNamedImports().length === 0 &&
    !declaration.getDefaultImport() &&
    !declaration.getNamespaceImport()
  );
}

/** The local name a named import binds: its alias, or the imported name. */
function namedBinding(specifier: ImportSpecifier): Node {
  return specifier.getAliasNode() ?? specifier.getNameNode();
}

/** Each name an import declaration binds: its default, namespace and named imports. */
function importBindings(declaration: ImportDeclaration): Node[] {
  return [
    declaration.getDefaultImport(),
    declaration.getNamespaceImport(),
    ...declaration.getNamedImports().map(namedBinding),
  ].filter((binding) => binding !== undefined);
}

/**
 * The names the file binds through its imports, before a rewrite. Pass the
 * result back to {@link pruneUnusedImports} so it drops only what the rewrite
 * orphaned.
 */
export function referencedImportNames(sourceFile: SourceFile): Set<string> {
  const names = new Set<string>();
  for (const declaration of sourceFile.getImportDeclarations()) {
    for (const binding of importBindings(declaration)) {
      if (isReferenced(sourceFile, binding)) {
        names.add(binding.getText());
      }
    }
  }
  return names;
}

/**
 * Whether the file uses the name an import binds. Only the file is searched: a
 * project-wide search finds the same uses here, after reading every other
 * file.
 */
function isReferenced(sourceFile: SourceFile, binding: Node): boolean {
  return referenceStarts(sourceFile, binding).some(
    (start) =>
      sourceFile
        .getDescendantAtPos(start)
        ?.getFirstAncestorByKind(SyntaxKind.ImportDeclaration) === undefined,
  );
}

/**
 * Drops the imports the rewrite just orphaned. A whole-tree rewrite can
 * remove the last user of a factory, and a dangling import would otherwise stay
 * behind in the file the builder wrote.
 *
 * `used` names what the file referenced beforehand, and nothing outside it is
 * touched: an import that was already unused belongs to the author, and
 * deleting it would put a change they never asked for in the diff of a save. A
 * declaration that binds nothing is a deliberate side-effect import and is left
 * alone whether or not it started out empty.
 */
export function pruneUnusedImports(
  sourceFile: SourceFile,
  used: Set<string>,
): void {
  for (const declaration of sourceFile.getImportDeclarations()) {
    if (bindsNothing(declaration)) {
      continue;
    }
    const defaultImport = declaration.getDefaultImport();
    if (defaultImport && isOrphaned(sourceFile, defaultImport, used)) {
      declaration.removeDefaultImport();
    }
    const namespaceImport = declaration.getNamespaceImport();
    if (namespaceImport && isOrphaned(sourceFile, namespaceImport, used)) {
      declaration.removeNamespaceImport();
    }
    for (const specifier of declaration.getNamedImports()) {
      if (isOrphaned(sourceFile, namedBinding(specifier), used)) {
        specifier.remove();
      }
    }
    if (bindsNothing(declaration)) {
      declaration.remove();
    }
  }
}

function isOrphaned(
  sourceFile: SourceFile,
  binding: Node,
  used: Set<string>,
): boolean {
  return used.has(binding.getText()) && !isReferenced(sourceFile, binding);
}

/**
 * Whether nothing but imports is left in the file. Once its last declaration
 * is gone a file is debris, to be deleted and unwired from its barrel rather
 * than left as an empty module something still loads.
 */
export function holdsOnlyImports(sourceFile: SourceFile): boolean {
  return sourceFile
    .getStatements()
    .every((statement) => Node.isImportDeclaration(statement));
}

export function findPageClass(
  sourceFile: SourceFile,
  id: string,
): ClassDeclaration | undefined {
  for (const cls of sourceFile.getClasses()) {
    const call = getExtendsCall(cls);
    if (!call || getCalleeName(call) !== "PageController") {
      continue;
    }
    if (stringConstant(call.getArguments()[0]) === id) {
      return cls;
    }
  }
  return undefined;
}

const DIFF_CONTEXT_LINES = 3;

/** A hunk side's start as unified diffs write it: the line before, for a side with no lines. */
function sideStart(start: number, lines: number): number {
  return lines === 0 ? start - 1 : start;
}

function hunkText(hunk: StructuredPatchHunk): string {
  const header = `@@ -${sideStart(hunk.oldStart, hunk.oldLines)},${hunk.oldLines} +${sideStart(hunk.newStart, hunk.newLines)},${hunk.newLines} @@`;
  return [header, ...hunk.lines].join("\n");
}

/**
 * The change from `before` to `after` as unified diff hunks, with a few unchanged lines around
 * each; empty when nothing changed.
 */
export function diffText(before: string, after: string): string {
  if (before === after) {
    return "";
  }
  const patch = structuredPatch("", "", before, after, "", "", {
    context: DIFF_CONTEXT_LINES,
  });
  return patch.hunks.map(hunkText).join("\n");
}

type ChangeKind = "create" | "modify" | "delete";

interface TouchedFile {
  path: string;
  before?: string;
  kind: ChangeKind;
}

/**
 * Drop the directory a deleted file leaves behind, when nothing else is in it.
 *
 * A page lives in a directory of its own, so removing the file alone leaves an
 * empty folder in the author's tree for every page deleted or moved. Anything
 * still inside — a sibling file, another page — keeps it. A directory that is
 * already gone, or not ours to remove, is left alone: leaving it costs nothing.
 */
function removeEmptyDirectory(dir: string): void {
  try {
    if (fs.readdirSync(dir).length === 0) {
      fs.rmdirSync(dir);
    }
  } catch {}
}

/** A file a flush is about to change, with what it held; nothing when it did not exist. */
interface ReplacedFile {
  path: string;
  bytes: Buffer | undefined;
}

function bytesOf(filepath: string): Buffer | undefined {
  return fs.existsSync(filepath) ? fs.readFileSync(filepath) : undefined;
}

/** Puts each file back, whether another could be or not: the flush's own failure is the one worth reporting. */
function putBack(files: ReplacedFile[]): void {
  for (const { path: filepath, bytes } of files) {
    try {
      if (bytes) {
        fs.mkdirSync(path.dirname(filepath), { recursive: true });
        replaceFile(filepath, bytes);
      } else {
        fs.rmSync(filepath, { force: true });
        removeEmptyDirectory(path.dirname(filepath));
      }
    } catch {}
  }
}

let typechecks = 0;

/** How many project typechecks have run in this process; a test reads the difference across an operation. */
export function typecheckCount(): number {
  return typechecks;
}

export class Transaction {
  private readonly touched = new Map<string, TouchedFile>();

  constructor(private readonly project: Project) {}

  public track(sourceFile: SourceFile, isNew = false): void {
    const filePath = sourceFile.getFilePath();
    if (!this.touched.has(filePath)) {
      this.touched.set(filePath, {
        path: filePath,
        before: isNew ? undefined : sourceFile.getFullText(),
        kind: isNew ? "create" : "modify",
      });
    }
  }

  public trackDelete(sourceFile: SourceFile): void {
    const filePath = sourceFile.getFilePath();
    const tracked = this.touched.get(filePath);
    this.touched.set(filePath, {
      path: filePath,
      before: tracked ? tracked.before : sourceFile.getFullText(),
      kind: "delete",
    });
    this.project.removeSourceFile(sourceFile);
  }

  /**
   * The project's diagnostics and each written file's imports of another module's sources. The
   * typecheck runs first: it builds the program that resolving the imports then reuses.
   */
  public typecheckErrors(): TypecheckError[] {
    typechecks += 1;
    const written = [...this.touched.values()]
      .filter((entry) => entry.kind !== "delete")
      .flatMap((entry) => this.project.getSourceFile(entry.path) ?? []);
    const diagnostics = relevantDiagnostics(this.project);
    return [...written.flatMap(foreignImports), ...diagnostics];
  }

  /**
   * The first file the transaction read whose text on disk is no longer what
   * it read, with the text it holds now: a save from outside the builder that
   * landed while the operation ran, which a flush would overwrite. A file gone
   * from disk holds no text.
   */
  public changedOnDisk(): { path: string; text: string } | undefined {
    for (const entry of this.touched.values()) {
      if (entry.before === undefined) {
        continue;
      }
      const text = fs.existsSync(entry.path) ? readSource(entry.path) : "";
      if (text !== entry.before) {
        return { path: entry.path, text };
      }
    }
    return undefined;
  }

  public rollback(): void {
    for (const entry of this.touched.values()) {
      if (entry.kind === "delete") {
        this.project.addSourceFileAtPathIfExists(entry.path);
        continue;
      }
      const sourceFile = this.project.getSourceFile(entry.path);
      if (!sourceFile) {
        continue;
      }
      if (entry.kind === "create") {
        this.project.removeSourceFile(sourceFile);
      } else if (entry.before !== undefined) {
        sourceFile.applyTextChanges([
          {
            span: { start: 0, length: sourceFile.getEnd() },
            newText: entry.before,
          },
        ]);
      }
    }
  }

  /**
   * Writes every file, then deletes the ones to delete. When any of it fails, puts back the files
   * and the project as they were, then throws the failure.
   */
  public flush(): FileChange[] {
    const entries = [...this.touched.values()];
    const replaced: ReplacedFile[] = [];
    try {
      return [
        ...entries.filter((entry) => entry.kind !== "delete"),
        ...entries.filter((entry) => entry.kind === "delete"),
      ].flatMap((entry) => {
        replaced.push({ path: entry.path, bytes: bytesOf(entry.path) });
        return this.write(entry) ?? [];
      });
    } catch (error) {
      putBack(replaced.reverse());
      this.rollback();
      throw error;
    }
  }

  private write(entry: TouchedFile): FileChange | undefined {
    if (entry.kind === "delete") {
      fs.rmSync(entry.path, { force: true });
      removeEmptyDirectory(path.dirname(entry.path));
      return { path: entry.path, kind: "delete", diff: "" };
    }
    const sourceFile = this.project.getSourceFile(entry.path);
    if (!sourceFile) {
      return undefined;
    }
    const after = sourceFile.getFullText();
    fs.mkdirSync(path.dirname(entry.path), { recursive: true });
    replaceFile(entry.path, `${byteOrderMark(entry.path)}${after}`);
    return {
      path: entry.path,
      kind: entry.kind,
      diff: diffText(entry.before ?? "", after),
    };
  }
}
