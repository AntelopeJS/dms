import { mappedConnectionOfFile } from "./mapped-modules";
import { isModuleEntry } from "./modules";
import fs from "node:fs";
import path from "node:path";
import type {
  DeleteResourceOpts,
  FieldAspectsPatch,
  FieldSpec,
  MutationOpts,
  OpResult,
  OpWarning,
  ResourceFieldStructure,
} from "@antelopejs/interface-dms-builder";
import {
  Node,
  type Project,
  type PropertyDeclaration,
  type SourceFile,
} from "ts-morph";
import { applyImportRef } from "./emit";
import {
  patchedPresentation,
  badgeToneRefusal,
  presentationRefusal,
} from "./column-presentation";
import { dropResourceData } from "./resource-data";
import {
  findResourceRecord,
  listResourceRecords,
  type ResourceRecord,
  resourceRefResolver,
} from "./resource-index";
import {
  ASPECT_COLUMN_OPTIONS,
  indexedFieldNames,
  readDataApiFieldAspects,
  tableFieldDeclarations,
} from "./resource-structure";
import {
  createImportCollector,
  type EmitContext,
  UnknownDataTypeError,
  UnknownReferenceError,
} from "./value";
import { keepFieldComments } from "./kept-comments";
import { pruningOrphans } from "./options-patch";
import { findImporters, Transaction } from "./writable";
import {
  commit,
  duplicate,
  invalidConfig,
  invalidDataType,
  notFound,
} from "./ops";
import {
  type OpenResource,
  openResource,
  parseFieldPath,
  refError,
  reservedFieldError,
} from "./resource-ops";
import {
  dataApiFieldText,
  decoratorImport,
  tableFieldText,
} from "./resource-emit-types";
import { type DecoratorSymbol, withDefaultIndex } from "./resource-emit";
import { checkVersion, mappedRefusal } from "./resource-guards";

/**
 * The other resources whose code imports this one -- a relation field pointing
 * at it, typically. Deleting it would break their code and leave their rows
 * holding ids of rows that no longer exist, so the delete waits on them.
 */
function referencingResources(
  project: Project,
  record: ResourceRecord,
): string[] {
  const importing = new Set<string>(
    [record.databaseFile, record.dataApiFile, record.indexFile].flatMap(
      (target) =>
        findImporters(project, target).map((importer) =>
          importer.getSourceFile().getFilePath(),
        ),
    ),
  );
  return listResourceRecords()
    .filter(
      (other) =>
        other.ref !== record.ref &&
        (importing.has(other.databaseFile) || importing.has(other.dataApiFile)),
    )
    .map((other) => other.ref);
}

/**
 * Takes the resource's two files out of the index file beside them. An index left with nothing
 * goes with every import of it, unless it is its module's entry.
 */
function unlinkFromIndex(
  transaction: Transaction,
  { project, databaseFile, dataApiFile }: OpenResource,
): void {
  const indexFile = databaseFile
    .getDirectory()
    .getSourceFile((file) => file.getBaseName() === "index.ts");
  if (!indexFile) {
    return;
  }
  const indexPath = indexFile.getFilePath();
  const indexImporters = findImporters(project, indexPath);
  transaction.track(indexFile);
  for (const target of [databaseFile, dataApiFile]) {
    for (const importer of findImporters(project, target.getFilePath())) {
      if (importer.getSourceFile() === indexFile) {
        importer.remove();
      }
    }
  }
  if (indexFile.getStatements().length > 0 || isModuleEntry(indexPath)) {
    return;
  }
  for (const importer of indexImporters) {
    transaction.track(importer.getSourceFile());
    importer.remove();
  }
  transaction.trackDelete(indexFile);
}

export async function deleteResource(
  ref: string,
  opts?: DeleteResourceOpts,
): Promise<OpResult> {
  const record = findResourceRecord(ref);
  if (!record) {
    return notFound(ref);
  }
  const opened = openResource(record);
  if (!opened) {
    return notFound(ref);
  }
  const stale = checkVersion(
    ref,
    opened.databaseFile,
    opened.dataApiFile,
    opts,
  );
  if (stale) {
    return stale;
  }
  const blockedBy = referencingResources(opened.project, record);
  if (blockedBy.length > 0) {
    return { ok: false, error: { code: "referential_integrity", blockedBy } };
  }
  const transaction = new Transaction(opened.project);
  unlinkFromIndex(transaction, opened);
  transaction.trackDelete(opened.databaseFile);
  transaction.trackDelete(opened.dataApiFile);
  const mapped = mappedConnectionOfFile(record.databaseFile);
  const result = commit(transaction, undefined);
  if (!result.ok) {
    return result;
  }
  removeEmptyDir(path.dirname(record.databaseFile));
  if (mapped) {
    return {
      ...result,
      warnings: [
        ...(result.warnings ?? []),
        {
          code: "data_kept",
          message: `the rows of "${ref}" belong to the "${mapped}" database and were left in place`,
        },
      ],
    };
  }
  if (opts?.keepData) {
    return result;
  }
  const failure = record.tableNameGuessed
    ? "the builder cannot read the name its file gives the table"
    : await dropResourceData(record.schema, record.tableName);
  if (!failure) {
    return result;
  }
  return {
    ...result,
    warnings: [
      ...(result.warnings ?? []),
      {
        code: "data_not_dropped",
        message: `could not delete table data for "${ref}" (${failure}); it may retain stale documents`,
      },
    ],
  };
}

function removeEmptyDir(dir: string): void {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

function applyFieldImports(
  sourceFile: SourceFile,
  symbols: DecoratorSymbol[],
): void {
  for (const symbol of symbols) {
    applyImportRef(sourceFile, decoratorImport(symbol));
  }
}

/** A field's table and Data API text, the decorators each needs, and the emit warnings. */
interface FieldText {
  table: string;
  tableSymbols: DecoratorSymbol[];
  api: string;
  apiSymbols: DecoratorSymbol[];
  warnings: OpWarning[];
}

function buildFieldText(spec: FieldSpec, ctx: EmitContext): FieldText {
  const table = tableFieldText(spec);
  const api = dataApiFieldText(spec, ctx);
  return {
    table: table.text.trim(),
    tableSymbols: table.symbols,
    api: api.text.trim(),
    apiSymbols: api.symbols,
    warnings: table.warnings,
  };
}

export function addField(
  ref: string,
  spec: FieldSpec,
  opts?: MutationOpts,
): OpResult<{ path: string }> {
  const reserved = reservedFieldError(spec.name);
  if (reserved) {
    return reserved;
  }
  const refusal =
    presentationRefusal(spec) ??
    badgeToneRefusal(spec.name, spec.dataType, spec.display);
  if (refusal) {
    return invalidConfig(refusal);
  }
  const record = findResourceRecord(ref);
  if (!record) {
    return notFound<{ path: string }>(ref);
  }
  const mapped = mappedRefusal(record.databaseFile);
  if (mapped) {
    return mapped;
  }
  const opened = openResource(record);
  if (!opened) {
    return notFound<{ path: string }>(ref);
  }
  const stale = checkVersion(
    ref,
    opened.databaseFile,
    opened.dataApiFile,
    opts,
  );
  if (stale) {
    return stale;
  }
  if (
    opened.dataApiClass.getProperty(spec.name) ||
    opened.tableClass.getProperty(spec.name)
  ) {
    return duplicate<{ path: string }>(spec.name, "resource");
  }
  const { ctx, imports } = createImportCollector({
    resolveRef: resourceRefResolver(),
  });
  let built: ReturnType<typeof buildFieldText>;
  try {
    built = buildFieldText(withDefaultIndex(spec), ctx);
  } catch (error) {
    if (error instanceof UnknownDataTypeError) {
      return invalidDataType<{ path: string }>(error);
    }
    if (error instanceof UnknownReferenceError) {
      return refError(error);
    }
    throw error;
  }
  const transaction = new Transaction(opened.project);
  transaction.track(opened.databaseFile);
  transaction.track(opened.dataApiFile);
  opened.tableClass.addMember(built.table);
  opened.dataApiClass.addMember(built.api);
  applyFieldImports(opened.databaseFile, built.tableSymbols);
  applyFieldImports(opened.dataApiFile, built.apiSymbols);
  for (const importRef of imports) {
    applyImportRef(opened.dataApiFile, importRef);
  }
  return commit(transaction, { path: `${ref}#${spec.name}` }, built.warnings);
}

/**
 * Walks a field path down to the two property declarations that back it -- one
 * on the data API class, one on the table class -- and the aspects currently
 * written there. Refuses a path that does not parse, a resource or field that
 * is gone, a stale version, or a field whose declaration was hand-edited past
 * what the builder can describe.
 */
function locateField(fieldPath: string, opts: MutationOpts | undefined) {
  const parsed = parseFieldPath(fieldPath);
  if (!parsed) {
    return notFound(fieldPath);
  }
  const record = findResourceRecord(parsed.ref);
  if (!record) {
    return notFound(fieldPath);
  }
  const opened = openResource(record);
  if (!opened) {
    return notFound(fieldPath);
  }
  const stale = checkVersion(
    parsed.ref,
    opened.databaseFile,
    opened.dataApiFile,
    opts,
  );
  if (stale) {
    return stale;
  }
  const dataApiProp = opened.dataApiClass.getProperty(parsed.field);
  const tableProp = opened.tableClass.getProperty(parsed.field);
  if (
    !dataApiProp ||
    !tableProp ||
    !Node.isPropertyDeclaration(dataApiProp) ||
    !Node.isPropertyDeclaration(tableProp)
  ) {
    return notFound(fieldPath);
  }
  const current = readDataApiFieldAspects(
    dataApiProp,
    indexedFieldNames(opened.tableClass),
    tableFieldDeclarations(opened.tableClass),
  );
  if (current.opaque || !current.dataType) {
    return {
      ok: false as const,
      error: { code: "opaque_target" as const, path: fieldPath },
    };
  }
  return {
    parsed,
    opened,
    dataApiProp,
    tableProp,
    current,
    dataType: current.dataType,
  };
}

/**
 * The field as it will be written: each aspect from the patch, else the one
 * currently declared. The column keeps how it is declared unless the DataType
 * itself changes, and options the builder has no aspect for are carried over
 * untouched, so a patch is never what drops a field's `defaultValue`.
 */
function withKeptMoneyUnit(
  patched: FieldSpec["dataType"],
  current: FieldSpec["dataType"],
): FieldSpec["dataType"] {
  const unit = current.$dataType === "price" ? current.config?.unit : undefined;
  if (
    patched.$dataType !== "price" ||
    patched.config?.unit !== undefined ||
    unit === undefined
  ) {
    return patched;
  }
  return { ...patched, config: { ...patched.config, unit } };
}

/** The aspects that `@Column` writes under another name. */
const COLUMN_OPTION_OF: ReadonlyMap<string, string> = new Map([
  ["label", "name"],
]);

/**
 * The `@Column` options kept as they are written: the ones the patch sends, or
 * else the current ones. Code that holds the name, the filter or the order
 * stays until the patch sends that aspect.
 */
function mergedExtras(
  patch: FieldAspectsPatch,
  current: ResourceFieldStructure,
): FieldSpec["columnExtras"] {
  const sent = new Set(
    Object.entries(patch)
      .filter(([, value]) => value !== undefined)
      .map(([aspect]) => COLUMN_OPTION_OF.get(aspect) ?? aspect),
  );
  const kept = Object.entries(current.columnExtras ?? {}).filter(
    ([option]) =>
      !sent.has(option) &&
      (patch.columnExtras === undefined || ASPECT_COLUMN_OPTIONS.has(option)),
  );
  return { ...Object.fromEntries(kept), ...patch.columnExtras };
}

function mergeFieldAspects(
  located: Extract<ReturnType<typeof locateField>, { opened: unknown }>,
  patch: FieldAspectsPatch,
): FieldSpec {
  const { parsed, current, dataType } = located;
  return {
    name: parsed.field,
    dataType: patch.dataType
      ? withKeptMoneyUnit(patch.dataType, dataType)
      : dataType,
    label: patch.label ?? current.label,
    listable: patch.listable ?? current.listable,
    selectable: patch.selectable ?? current.selectable,
    searchable: patch.searchable ?? current.searchable,
    sortable: patch.sortable ?? current.sortable,
    filterable: patch.filterable ?? current.filterable,
    access: patch.access ?? current.access,
    required: patch.required ?? current.required,
    indexed: patch.indexed ?? current.indexed,
    order: patch.order ?? current.order,
    exported: patch.exported ?? current.exported,
    archiveField: patch.archiveField ?? current.archiveField,
    mandatory: patch.mandatory ?? current.mandatory,
    dbField: patch.dataType ? undefined : current.dbField,
    columnExtras: mergedExtras(patch, current),
    ...patchedPresentation(patch, current),
  };
}

function rewriteField(field: PropertyDeclaration, text: string): void {
  const kept = keepFieldComments(field.getText(true), text);
  if (kept === text) {
    field.replaceWithText(text);
    return;
  }
  field
    .replaceWithText((writer) => {
      writer.queueIndentationLevel(0);
      writer.write(kept);
    })
    .formatText();
}

/**
 * Change aspects of one field on both its classes. The table is rewritten only
 * when the patch touches the column's type or index: the table declares nothing
 * else, and reformatting a file the change does not affect is noise in the
 * author's diff.
 */
export function configureField(
  fieldPath: string,
  patch: FieldAspectsPatch,
  opts?: MutationOpts,
): OpResult {
  const located = locateField(fieldPath, opts);
  if (!("opened" in located)) return located;
  const refusal =
    presentationRefusal(patch) ??
    (patch.dataType && patch.display !== undefined
      ? badgeToneRefusal(located.parsed.field, patch.dataType, patch.display)
      : undefined);
  if (refusal) {
    return invalidConfig(refusal);
  }
  const { opened, dataApiProp, tableProp } = located;
  if (patch.dbField !== undefined) {
    const mapped = mappedRefusal(opened.databaseFile.getFilePath());
    if (mapped) {
      return mapped;
    }
  }
  const merged = mergeFieldAspects(located, patch);
  const { ctx, imports } = createImportCollector({
    resolveRef: resourceRefResolver(),
  });
  let built: ReturnType<typeof buildFieldText>;
  try {
    built = buildFieldText(merged, ctx);
  } catch (error) {
    if (error instanceof UnknownDataTypeError) {
      return invalidDataType(error);
    }
    if (error instanceof UnknownReferenceError) {
      return refError(error);
    }
    throw error;
  }
  const touchesTable =
    patch.dataType !== undefined || patch.indexed !== undefined;
  const transaction = new Transaction(opened.project);
  if (touchesTable) {
    transaction.track(opened.databaseFile);
    pruningOrphans(opened.databaseFile, () => {
      rewriteField(tableProp, built.table);
      applyFieldImports(opened.databaseFile, built.tableSymbols);
    });
  }
  transaction.track(opened.dataApiFile);
  pruningOrphans(opened.dataApiFile, () => {
    rewriteField(dataApiProp, built.api);
    applyFieldImports(opened.dataApiFile, built.apiSymbols);
  });
  for (const importRef of imports) {
    applyImportRef(opened.dataApiFile, importRef);
  }
  return commit(transaction, undefined, built.warnings);
}

export function removeField(fieldPath: string, opts?: MutationOpts): OpResult {
  const parsed = parseFieldPath(fieldPath);
  if (!parsed) {
    return notFound(fieldPath);
  }
  const record = findResourceRecord(parsed.ref);
  if (!record) {
    return notFound(fieldPath);
  }
  const opened = openResource(record);
  if (!opened) {
    return notFound(fieldPath);
  }
  const stale = checkVersion(
    parsed.ref,
    opened.databaseFile,
    opened.dataApiFile,
    opts,
  );
  if (stale) {
    return stale;
  }
  const dataApiProp = opened.dataApiClass.getProperty(parsed.field);
  const tableProp = opened.tableClass.getProperty(parsed.field);
  if (!dataApiProp && !tableProp) {
    return notFound(fieldPath);
  }
  const transaction = new Transaction(opened.project);
  transaction.track(opened.databaseFile);
  transaction.track(opened.dataApiFile);
  pruningOrphans(opened.dataApiFile, () => dataApiProp?.remove());
  pruningOrphans(opened.databaseFile, () => tableProp?.remove());
  return commit(transaction, undefined);
}
