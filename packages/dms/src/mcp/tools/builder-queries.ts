import {
  AddQuery,
  ConfigureQuery,
  ListQueryTemplates,
  PreviewQuery,
  RemoveQuery,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { JsonObjectSchema } from "../json";
import { repeatConfirmation } from "../confirmation-gate";
import { redactPreview } from "../redact";
import { defineTool } from "../tool";
import {
  containsExprSentinel,
  exprRefusal,
  withEscalationNote,
  opResult,
  redactedOpResult,
} from "./builder-shared";

const QUERY_REF = z
  .string()
  .describe(
    "A query ref `<pageRef>@<queryName>` (e.g. `/catalog/books@inStockCount`), as reported in builder_page_structure's `queries`.",
  );

const QUERY_ENDPOINT = z
  .string()
  .describe(
    'Route path relative to the page\'s slug, e.g. `/stats/in-stock`. Must start with `/` and not collide with another route the page serves. Omit for `/stats/<kebab-name>`. A `$param` bound with `in: "param"` reads a path segment, so include a matching `:name` (e.g. `/stats/by-author/:author`).',
  );

const QUERY_PARAMS = JsonObjectSchema.describe(
  "The template's parameters, keyed exactly as the `params` schema builder_query_templates reports for it — that schema documents every key and value shape, and an unrecognised key is rejected.",
);

const QUERY_RESPONSE = z
  .enum(["series", "card", "value", "items"])
  .describe(
    "How the route arranges a `series` template's points for the block that reads them: `series` (the default) one point per group, for a bare chart such as ChartLine, ChartColumn or ChartBar; `card` a figure above its series, for a ChartCard; `value` a figure and its sparkline, for a KpiCard; `items` ranked entries, for a TopListCard. A block reads only its own arrangement, so match the block. A `count`, `aggregate` or `ratio` query answers `{ value }` whatever you pass, unless it also has `compare`: then it answers a KPI card's figure with its change (`value`, `previousValue`, `delta`). A `ratio` always answers as a KPI card's figure, and leaves `value` out when it has no share to state.",
  );

const QUERY_COMPARE = z
  .boolean()
  .describe(
    "Also answer the preceding period so a card shows a delta. Works for a `series`, `count`, `aggregate` and `ratio` query alike, and only when the query binds its period with `$param` `from` and `to`; a `ratio` binds them on both sides.",
  );

export const QUERY_ARGS = JsonObjectSchema.describe(
  'The values the route would receive, by the name it exposes them under, e.g. `{ "from": "2026-01-01", "to": "2026-03-31" }` for a query binding `$param` `from` and `to`. With `compare`, also `compareFrom` and `compareTo`.',
);

export const QUERY_TENANT = z
  .string()
  .describe(
    "The id of the tenant whose rows the preview reads. A resource in a per-tenant schema needs it, and the preview is refused without it; any other resource ignores it. `default` is the tenant of a project that has only one. An id no tenant has answers as a tenant with no rows, `empty` or `zero`. Ask the person for the id when you do not know it.",
  );

export const QUERY_FIELDS = {
  name: z
    .string()
    .describe(
      "camelCase identifier, unique among the page's members. Names the route; the model method it compiles into may differ, since queries wanting the identical chain share one.",
    ),
  resource: z
    .string()
    .describe("Resource ref to read, from builder_list_resources."),
  template: z.string().describe("A template id from builder_query_templates."),
  params: QUERY_PARAMS.optional(),
  response: QUERY_RESPONSE.optional(),
  compare: QUERY_COMPARE.optional(),
  endpoint: QUERY_ENDPOINT.optional(),
};

const queryTemplates = defineTool({
  name: "builder_query_templates",
  title: "Query templates",
  description: withEscalationNote(
    "Lists the query templates builder_add_query can compile, each with its id, what it computes, its `output` kind, and the JSON Schema for its `params`. Call this before adding a query — the schema is the reference for every parameter and value shape.",
  ),
  effect: "read",
  input: z.object({
    resourceType: z
      .string()
      .optional()
      .describe(
        "Filter to templates for one resource type (v1 has only `database-table`). Omit for all.",
      ),
  }),
  run: async ({ resourceType }) =>
    opResult(await ListQueryTemplates(resourceType)),
});

const addQuery = defineTool({
  name: "builder_add_query",
  title: "Add query",
  description: withEscalationNote(
    'Adds a query — a page-hosted GET route serving a computed number, or one per group, that the DataAPI cannot give you. Compiles the template into a method on the resource\'s model and a route on the page, atomically. Returns `{ query, route }`; `route` is the full URL to pass as the reading block\'s `fetchUrl`. A `count` or `aggregate` route serves `{ "value": <number> }`; a `ratio` route serves `{ "value": <percent> }`, 25 for a quarter, and `{}` when the denominator is 0, which a KpiCard with `valueFormat: "percent"` shows as 25 % and as no figure; a `series` route serves the arrangement `response` names. Add `compare: true` to a query that binds its period with `$param` `from` and `to` so a card shows a delta: a `count`, `aggregate` or `ratio` then serves `{ value, previousValue, delta }`. Run builder_preview_query first to see what the route would answer.',
  ),
  effect: "builder",
  input: z.object({
    page: z
      .string()
      .describe(
        "PageRef the query is served from — the page that displays it, not the resource's page.",
      ),
    ...QUERY_FIELDS,
  }),
  run: async ({ page, ...input }) =>
    containsExprSentinel.parse(input)
      ? exprRefusal()
      : opResult(await AddQuery(page, input)),
});

const previewQuery = defineTool({
  name: "builder_preview_query",
  title: "Preview query",
  description: withEscalationNote(
    'Runs a query that is not saved and answers the shape of what its route would, as `{ status, body, truncated }`, writing nothing. `status` is `empty` when it found no rows, `zero` when every figure is zero or missing, else `ok`. `body` holds no value from a row, so no figure can be read from it: each leaf is its type (`"string"`, `"number"`, `"boolean"`, `"null"`) and each list `{ length, items }`, with the distinct shapes of its elements. Takes builder_add_query\'s query fields (no page), `args`, and `tenant` for a resource in a per-tenant schema. A `status` of `empty` or `zero` means the block reading it renders nothing useful: fix the query before wiring its route.',
  ),
  effect: "read",
  input: z.object({
    ...QUERY_FIELDS,
    args: QUERY_ARGS.optional(),
    tenant: QUERY_TENANT.optional(),
  }),
  async run({ args, tenant, ...query }) {
    if (containsExprSentinel.parse({ query, args })) return exprRefusal();
    const { answerStatus } =
      await import("../../implementations/dms-builder/engine");
    return redactedOpResult(
      await PreviewQuery({ query, args, tenant }),
      (preview) => redactPreview(preview, answerStatus(preview.body)),
    );
  },
});

const configureQuery = defineTool({
  name: "builder_configure_query",
  title: "Configure query",
  description: withEscalationNote(
    "Recompiles a query, replacing both its route and its chain. Only the keys you pass change; the rest are re-read from the query. A query builder_page_structure reports as `opaque` is refused with opaque_target, leaving the hand-edit intact. Renaming is not supported — remove and re-add. Never affects another page's query, even one sharing the same model method.",
  ),
  effect: "builder",
  input: z.object({
    query: QUERY_REF,
    patch: z.object({
      resource: z.string().optional(),
      template: z.string().optional(),
      params: QUERY_PARAMS.optional(),
      response: QUERY_RESPONSE.optional(),
      compare: QUERY_COMPARE.optional(),
      endpoint: QUERY_ENDPOINT.optional(),
    }),
  }),
  run: async ({ query, patch }) =>
    containsExprSentinel.parse(patch)
      ? exprRefusal()
      : opResult(await ConfigureQuery(query, patch)),
});

const removeQuery = defineTool({
  name: "builder_remove_query",
  title: "Remove query",
  description: withEscalationNote(
    "Removes a query's route from the page, and its model method too once nothing else calls it. Works on an opaque query as well — the builder can always remove what it cannot edit. Does not detect blocks whose fetchUrl points at the removed route: fix those in the same turn.",
  ),
  effect: "builder",
  input: z.object({ query: QUERY_REF }),
  run: async (args, sessionId) =>
    repeatConfirmation.run(sessionId, "builder_remove_query", args, async () =>
      opResult(await RemoveQuery(args.query)),
    ),
});

export const BUILDER_QUERY_TOOLS = [
  queryTemplates,
  addQuery,
  previewQuery,
  configureQuery,
  removeQuery,
];
