/**
 * A page's blocks and their queries are staged one after the other into a single
 * transaction, then the project is typechecked once and written, or nothing is.
 * Staging never throws away a refusal: the remaining blocks are still checked,
 * so one answer lists every block that needs fixing.
 *
 * @packageDocumentation
 */

import type {
  AddBlockInput,
  AddQueryInput,
  BlockPath,
  BlockWriteOpts,
  BuilderError,
  ComposeBlock,
  ComposedBlock,
  ComposePageData,
  ComposePageInput,
  ComposePreviewBlock,
  CreatePageInput,
  MutationOpts,
  OpResult,
  OpWarning,
  QueryResponseBody,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import type { ClassDeclaration, SourceFile } from "ts-morph";
import { blockStatics } from "./block-statics";
import { resolveBlockTarget } from "./block-target";
import { errorText } from "./map-resources-pages";
import {
  blockNameIssue,
  checkVersion,
  commit,
  isError,
  openPage,
  stageBlock,
} from "./ops";
import { moduleOfFile } from "./modules";
import {
  declaringModule,
  pageDescriptionWarnings,
  stagePage,
} from "./ops-blocks";
import { parseBlockPath } from "./paths";
import { runQueryPreview } from "./query-preview";
import { blockWriteIssues } from "./block-write-checks";
import { findResourceRecord } from "./resource-index";
import { findCategoryRecord } from "./source-index";
import { stageQuery } from "./query-ops-emit";
import { literalString } from "./constant-value";
import { isPlainObject } from "./plain-object";
import { findPageClass, openWritableProject, Transaction } from "./writable";

const DEFAULT_ROUTE_KEY = "fetchUrl";

function invalid<T = never>(issues: ValidationIssue[]): OpResult<T> {
  return { ok: false, error: { code: "invalid_config", issues } };
}

/** One block of the input with the JSON pointer that names it. */
interface Entry {
  pointer: string;
  block: ComposeBlock;
}

function walk(
  blocks: ComposeBlock[],
  pointer: string,
  out: Entry[] = [],
): Entry[] {
  blocks.forEach((block, index) => {
    const at = `${pointer}/${index}`;
    out.push({ pointer: at, block });
    walk(block.children ?? [], `${at}/children`, out);
  });
  return out;
}

/** The query a block carries, as AddQuery takes it. */
function queryInput(block: ComposeBlock): AddQueryInput | undefined {
  const query = block.query;
  if (!query) {
    return undefined;
  }
  const { into: _into, args: _args, name, ...rest } = query;
  return { ...rest, name: name ?? block.name };
}

/** Everything wrong with the input that needs no project to find out. */
function structureIssues(input: ComposePageInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if ((input.page === undefined) === (input.create === undefined)) {
    issues.push({
      pointer: "/page",
      message: "name exactly one of `page` (an existing page) and `create`",
    });
  }
  if (input.create && (input.parent || input.placement)) {
    issues.push({
      pointer: "/create",
      message: "a page being created has no blocks to place the new ones among",
    });
  }
  if (input.placement?.before && input.placement.after) {
    issues.push({
      pointer: "/placement",
      message: "give `before` or `after`, not both",
    });
  }
  if (input.blocks.length === 0) {
    issues.push({ pointer: "/blocks", message: "no blocks to add" });
  }
  const queries = new Map<string, string>();
  const siblings = (
    blocks: ComposeBlock[],
    pointer: string,
    topLevel: boolean,
  ) => {
    const names = new Set<string>();
    blocks.forEach((block, index) => {
      const at = `${pointer}/${index}`;
      const misnamed = blockNameIssue(block.name, `${at}/name`, topLevel);
      if (misnamed) {
        issues.push(misnamed);
      } else if (names.has(block.name)) {
        issues.push({
          pointer: `${at}/name`,
          message: `the name ${block.name} is used twice among the same siblings`,
        });
      }
      names.add(block.name);
      checkQueryName(block, at);
      siblings(block.children ?? [], `${at}/children`, false);
    });
  };
  const checkQueryName = (block: ComposeBlock, at: string) => {
    if (!block.query) {
      return;
    }
    const name = block.query.name ?? block.name;
    const first = queries.get(name);
    if (first) {
      issues.push({
        pointer: `${at}/query/name`,
        message: `the query name ${name} is already used by ${first}; give each query its own name`,
      });
    }
    queries.set(name, at);
    const key = block.query.into ?? DEFAULT_ROUTE_KEY;
    if (block.config && Object.hasOwn(block.config, key)) {
      issues.push({
        pointer: `${at}/config/${key}`,
        message: `the route of the block's query is written to "${key}"; remove it from \`config\` or point \`query.into\` elsewhere`,
      });
    }
  };
  siblings(input.blocks, "/blocks", !input.parent);
  return issues;
}

/** A refusal of one staged operation as issues addressed inside the input. */
function refusalIssues(
  error: BuilderError,
  pointer: string,
  subpath: (sub: string) => string,
): ValidationIssue[] {
  if (error.code === "invalid_config") {
    return error.issues.map((issue) => ({
      pointer: issue.pointer ? `${pointer}${subpath(issue.pointer)}` : pointer,
      message: issue.message,
    }));
  }
  return [{ pointer, message: errorText(error) }];
}

const inConfig = (sub: string) => `/config${sub}`;

/** The parts of a query beside its parameters that AddQuery points a refusal at. */
const QUERY_PARTS = new Set(["name", "template", "endpoint", "compare"]);

/** Where a refusal of `query` sits in the block: AddQuery points at a part and at a parameter alike, by its name. */
function inQuery(query: AddQueryInput) {
  return (sub: string) => {
    const name = sub.slice(1);
    return QUERY_PARTS.has(name) && !Object.hasOwn(query.params ?? {}, name)
      ? `/query${sub}`
      : `/query/params${sub}`;
  };
}

interface Target {
  page: string;
  sourceFile: SourceFile;
  cls: ClassDeclaration;
  transaction: Transaction;
}

/** The names of the blocks already sitting where the new ones go. */
function siblingNames(
  target: Target,
  parent: BlockPath | undefined,
): string[] | OpResult<never> {
  if (!parent) {
    return blockStatics(target.cls).map((prop) => prop.getName());
  }
  const parsed = parseBlockPath(parent);
  const resolved = parsed && resolveBlockTarget(target.cls, parsed.segments);
  if (!resolved?.ok || !resolved.target.editable) {
    return invalid([
      { pointer: "/parent", message: `${parent} is not an editable container` },
    ]);
  }
  return resolved.target.childCalls.map(
    (call) => literalString(call.getArguments()[0]) ?? "",
  );
}

/** Where the first new block goes: next to the block named, else at the end. */
function startIndex(
  target: Target,
  input: ComposePageInput,
): { index: number | undefined } | OpResult<never> {
  const anchor = input.placement?.before ?? input.placement?.after;
  if (anchor === undefined) {
    return { index: undefined };
  }
  const names = siblingNames(target, input.parent);
  if (!Array.isArray(names)) {
    return names;
  }
  const at = names.indexOf(anchor);
  if (at < 0) {
    return invalid([
      {
        pointer: input.placement?.before
          ? "/placement/before"
          : "/placement/after",
        message: `there is no block named ${anchor} among the siblings (${names.join(", ")})`,
      },
    ]);
  }
  return { index: input.placement?.before ? at : at + 1 };
}

interface Staging {
  target: Target;
  /** Whether the blocks are written for an agent, and so judged on the requests they send. */
  agent: boolean;
  issues: ValidationIssue[];
  warnings: OpWarning[];
  added: ComposedBlock[];
}

function stageEntry(
  staging: Staging,
  entry: Entry,
  parent: BlockPath | undefined,
  index: number | undefined,
): void {
  const { block, pointer } = entry;
  const { target } = staging;
  let route: string | undefined;
  let queryRef: string | undefined;
  const query = queryInput(block);
  if (query) {
    const staged = stageQuery(
      target.page,
      target.sourceFile,
      target.cls,
      query,
      target.transaction,
    );
    if (!staged.ok) {
      staging.issues.push(
        ...refusalIssues(staged.error, pointer, inQuery(query)),
      );
      return;
    }
    route = staged.data.route;
    queryRef = staged.data.query;
    staging.warnings.push(...(staged.warnings ?? []));
  }
  const config = { ...block.config };
  if (route !== undefined) {
    config[block.query?.into ?? DEFAULT_ROUTE_KEY] = route;
  }
  if (staging.agent) {
    staging.issues.push(
      ...blockWriteIssues(block, config, { kind: "new" }, `${pointer}/config`),
    );
  }
  const add: AddBlockInput = {
    page: target.page,
    name: block.name,
    type: block.type,
    config,
    parent,
    index,
    slot: block.slot,
    meta: block.meta,
    controller: block.controller,
  };
  const staged = stageBlock(
    target.sourceFile,
    target.cls,
    add,
    target.transaction,
  );
  if ("ok" in staged) {
    if (!staged.ok) {
      staging.issues.push(...refusalIssues(staged.error, pointer, inConfig));
    }
    return;
  }
  staging.warnings.push(...staged.warnings);
  staging.added.push({
    pointer,
    path: staged.path,
    query: queryRef,
    route,
  });
  (block.children ?? []).forEach((child, at) => {
    stageEntry(
      staging,
      { block: child, pointer: `${pointer}/children/${at}` },
      staged.path,
      undefined,
    );
  });
}

/**
 * The module a page created with no `module` goes into: the one that declares
 * its category (or, for a module's root, registers it) and every resource its
 * blocks read, when that is one module.
 * Elsewhere its imports would reach into another module's sources.
 */
function owningModule(
  create: CreatePageInput,
  blocks: ComposeBlock[],
): string | undefined {
  const files = walk(blocks, "/blocks").flatMap(({ block }) =>
    [block.query?.resource, block.controller].flatMap((ref) =>
      ref ? (findResourceRecord(ref)?.databaseFile ?? []) : [],
    ),
  );
  const category = findCategoryRecord(create.category);
  if (category?.importModule?.endsWith(".ts")) {
    files.push(category.importModule);
  } else if (category?.registeredIn && declaringModule(category)) {
    files.push(category.registeredIn);
  }
  const owners = new Set(files.map((file) => moduleOfFile(file)));
  const [owner] = owners;
  return owners.size === 1 && owner && !owner.isProject ? owner.id : undefined;
}

function openTarget(
  input: ComposePageInput,
  opts: MutationOpts | undefined,
): Target | OpResult<never> {
  if (input.create) {
    const transaction = new Transaction(openWritableProject());
    const module =
      input.create.module ?? owningModule(input.create, input.blocks);
    const staged = stagePage({ ...input.create, module }, transaction);
    if ("ok" in staged) {
      return staged.ok
        ? { ok: false, error: { code: "not_found", ref: input.create.name } }
        : staged;
    }
    const cls = findPageClass(staged.sourceFile, input.create.name);
    if (!cls) {
      transaction.rollback();
      return {
        ok: false,
        error: { code: "not_found", ref: staged.ref },
      };
    }
    return {
      page: staged.ref,
      sourceFile: staged.sourceFile,
      cls,
      transaction,
    };
  }
  const page = input.page ?? "";
  const context = openPage(page);
  if (isError(context)) {
    return context;
  }
  const stale = checkVersion(context.sourceFile, opts);
  if (stale) {
    return stale;
  }
  const cls = findPageClass(context.sourceFile, context.page.id);
  if (!cls) {
    return { ok: false, error: { code: "not_found", ref: page } };
  }
  const transaction = new Transaction(context.sourceFile.getProject());
  transaction.track(context.sourceFile);
  return { page, sourceFile: context.sourceFile, cls, transaction };
}

function write(
  input: ComposePageInput,
  opts: BlockWriteOpts | undefined,
): OpResult<ComposePageData> {
  const target = openTarget(input, opts);
  if ("ok" in target) {
    return target;
  }
  const staging: Staging = {
    target,
    agent: opts?.agent === true,
    issues: [],
    warnings: input.create ? pageDescriptionWarnings(input.create) : [],
    added: [],
  };
  try {
    const start = startIndex(target, input);
    if ("ok" in start) {
      target.transaction.rollback();
      return start;
    }
    input.blocks.forEach((block, at) => {
      stageEntry(
        staging,
        { block, pointer: `/blocks/${at}` },
        input.parent,
        start.index === undefined ? undefined : start.index + at,
      );
    });
  } catch (error) {
    target.transaction.rollback();
    throw error;
  }
  if (staging.issues.length > 0) {
    target.transaction.rollback();
    return invalid(staging.issues);
  }
  return commit(
    target.transaction,
    {
      page: target.page,
      written: true,
      blocks: staging.added,
      previews: [],
    },
    staging.warnings,
  );
}

/** Whether a previewed answer would render as an empty or all-zero block. */
export function answerStatus(body: QueryResponseBody): "ok" | "empty" | "zero" {
  if (!isPlainObject(body)) {
    return "zero";
  }
  const { series, items, value } = body;
  if (Array.isArray(items)) {
    if (items.length === 0) {
      return "empty";
    }
    return items.every((item) => !(isPlainObject(item) && item.value))
      ? "zero"
      : "ok";
  }
  if (Array.isArray(series)) {
    const points = series.flatMap((entry): unknown[] =>
      isPlainObject(entry) && Array.isArray(entry.data) ? entry.data : [entry],
    );
    if (points.length === 0) {
      return "empty";
    }
    return points.every((point) => !(isPlainObject(point) ? point.y : point))
      ? "zero"
      : "ok";
  }
  return value === undefined || value === null || value === 0 ? "zero" : "ok";
}

async function preview(
  input: ComposePageInput,
): Promise<OpResult<ComposePageData>> {
  const issues = structureIssues(input);
  if (issues.length > 0) {
    return invalid(issues);
  }
  const entries = walk(input.blocks, "/blocks").flatMap((entry) => {
    const query = queryInput(entry.block);
    return query ? [{ ...entry, query }] : [];
  });
  const previews = await Promise.all(
    entries.map(
      async ({ block, pointer, query }): Promise<ComposePreviewBlock> => {
        const result = await runQueryPreview({
          query,
          args: { ...input.args, ...block.query?.args },
          tenant: input.tenant,
        });
        if (!result.ok) {
          const issuesOf = refusalIssues(result.error, pointer, inQuery(query));
          return {
            pointer,
            block: block.name,
            status: "error",
            error: issuesOf
              .map((issue) => `${issue.pointer}: ${issue.message}`)
              .join("; "),
          };
        }
        return {
          pointer,
          block: block.name,
          status: answerStatus(result.data.body),
          preview: result.data,
        };
      },
    ),
  );
  return {
    ok: true,
    data: {
      page: input.page ?? input.create?.name ?? "",
      written: false,
      blocks: [],
      previews,
    },
    changes: [],
  };
}

export async function composePage(
  input: ComposePageInput,
  opts?: BlockWriteOpts,
): Promise<OpResult<ComposePageData>> {
  if (input.preview) {
    return preview(input);
  }
  const issues = structureIssues(input);
  if (issues.length > 0) {
    return invalid(issues);
  }
  return write(input, opts);
}
