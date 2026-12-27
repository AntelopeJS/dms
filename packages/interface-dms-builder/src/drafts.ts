import { InterfaceFunction } from "@antelopejs/interface-core";
import type { BlockPath, PageRef } from "./addressing";
import type { AddQueryInput, QueryPreview } from "./queries";
import type { ResourceRef } from "./resources";
import type { MutationOpts, OpResult } from "./results";
import type { EditablePageMeta } from "./structure";
import type { ConfigObject } from "./values";

/**
 * A block as the caller wants it written. The whole tree is declarative: what
 * the draft describes is what the page file ends up holding.
 */
export interface BlockDraft {
  /** Static key (top-level) or `.child()` id (nested). Must be an identifier. */
  name: string;
  /**
   * A catalog type; informational and checked against source when preserved.
   * Required without `preserve`.
   */
  type?: string;
  /**
   * Understood options only. Omit locked options; the server retains their source.
   * A preserved block takes none.
   */
  config?: ConfigObject;
  /** Read-only UI hints. The server derives option locks from its own source. */
  lockedOptions?: Record<string, string>;
  /** The container slot the block fills; read for a nested block only. */
  slot?: string;
  /** Child metadata emitted with `slot`, e.g. `{ colSpan: 2 }`. */
  meta?: ConfigObject;
  /** Required for a controller-leading block type such as `TableView`. */
  controller?: ResourceRef;
  /** Preserved parents may include their unchanged, recursively preserved children. */
  children?: BlockDraft[];
  /**
   * Write the block back exactly as it stands on disk, identified by its name
   * among its siblings. This is how an opaque block — a `CustomComponent`, a
   * computed expression, anything the builder can read but not rewrite —
   * survives a whole-tree write. A `preserve` block whose name no longer
   * matches anything fails validation. Partially editable blocks keep their
   * source path, type, controller and child placement; they cannot be copied.
   */
  preserve?: boolean;
}

/** A page as the caller wants it written. */
export interface PageDraft {
  /**
   * Metadata to patch alongside the blocks; omit to leave it alone. A `category`
   * here is `unsupported`: `ConfigurePage` moves a page.
   */
  page?: Partial<EditablePageMeta>;
  /** Every top-level block of the page, in page order. */
  blocks: BlockDraft[];
  /**
   * The queries the page should serve, written in the same transaction as the
   * blocks — a block and the data it reads are one edit.
   *
   * Omit to leave the page's queries untouched. An empty array is not the same
   * thing: it says the page should serve none, and removes the generated ones.
   * A query a human has taken over is never rewritten or removed; it comes back
   * as a warning instead.
   *
   * A query left out that a block of the page still reads is kept, with a
   * `query_kept` warning. Two queries of one name are `invalid_config`.
   */
  queries?: AddQueryInput[];
}

/** A component tree in the shape the DMS frontend consumes. */
export type ComponentPreview = {
  componentName: string;
  options?: ConfigObject;
  children?: ComponentPreviewChild[];
};

/**
 * A block nested in a `ComponentPreview`: its `.child()` id and slot, with its
 * child metadata such as `colSpan` as keys beside them.
 */
export type ComponentPreviewChild = {
  id: string;
  slot?: string;
  component: ComponentPreview;
  [key: string]: ConfigObject[string];
};

/** The preview of a page draft, keyed by top-level block name. */
export interface PageLayoutPreview {
  /** A block of `degraded` is a placeholder here, which names the reason. */
  components: Record<string, ComponentPreview>;
  /**
   * Blocks the preview could not build faithfully — an unresolved `$ref` or
   * `$expr`, a factory that threw. Render the last known-good layout for those
   * rather than trusting this one.
   *
   * A preserved block, a block with locked options and one of an unknown type
   * are here too, and so is a controller-leading block with no `controller`, or
   * with one whose DataAPI class the running app has not loaded. A resource
   * created a moment ago is loaded once the app reloads.
   */
  degraded: BlockPath[];
}

/**
 * Write a page's whole block tree in one transaction: one typecheck, one write,
 * one `changes` list. The declarative counterpart of the per-block operations,
 * meant for an editor holding a draft of the page rather than replaying edits.
 *
 * Blocks absent from the draft are removed; static members that are not blocks
 * are left alone. A block that stays at the same path keeps its comments, except
 * those on an option, a list element or a child that goes. Pass
 * `expectedVersion` to make the write conditional.
 *
 * The blocks are checked first: one `invalid_config` lists every problem found,
 * each with a pointer into the draft such as `/blocks/2/children/0/type`.
 * `$expr` is refused anywhere in the draft. The `version` answered is the next
 * `expectedVersion`.
 *
 * A block the draft adds or changes to write to a table mapped from a
 * connection with `read` access is `invalid_config`, as in `AddBlock`.
 */
export const SetPageBlocks =
  InterfaceFunction<
    (
      page: PageRef,
      draft: PageDraft,
      opts?: MutationOpts,
    ) => Promise<OpResult<{ version: string }>>
  >();

/**
 * Serialize a draft the way the runtime would, without writing anything. The
 * factories are the real ones, so the result is what the page would render.
 * Nothing is typechecked and nothing reaches disk. A preview that succeeds can
 * still fail to compile when it is written.
 */
export const PreviewLayout =
  InterfaceFunction<
    (page: PageRef, draft: PageDraft) => Promise<OpResult<PageLayoutPreview>>
  >();

/**
 * Run a query that has not been written, and answer what its route would.
 *
 * The other half of previewing a draft: `PreviewLayout` says what the page will
 * look like, this says what its blocks will be showing. Read-only, and limited to
 * a page of points — a preview that returned a million rows would be answering a
 * different question. It stops at 500 points and sets `truncated`.
 *
 * Every failure is answered, never thrown: `not_found` for an unknown resource,
 * `invalid_config` for an unknown template, invalid parameters or a per-tenant
 * resource with no `tenant`, `unsupported` when the resource's schema is not
 * registered or the database refuses the query.
 */
export const PreviewQuery =
  InterfaceFunction<
    (request: QueryPreviewRequest) => Promise<OpResult<QueryPreview>>
  >();

/** What to run, and what the route would have been handed. */
export interface QueryPreviewRequest {
  /** Its `params` are validated as `AddQuery` validates them; `name` and `endpoint` are not read. */
  query: AddQueryInput;
  /**
   * Values the route would receive, by the name it exposes them under. A bound
   * value missing here is `unsupported`. A query that sets `compare` also reads
   * `compareFrom` and `compareTo`, and compares only when both are sent.
   */
  args?: ConfigObject;
  /**
   * The tenant whose rows to read. A resource in a per-tenant schema needs it,
   * else `invalid_config`. Not read for a resource in any other schema.
   */
  tenant?: string;
}
