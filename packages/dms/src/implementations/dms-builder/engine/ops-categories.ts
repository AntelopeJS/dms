import fs from "node:fs";
import path from "node:path";
import type {
  CategoryRef,
  CreateCategoryInput,
  EditableCategoryMeta,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { Node } from "ts-morph";
import {
  type CategoryPlacement,
  categoryDeclaration,
  sectionRefOf,
  switchedRef,
  switchSection,
} from "./category-section";
import {
  applyImportRef,
  importStatement,
  reflowImportOf,
  relativeModule,
} from "./emit";
import { getCalleeName } from "./literals";
import { slugError } from "./ops-blocks";
import { indentationText, resolveProjectRoot } from "./project";
import { resourceRefResolver } from "./resource-index";
import {
  CATEGORY_FACTORIES,
  type CategoryRecord,
  DMS_PAGE_MODULE,
  isTopLevelSection,
} from "./scan";
import {
  findCategoryRecord,
  listCategoryRecords,
  listPageRecords,
} from "./source-index";
import { createImportCollector, InvalidValueError } from "./value";
import {
  findImporters,
  holdsOnlyImports,
  openWritableProject,
  resolveRootBarrel,
  Transaction,
} from "./writable";
import { applyPatch, optionsPatch, pruningOrphans } from "./options-patch";
import {
  commit,
  duplicate,
  invalidConfig,
  moduleError,
  invalidValue,
  notFound,
  unsupported,
} from "./ops";
function buildCategorySource(
  input: CreateCategoryInput,
  parent: CategoryRecord | undefined,
  filepath: string,
): string {
  const parentModuleRaw = parent?.importModule ?? DMS_PAGE_MODULE;
  const placement: CategoryPlacement = input.section
    ? { section: true }
    : {
        section: false,
        parentName: parent?.importName ?? "pagesCategory",
        parentSpecifier: parentModuleRaw.endsWith(".ts")
          ? relativeModule(filepath, parentModuleRaw)
          : parentModuleRaw,
      };
  const indent = indentationText(resolveProjectRoot());
  return categoryDeclaration(input, placement, indent, (names, specifier) =>
    importStatement(names, specifier, indent),
  );
}

/** Where `input` goes: its ref and its parent, or why it cannot go there. */
function placementOf(
  input: CreateCategoryInput,
):
  | OpResult<{ ref: CategoryRef }>
  | { ref: CategoryRef; parent: CategoryRecord | undefined } {
  if (input.section) {
    const placed = sectionRefOf(input);
    return "ok" in placed ? placed : { ref: placed.ref, parent: undefined };
  }
  const parent = input.parent ? findCategoryRecord(input.parent) : undefined;
  if (input.parent && !parent) {
    return notFound<{ ref: CategoryRef }>(input.parent);
  }
  if (parent && !(parent.importName && parent.importModule)) {
    return unsupported<{ ref: CategoryRef }>(
      `category "${parent.ref}" is not declared as a constant in source, so a category cannot be created under it`,
    );
  }
  const misplaced = moduleError(
    input.module,
    parent?.importModule,
    `category "${input.parent}"`,
  );
  return (
    misplaced ?? { ref: `${parent?.ref ?? "pages"}.${input.name}`, parent }
  );
}

export function createCategory(
  input: CreateCategoryInput,
): OpResult<{ ref: CategoryRef }> {
  const invalid = slugError(input.name, "category");
  if (invalid) {
    return invalid;
  }
  if (input.placement !== undefined && !input.section) {
    return invalidConfig<{ ref: CategoryRef }>(
      `placement "${input.placement}" pins a sidebar section: pass section: true, or leave placement out`,
    );
  }
  const placed = placementOf(input);
  if ("ok" in placed) {
    return placed;
  }
  const { ref, parent } = placed;
  if (findCategoryRecord(ref)) {
    return duplicate<{ ref: CategoryRef }>(input.name, "category");
  }
  const project = openWritableProject();
  const barrel = resolveRootBarrel(project, input.module);
  if (!barrel) {
    return unsupported<{ ref: CategoryRef }>(
      "no root barrel (src/index.ts) found",
    );
  }
  const filepath = path.join(
    path.dirname(barrel.getFilePath()),
    `${input.name}.category.ts`,
  );
  if (fs.existsSync(filepath)) {
    return duplicate<{ ref: CategoryRef }>(input.name, "category");
  }
  const transaction = new Transaction(project);
  transaction.track(barrel);
  const sourceFile = project.createSourceFile(
    filepath,
    buildCategorySource(input, parent, filepath),
  );
  transaction.track(sourceFile, true);
  barrel.addImportDeclaration({ moduleSpecifier: `./${input.name}.category` });
  return commit(transaction, { ref });
}

function openCategoryDeclaration(category: CategoryRecord) {
  if (
    !category.importName ||
    !category.importModule ||
    !category.importModule.endsWith(".ts")
  ) {
    return undefined;
  }
  const project = openWritableProject();
  const sourceFile = project.getSourceFile(category.importModule);
  const decl = sourceFile?.getVariableDeclaration(category.importName);
  const init = decl?.getInitializer();
  const callee =
    init && Node.isCallExpression(init) ? getCalleeName(init) : undefined;
  if (!sourceFile || !decl || !CATEGORY_FACTORIES.has(callee ?? "")) {
    return undefined;
  }
  return { sourceFile, decl };
}

/**
 * The refusal of a patch that pins the category `ref` in the footer while it
 * is not a top-level section once patched. `written` is what the patch
 * changes from what the file reads, so echoing a listing back is never
 * refused; a patch that turns the section into a category is refused for
 * any footer it asks for, since the switch drops it.
 */
function placementRefusal(
  patch: Partial<EditableCategoryMeta>,
  written: Partial<EditableCategoryMeta>,
  pinnable: boolean,
  ref: string,
): OpResult<{ ref: CategoryRef }> | undefined {
  const asked = patch.section === false ? patch.placement : written.placement;
  return asked === "footer" && !pinnable
    ? invalidConfig<{ ref: CategoryRef }>(
        `placement "footer" pins a section at the top of the sidebar, and "${ref}" is not one: pass section: true with it, or leave placement out`,
      )
    : undefined;
}

export function configureCategory(
  ref: string,
  patch: Partial<EditableCategoryMeta>,
): OpResult<{ ref: CategoryRef }> {
  const category = findCategoryRecord(ref);
  if (!category) {
    return notFound(ref);
  }
  const opened = openCategoryDeclaration(category);
  if (!opened) {
    return unsupported("category is built-in or not editable from source");
  }
  const init = opened.decl.getInitializer();
  const call = init && Node.isCallExpression(init) ? init : undefined;
  const optionsArg = call?.getArguments()[1];
  if (!call || !optionsArg || !Node.isObjectLiteralExpression(optionsArg)) {
    return unsupported("category options are not a plain object literal");
  }
  const { parent, section, ...scalar } = patch;
  if (parent !== undefined && parent !== category.parentRef) {
    return unsupported("changing a category's parent is not supported in v1");
  }
  const switched = section === category.section ? undefined : section;
  const target =
    switched === undefined ? { ref } : switchedRef(category, call, switched);
  if ("ok" in target) {
    return target;
  }
  const written = optionsPatch(optionsArg, scalar, category.id);
  const misplaced = placementRefusal(
    patch,
    written,
    switched ?? isTopLevelSection(category),
    ref,
  );
  if (misplaced) {
    return misplaced;
  }
  const transaction = new Transaction(opened.sourceFile.getProject());
  transaction.track(opened.sourceFile);
  const { ctx, imports } = createImportCollector({
    resolveRef: resourceRefResolver(),
  });
  try {
    pruningOrphans(opened.sourceFile, () => {
      applyPatch(optionsArg, written, false, ctx);
      if (switched !== undefined) {
        switchSection(
          { sourceFile: opened.sourceFile, call, options: optionsArg },
          switched,
        );
      }
    });
    if (switched !== undefined) {
      reflowImportOf(opened.sourceFile, DMS_PAGE_MODULE);
    }
  } catch (error) {
    transaction.rollback();
    if (error instanceof InvalidValueError) {
      return invalidValue(error);
    }
    throw error;
  }
  for (const importRef of imports) {
    applyImportRef(opened.sourceFile, importRef);
  }
  return commit(transaction, { ref: target.ref });
}

/**
 * Delete a category that no page or child category uses. A file left holding
 * only imports is removed along with its barrel import, which would otherwise
 * collide with a later `CreateCategory` of the same name.
 */
export function deleteCategory(ref: string): OpResult {
  const category = findCategoryRecord(ref);
  if (!category) {
    return notFound(ref);
  }
  const blockedBy = [
    ...listPageRecords()
      .filter(
        (page) =>
          page.categoryRef === ref || page.categoryRef.startsWith(`${ref}.`),
      )
      .map((page) => page.ref),
    ...listCategoryRecords()
      .filter((child) => child.parentRef === ref)
      .map((child) => child.ref),
  ];
  if (blockedBy.length > 0) {
    return { ok: false, error: { code: "referential_integrity", blockedBy } };
  }
  const opened = openCategoryDeclaration(category);
  if (!opened) {
    return unsupported("category is built-in or not editable from source");
  }
  const project = opened.sourceFile.getProject();
  const transaction = new Transaction(project);
  transaction.track(opened.sourceFile);
  pruningOrphans(opened.sourceFile, () => opened.decl.remove());
  if (holdsOnlyImports(opened.sourceFile)) {
    for (const importer of findImporters(
      project,
      opened.sourceFile.getFilePath(),
    )) {
      transaction.track(importer.getSourceFile());
      importer.remove();
    }
    transaction.trackDelete(opened.sourceFile);
  }
  return commit(transaction, undefined);
}
