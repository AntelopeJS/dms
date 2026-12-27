import { InterfaceFunction } from "@antelopejs/interface-core";
import type { PageRef } from "./addressing";
import type { ConfigSchema } from "./catalog";
import type { ResourceRef } from "./resources";
import type { MutationOpts, OpResult } from "./results";
import type { ConfigValue } from "./values";

/**
 * A query's address: `<pageRef>@<name>`, e.g. `/books@inStockCount`. The page is
 * where the route lives; the resource it reads is recorded in the query itself.
 */
export type QueryRef = string;

/**
 * The shape a query's route responds with: one number as `{ value }`, or one
 * point per group as `{ series }`, each point carrying its group as `x` and what
 * was measured as `y`. A ratio's `value` is left out where its denominator is 0
 * or one of its sides measured nothing.
 */
export type QueryOutputKind = "scalar" | "series";

/**
 * How a query's answer is arranged for the block that reads it.
 *
 * The calculation is the same either way — a measure, possibly per group. This
 * says what the route wraps it in: the points themselves, a headline figure above
 * them, that figure alone, or the points as a ranked list.
 *
 * - `series`: `{ series }`, for a bare chart.
 * - `card`: what `chartCardData` builds, for a `ChartCard`.
 * - `value`: what `kpiCardData` builds, for a `KpiCard`.
 * - `items`: what `topListData` builds, for a `TopListCard`.
 *
 * The headline figure is computed from the points, so the figure of an average
 * is the average of the group averages, not of the rows.
 */
export type QueryArrangement = "series" | "card" | "value" | "items";

/**
 * The comparison operators a filter may use. `gt`, `ge`, `lt` and `le` are
 * `invalid_config` on a `boolean` or `select` field.
 */
export type FilterOp = "eq" | "ne" | "gt" | "ge" | "lt" | "le";

/**
 * A filter value supplied per request rather than baked into the chain. It
 * becomes a parameter of the model method and a `@Parameter` on the route.
 *
 * `name` and `in` describe the *route*, not the model: the route reads the value
 * from that source, coerces it (`Number(...)` / `new Date(...)`), and passes it
 * positionally to the model method. The model method neither knows nor cares
 * where the value came from — its own parameter is named from the template, so
 * `name`/`in` here only shape the route and are recovered from it on read-back.
 * A boolean is true for the text `true` only.
 *
 * Two filters may bind one name only when they agree on its type and on `in`. In
 * a query that binds exactly two date values from the query string, a request may
 * leave out one that `gt`, `ge`, `lt` or `le` compares with, which leaves that end
 * of the period open.
 */
export type QueryParamBinding = {
  $param: {
    /** A camelCase identifier; the route exposes the value under this name. */
    name: string;
    /**
     * Where the route reads the value from; defaults to `"query"`. `"param"` is
     * a path segment: `endpoint` must declare a matching `:name`, else
     * `invalid_config`.
     */
    in?: "query" | "param";
  };
};

/**
 * A filter value: either a plain scalar baked into the chain, or a
 * {@link QueryParamBinding}. `$expr` is refused — a query's values are data.
 *
 * The alias is deliberate: it documents that a parameter value is data, never an
 * expression, which `QueryParamBinding` relies on.
 */
export type QueryParamValue = ConfigValue;

/** One conjunct of a query's `where`. Filters combine with AND. */
export type QueryFilter = {
  /** A field of the resource; one that is unknown or opaque is `invalid_config`. */
  field: string;
  op: FilterOp;
  /**
   * A plain scalar must match the field's type; a date is an ISO string. It is
   * compared with the stored value, so a price stored in minor units takes a
   * value in minor units.
   */
  value: QueryParamValue;
};

/** A query template the builder can compile into a model method. */
export interface QueryTemplateDescriptor {
  /** The template id, e.g. `"count"` | `"aggregate"`. */
  id: string;
  /** The kind of resource the template reads, which `ListQueryTemplates` filters on. */
  resourceType: "database-table";
  title: string;
  description?: string;
  output: QueryOutputKind;
  /** The template's parameter schema, in the same vocabulary as the block catalog. */
  params: ConfigSchema;
}

/** One measured group, as a route answers it and a chart reads it. */
export interface QueryPoint {
  /**
   * The group's value. The period of a date field is a number that sorts: 2026
   * for a year, 20263 for its third quarter, 202601 for a month, 20260114 for a
   * day. A week is its Monday, as days since 1970-01-01.
   */
  x: number | string;
  y: number;
}

/**
 * The body a query's route returns.
 *
 * `{ value }` for a scalar and `{ series }` for a plain grouped route; for an
 * arranged one, whatever the DMS helper built — `ChartCardData`, `KpiCardData`,
 * `TopListData`. Those types belong to `@antelopejs/interface-dms`, which this
 * package deliberately does not depend on, so the body travels as the JSON the
 * route serves it as.
 */
export type QueryResponseBody = object;

/**
 * What a draft query answers when run without being written.
 *
 * `body` is what the route would return, built by the same helper the route would
 * call, so a block can be handed it directly; `output` and `response` report it
 * the way {@link QueryStructure} reports the saved query, so a preview and the
 * page it previews cannot disagree about what they show.
 *
 * `truncated` is the one thing the route has no equivalent of: a preview stops
 * reading at some point, and a chart that silently lost its tail is worse than one
 * that says so.
 */
export interface QueryPreview {
  output: QueryOutputKind;
  /**
   * How the body is arranged, set only when a helper arranged it — the same
   * condition under which read-back reports it.
   */
  response?: QueryArrangement;
  body: QueryResponseBody;
  /** True when the preview stopped at 500 points. Always false for a scalar. */
  truncated: boolean;
}

/** Input for `AddQuery`. */
export interface AddQueryInput {
  /**
   * Query name — a camelCase identifier. Names the route method, and the model
   * method too unless one of that name already exists compiling a *different*
   * chain, in which case the model method is emitted under a free suffixed name
   * so the queries already sharing the original keep their behaviour.
   *
   * A name a member of the page's class or of the model already has is
   * `duplicate_name`. The name of a block is free: the query a block reads often
   * takes it.
   */
  name: string;
  /** The resource the query reads. */
  resource: ResourceRef;
  /** A `QueryTemplateDescriptor.id`. */
  template: string;
  /**
   * The template's parameters. A key its `params` schema does not declare is
   * `invalid_config`.
   */
  params?: Record<string, QueryParamValue>;
  /**
   * How the answer is arranged for the block reading it. Defaults to what the
   * template computes: a number for a scalar, its points for a series.
   *
   * A grouped calculation feeds a bare chart, a card with a headline figure, or
   * a ranked list without being described three times. A scalar that also
   * `compare`s is answered as a KPI card's figure and change, whatever is asked.
   * So is a `ratio`. Both read back as `response: "value"`.
   */
  response?: QueryArrangement;
  /**
   * Answer the preceding period alongside the current one, so a card can show a
   * variation. Only meaningful when the query binds a period, and for a scalar
   * or a series alike.
   *
   * It applies when the query binds exactly two date values: the start of a
   * period, with `gt` or `ge`, and its end, with `lt` or `le`. The route reads the
   * preceding period from `compareFrom` and `compareTo`, and a request without
   * both gets no comparison.
   */
  compare?: boolean;
  /**
   * The route path, relative to the page: the DMS serves it at
   * `/dms/pages<pageRef><endpoint>` (`pageRoutePath` of interface-dms). Defaults to
   * `/stats/<kebab-name>`; any path is allowed, since read-back identifies a
   * query by its shape rather than its URL. Must not collide with another route
   * on the page. Must start with `/`, else `invalid_config`.
   */
  endpoint?: string;
}

/**
 * A query as read back off disk. Read-back is purely structural: a route reads
 * as a query when its shape and the chain it calls both parse, so a hand-written
 * route matching the grammar is as editable as a generated one, and any edit
 * that keeps the chain in-grammar is simply re-read. A query that no longer
 * parses still reports `endpoint`, `resource` and `routeParams`, so the builder
 * can always see and remove what it cannot edit. `template`, `params`,
 * `response` and `compare` go missing, and so do `modelMethod` and `output` when
 * `opaqueReason` is `unparseable_route`.
 */
export interface QueryStructure {
  name: string;
  /** How the answer is arranged, when the route wraps the calculation. */
  response?: QueryArrangement;
  /** The route path relative to the page's slug, as {@link AddQueryInput.endpoint} takes it. */
  endpoint: string;
  /** The resource whose model the route is given. */
  resource?: ResourceRef;
  /**
   * The model method the route calls. Several queries may share one method, but
   * only while they want the exact same chain — see {@link AddQueryInput.name}.
   * The builder looks for a method named as the query or as a numbered fork of
   * it, so queries of different names get a method each.
   */
  modelMethod?: string;
  /** Read from what the route returns, so it holds when the chain does not parse. */
  output?: QueryOutputKind;
  /** The id of the template that accepts the chain. */
  template?: string;
  /** As `AddQueryInput.params` takes them, with the ordering a series got by default. */
  params?: Record<string, QueryParamValue>;
  /**
   * The route's declared parameters — the source of truth for a bound value's
   * `name` and `in`. `header` appears only on hand-written routes; a generated
   * one binds `$param` to `query` or `param`.
   */
  routeParams?: { name: string; in: "query" | "param" | "header" }[];
  /**
   * True when the route answers the preceding period beside the current one,
   * as {@link AddQueryInput.compare} asked it to.
   */
  compare?: boolean;
  /** True when the query could not be reversed to an editable template. */
  opaque?: boolean;
  /**
   * Set when `opaque === true`. `unparseable_route` — the GET wrapper is not the
   * recognized `return { value: await model.m(...).run() }` shape. `unparseable_chain`
   * — the model method it calls is not a chain any registered template accepts
   * (hand-written, edited out of grammar, or from a newer builder).
   */
  opaqueReason?: "unparseable_route" | "unparseable_chain";
}

/** The templates registered now. `resourceType` keeps those that read that kind of resource. */
export const ListQueryTemplates =
  InterfaceFunction<
    (resourceType?: string) => Promise<QueryTemplateDescriptor[]>
  >();

/**
 * Writes a model method and a page route that answers what it computes. It adds
 * no block. `query` is the ref that configures or removes it. `route` is the URL
 * a block fetches, such as `/dms/pages/books/stats/in-stock-count`: it answers
 * once the backend has reloaded, to a user the page's own permission lets in.
 *
 * A query is `invalid_config` when the `@antelopejs/interface-dms` the project
 * installs does not export a helper it needs, such as `kpiValueData`.
 */
export const AddQuery =
  InterfaceFunction<
    (
      page: PageRef,
      input: AddQueryInput,
      opts?: MutationOpts,
    ) => Promise<OpResult<{ query: QueryRef; route: string }>>
  >();

/**
 * Compiles a query again from what read-back reports with `patch` over it. A key
 * left out keeps its value, `params` is replaced whole, and `name` is not read.
 * An opaque query is `opaque_target`: remove it and add a new one.
 */
export const ConfigureQuery =
  InterfaceFunction<
    (
      query: QueryRef,
      patch: Partial<AddQueryInput>,
      opts?: MutationOpts,
    ) => Promise<OpResult>
  >();

/**
 * Removes a query's route, an opaque one too, and its model method once no route
 * and no code of the project calls it. A model method the builder cannot read is
 * kept.
 */
export const RemoveQuery =
  InterfaceFunction<
    (query: QueryRef, opts?: MutationOpts) => Promise<OpResult>
  >();
