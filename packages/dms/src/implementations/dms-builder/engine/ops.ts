import type {
  AddBlockInput,
  BlockPath,
  BlockWriteOpts,
  ConfigureBlock,
  ConfigureBlockOpts,
  DuplicateScope,
  MutationOpts,
  OpResult,
  OpWarning,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import {
  SyntaxKind,
  type ClassDeclaration,
  Node,
  type ObjectLiteralExpression,
  type PropertyDeclaration,
  type SourceFile,
} from "ts-morph";
import {
  type BlockTarget,
  resolveBlockTarget,
  typedBlock,
  type TargetResult,
} from "./block-target";
import { blockStatics, memberPosition } from "./block-statics";
import { blockDescriptor } from "./catalog";
import { ContainerChildren } from "./chain-parts";
import { assertBlockAccess, formGuard } from "./connection-access";
import { editableOptions } from "./config-literal";
import { literalString } from "./constant-value";
import {
  applyImportRef,
  applyImportRefs,
  blockCallText,
  childArgText,
} from "./emit";
import { markSourcesWritten } from "./indexed-project";

import { contentVersion, pageVersion } from "./page-structure";
import { isIdentifier, parseBlockPath } from "./paths";
import { moduleMismatch } from "./modules";
import { blockPatch, pruningOrphans, writePatch } from "./options-patch";
import { blockWriteIssues, blockWriteRefusal } from "./block-write-checks";
import { type PatchedOptions } from "./request-targets";
import { resourceRefResolver } from "./resource-index";
import { type PageRecord } from "./scan";
import { findPageRecord } from "./source-index";
import {
  createImportCollector,
  InvalidValueError,
  serializeValue,
  UnknownDataTypeError,
  UnknownReferenceError,
} from "./value";
import { findPageClass, openWritableProject, Transaction } from "./writable";

export function notFound<T = void>(ref: string): OpResult<T> {
  return { ok: false, error: { code: "not_found", ref } };
}

export function opaque<T = void>(targetPath: BlockPath): OpResult<T> {
  return { ok: false, error: { code: "opaque_target", path: targetPath } };
}

export function duplicate<T = void>(
  name: string,
  scope: DuplicateScope,
): OpResult<T> {
  return { ok: false, error: { code: "duplicate_name", name, scope } };
}

export function unsupported<T = void>(detail: string): OpResult<T> {
  return { ok: false, error: { code: "unsupported", detail } };
}

/** The refusal for an operation that names a module it cannot write into. */
export function moduleError(
  module: string | undefined,
  declaredIn: string | undefined,
  what: string,
): OpResult<never> | undefined {
  const mismatch = moduleMismatch(module, declaredIn, what);
  return mismatch ? invalidConfig<never>(mismatch) : undefined;
}

export function succeeded<T>(data: T): OpResult<T> {
  return { ok: true, data, changes: [] };
}

export function invalidIssues<T = void>(
  issues: ValidationIssue[],
): OpResult<T> {
  return { ok: false, error: { code: "invalid_config", issues } };
}

export function invalidConfig<T = void>(message: string): OpResult<T> {
  return invalidIssues<T>([{ pointer: "", message }]);
}

/** The refusal for an author's value that cannot be serialized. */
export function invalidValue(error: InvalidValueError): OpResult<never> {
  if (error instanceof UnknownDataTypeError) {
    return invalidConfig<never>(
      `${error.message}; call GetCatalog for valid DataType ids`,
    );
  }
  if (error instanceof UnknownReferenceError) {
    return invalidConfig<never>(
      `${error.message}; call ListResources for valid resource refs`,
    );
  }
  return invalidConfig<never>(error.message);
}

export interface PageContext {
  sourceFile: SourceFile;
  page: PageRecord;
}

export function isError<T>(
  value: PageContext | OpResult<T>,
): value is OpResult<T> {
  return "ok" in value;
}

export function openPage(ref: string): PageContext | OpResult<never> {
  const page = findPageRecord(ref);
  if (!page) {
    return notFound<never>(ref);
  }
  const project = openWritableProject();
  const sourceFile = project.getSourceFile(page.filepath);
  if (!sourceFile) {
    return notFound<never>(page.filepath);
  }
  return { sourceFile, page };
}

export function checkVersion(
  sourceFile: SourceFile,
  opts?: MutationOpts,
): OpResult<never> | undefined {
  if (!opts?.expectedVersion) {
    return undefined;
  }
  const version = pageVersion(sourceFile);
  return version === opts.expectedVersion
    ? undefined
    : stale(sourceFile.getFilePath(), version);
}

export interface OpenPageClass extends PageContext {
  cls: ClassDeclaration;
}

export function openPageClass(
  ref: string,
  opts?: MutationOpts,
): OpenPageClass | OpResult<never> {
  const context = openPage(ref);
  if (isError(context)) {
    return context;
  }
  const staleResult = checkVersion(context.sourceFile, opts);
  if (staleResult) {
    return staleResult;
  }
  const cls = findPageClass(context.sourceFile, context.page.id);
  if (!cls) {
    return notFound<never>(ref);
  }
  return { ...context, cls };
}

/** The refusal for a file that is not the one the caller, or the operation itself, read. */
export function stale(ref: string, currentVersion: string): OpResult<never> {
  return {
    ok: false,
    error: { code: "stale", ref, currentVersion },
  };
}

export function commit<T>(
  transaction: Transaction,
  data: T,
  warnings: OpWarning[] = [],
): OpResult<T> {
  const errors = transaction.typecheckErrors();
  if (errors.length > 0) {
    transaction.rollback();
    return {
      ok: false,
      error: { code: "typecheck_failed", diagnostics: errors },
    };
  }
  const changed = transaction.changedOnDisk();
  if (changed) {
    transaction.rollback();
    return stale(changed.path, contentVersion(changed.text));
  }
  const changes = transaction.flush();
  markSourcesWritten();
  return warnings.length > 0
    ? { ok: true, data, changes, warnings }
    : { ok: true, data, changes };
}

interface ClampedIndex {
  index: number;
  warnings: OpWarning[];
}

export function clampIndex(requested: number, length: number): ClampedIndex {
  const index = Math.min(Math.max(requested, 0), length);
  if (index === requested) {
    return { index, warnings: [] };
  }
  return {
    index,
    warnings: [
      {
        code: "index_clamped",
        message: `index ${requested} out of range [0, ${length}]; clamped to ${index}`,
      },
    ],
  };
}

function ensureOptionsObject(target: BlockTarget): ObjectLiteralExpression {
  if (target.optionsObj) {
    return target.optionsObj;
  }
  const index = target.controllerArg ? 1 : 0;
  return target.factoryCall
    .insertArgument(index, "{}")
    .asKindOrThrow(SyntaxKind.ObjectLiteralExpression);
}

/** The `.child()` third argument, created when the call does not carry one. */
function ensureChildMetaObject(
  target: BlockTarget,
): ObjectLiteralExpression | undefined {
  const call = target.childCall;
  if (!call) return undefined;
  const existing = call.getArguments()[2];
  if (existing && Node.isObjectLiteralExpression(existing)) return existing;
  if (existing) return undefined;
  return call
    .addArgument("{}")
    .asKindOrThrow(SyntaxKind.ObjectLiteralExpression);
}

function staticPropertyNames(cls: ClassDeclaration): string[] {
  return cls
    .getStaticProperties()
    .filter((prop) => Node.isPropertyDeclaration(prop))
    .map((prop) => prop.getName());
}

function insertStatic(
  cls: ClassDeclaration,
  name: string,
  initializer: string,
  before: PropertyDeclaration | undefined,
): void {
  cls.insertProperty(memberPosition(cls, before), {
    isStatic: true,
    name,
    initializer,
  });
}

/** The options a patch merges into, when the builder edits the block and reads every option. */
function patchedOptions(resolved: TargetResult): PatchedOptions | undefined {
  if (!resolved.ok || !resolved.target.editable) return undefined;
  const { config, lockedOptions, reason } = editableOptions(
    resolved.target.optionsObj,
  );
  return reason === undefined
    ? { config, locked: Object.keys(lockedOptions) }
    : undefined;
}

export function configureBlock(
  targetPath: string,
  patch: Parameters<typeof ConfigureBlock>[1],
  opts?: ConfigureBlockOpts,
): OpResult {
  const parsed = parseBlockPath(targetPath);
  if (!parsed) {
    return notFound(targetPath);
  }
  const opened = openPageClass(parsed.pageRef, opts);
  if (isError(opened)) {
    return opened;
  }
  const { cls } = opened;
  const context = opened;
  const resolved = resolveBlockTarget(cls, parsed.segments);
  const refused =
    opts?.agent === true
      ? blockWriteRefusal(
          blockWriteIssues(
            resolved.ok ? typedBlock(resolved.target) : {},
            patch,
            {
              kind: "patch",
              current: patchedOptions(resolved),
              replace: opts.replace ?? false,
              block: "/path",
            },
            "/patch",
          ),
        )
      : undefined;
  if (refused) {
    return refused;
  }
  if (!resolved.ok) {
    return resolved.reason === "not_found"
      ? notFound(targetPath)
      : opaque(targetPath);
  }
  if (!resolved.target.editable) {
    return opaque(targetPath);
  }
  if (opts?.meta && !resolved.target.childCall) {
    return unsupported("a top-level block carries no child metadata");
  }
  const transaction = new Transaction(context.sourceFile.getProject());
  transaction.track(context.sourceFile);
  const { ctx, imports } = createImportCollector({
    resolveRef: resourceRefResolver(),
  });
  const checkForm = formGuard(resolved.target);
  try {
    const metaWritten = pruningOrphans(context.sourceFile, () => {
      const options = ensureOptionsObject(resolved.target);
      writePatch(
        options,
        blockPatch(resolved.target.type, patch),
        opts?.replace ?? false,
        ctx,
      );
      if (!opts?.meta) return true;
      const metaObject = ensureChildMetaObject(resolved.target);
      if (metaObject) writePatch(metaObject, opts.meta, false, ctx);
      return metaObject !== undefined;
    });
    if (!metaWritten) {
      transaction.rollback();
      return unsupported("child metadata is not a plain object literal");
    }
    checkForm();
  } catch (error) {
    transaction.rollback();
    if (error instanceof InvalidValueError) {
      return invalidValue(error);
    }
    throw error;
  }
  applyImportRefs(context.sourceFile, imports);
  return commit(transaction, undefined);
}

/**
 * Resolves the parent a new block is added under, and rejects a name that
 * would collide with one of its siblings. With no parent given, the block sits
 * directly on the page and the collision is against the page's own statics.
 */
function resolveAddParent(
  cls: ClassDeclaration,
  input: AddBlockInput,
): { target: BlockTarget | undefined } | OpResult<never> {
  if (input.parent) {
    return resolveContainer(cls, input.parent, input.name);
  }
  return staticPropertyNames(cls).includes(input.name)
    ? duplicate<never>(input.name, "page")
    : { target: undefined };
}

export function resolveContainer(
  cls: ClassDeclaration,
  parent: BlockPath,
  name: string,
): { target: BlockTarget } | OpResult<never> {
  const segments = parseBlockPath(parent)?.segments;
  const resolved = segments && resolveBlockTarget(cls, segments);
  if (!resolved || (!resolved.ok && resolved.reason === "not_found")) {
    return notFound<never>(parent);
  }
  if (!resolved.ok || !resolved.target.editable) {
    return opaque<never>(parent);
  }
  const ids = resolved.target.childCalls.map((call) =>
    literalString(call.getArguments()[0]),
  );
  return ids.includes(name)
    ? duplicate<never>(name, "siblings")
    : { target: resolved.target };
}

/**
 * A block type either takes a controller or it does not; supplying the wrong
 * one is a configuration error rather than something to silently ignore.
 */
function checkControllerArity(
  descriptor: { controllerArg?: unknown; type: string },
  input: AddBlockInput,
): OpResult<never> | undefined {
  if (!descriptor.controllerArg && input.controller) {
    return invalidConfig<never>(
      `block type "${input.type}" does not take a controller`,
    );
  }
  if (descriptor.controllerArg && !input.controller) {
    return invalidConfig<never>(
      `block type "${input.type}" requires a controller (a resource ref); call ListResources`,
    );
  }
  return undefined;
}

export interface StagedBlock {
  path: BlockPath;
  warnings: OpWarning[];
}

/**
 * Writes a block into a page's class inside a transaction the caller owns and
 * commits, so several blocks can share one typecheck. Refuses before it
 * mutates anything: a failed call leaves the class as it found it.
 */
export function stageBlock(
  sourceFile: SourceFile,
  cls: ClassDeclaration,
  input: AddBlockInput,
  transaction: Transaction,
): StagedBlock | OpResult<never> {
  const descriptor = blockDescriptor(input.type);
  if (!descriptor) {
    return unsupported<never>(`unknown block type "${input.type}"`);
  }
  const parent = resolveAddParent(cls, input);
  if (!("target" in parent)) {
    return parent;
  }
  const parentTarget = parent.target;

  const controllerMismatch = checkControllerArity(descriptor, input);
  if (controllerMismatch) {
    return controllerMismatch;
  }
  const { ctx, imports } = createImportCollector({
    resolveRef: resourceRefResolver(),
  });
  let valueText: string;
  let childText: string | undefined;
  try {
    assertBlockAccess(input);
    const controllerText = input.controller
      ? serializeValue({ $ref: { resource: input.controller } }, ctx)
      : undefined;
    valueText = blockCallText(input.type, input.config, ctx, controllerText);
    childText = parentTarget
      ? childArgText(input.name, valueText, ctx, input.slot, input.meta)
      : undefined;
  } catch (error) {
    if (error instanceof InvalidValueError) {
      return invalidValue(error);
    }
    throw error;
  }
  transaction.track(sourceFile);
  applyImportRef(sourceFile, descriptor.import);
  applyImportRefs(sourceFile, imports);
  if (parentTarget && childText !== undefined) {
    const children = new ContainerChildren(parentTarget);
    const clamped = clampIndex(input.index ?? children.count, children.count);
    children.add(clamped.index, childText);
    children.write();
    return {
      path: `${input.parent}/${input.name}`,
      warnings: clamped.warnings,
    };
  }
  const blocks = blockStatics(cls);
  const { index, warnings } = clampIndex(
    input.index ?? blocks.length,
    blocks.length,
  );
  insertStatic(cls, input.name, valueText, blocks[index]);
  return { path: `${input.page}#${input.name}`, warnings };
}

/** Why `name` cannot name a block: a top-level one is a static of the page's class, which skips the names that start with `_`. */
export function blockNameIssue(
  name: string,
  pointer: string,
  topLevel: boolean,
): ValidationIssue | undefined {
  if (!isIdentifier(name)) {
    return {
      pointer,
      message: `"${String(name)}" is not a valid block name; expected an identifier`,
    };
  }
  return topLevel && name.startsWith("_")
    ? {
        pointer,
        message: `"${name}" cannot name a top-level block: a page leaves out a static whose name starts with "_"`,
      }
    : undefined;
}

export function addBlock(
  input: AddBlockInput,
  opts?: BlockWriteOpts,
): OpResult<{ path: BlockPath }> {
  const misnamed = blockNameIssue(input.name, "/name", !input.parent);
  if (misnamed) {
    return { ok: false, error: { code: "invalid_config", issues: [misnamed] } };
  }
  const opened = openPageClass(input.page, opts);
  if (isError(opened)) {
    return opened;
  }
  const { sourceFile, cls } = opened;
  const refused =
    opts?.agent === true
      ? blockWriteRefusal(
          blockWriteIssues(input, input.config, { kind: "new" }, "/config"),
        )
      : undefined;
  if (refused) {
    return refused;
  }
  const transaction = new Transaction(sourceFile.getProject());
  const staged = stageBlock(sourceFile, cls, input, transaction);
  if ("ok" in staged) {
    return staged;
  }
  return commit(transaction, { path: staged.path }, staged.warnings);
}
