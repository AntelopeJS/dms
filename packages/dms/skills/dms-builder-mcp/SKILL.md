---
name: dms-builder-mcp
description: Drives the AntelopeJS DMS builder MCP tools (builder_catalog, builder_add_block, builder_compose_page, …), whose typechecked operations change a project's pages, and detects whether the project has them. Use when adding, configuring, moving or removing DMS blocks, pages or categories through the builder, changing the dashboard's brand colours, logo, fonts, corner radius or design system, when MCP mode is on, or when a builder tool answers an error.
---

# Building DMS pages through the builder MCP

The DMS builder edits the project's own TypeScript: a page is a `PageController` class, a block a static field or `.child()` call, a resource a `Table` + `DataController` + model. Every builder operation is **atomic and typecheck-gated**: on success it returns the file changes; on `typecheck_failed` nothing is written.

Load **dms-best-practices** first and follow it: it decides what a page is made of and runs the design-fidelity protocol. A data page follows **dms-page-design**, which also picks where each table's details and forms open. This skill covers driving the builder tools.

## Detect what the project has

Settle these three before the first edit. They decide every later branch.

1. **The builder MCP.** Look for `builder_catalog` among your tools. Claude Code prefixes MCP tools with their server (`mcp__dms__builder_catalog`); the bare name is what counts. When it is missing:
   - The project's `.mcp.json` names a `dms` server, but the tools are absent: the DMS writes that entry under `ajs project dev`, and the tools answer only while it runs. Ask the user to start `ajs project dev`, then to reload the MCP servers (`/mcp` in Claude Code).
   - Codex reads its MCP servers from its `config.toml`, never from `.mcp.json`: the user declares `[mcp_servers.dms]` there, with the absolute path of the project's `node_modules/.cache/dms/mcp-bridge.cjs`, as https://dms.antelopejs.com/docs/ai-and-claude-code/mcp-and-tools/mcp-server shows, then restarts Codex.
   - No such entry, or the user wants to go on without the dev server: **code path**. Edit the TypeScript yourself with **dms-pages**, then verify as _Verify_ below says.
2. **MCP mode.** It is `mcp.access: "safe"` in the dms config; the default, `"full"`, is what a plain harness gets, and the dms-assistant chat runs it. In MCP mode the DMS MCP refuses its project tools (`builder_configure_project`, `builder_delete_resource`). The server cannot stop your harness from editing files, so the rule is yours to hold: write only through the builder tools, never by a file edit. A step they cannot do (_Errors_ below) goes to the user.
3. **The asking tool.** In the dms-assistant chat, `ask_user` asks the user a closed question. Elsewhere, use your harness's own question tool (`AskUserQuestion` in Claude Code), or ask one closed question in chat.

## Addressing

- **PageRef** = the page's route, e.g. `/charts/revenue`.
- **BlockPath** = `<pageRef>#<name>[/<childId>...]`: `#<name>` is a top-level block; each `/<childId>` descends into a container's child.
- **CategoryRef** = a dotted id, e.g. `pages.charts` (a category under the built-in Pages; module pages under `modules.<id>.*`). A sidebar section's ref is just its name, e.g. `sales`, not `pages.sales`. `builder_list_pages` answers `{ pages, categories }`: each page carries `section`, the ref of the section it shows under, and each section in `categories` carries `section: true`. Take exact refs from it, never guess.
- **ResourceRef** = a data resource's id, its `/api/<name>` route segment. **FieldPath** = `<resourceRef>#<fieldName>`. Take refs from `builder_list_resources`.
- **QueryRef** = `<pageRef>@<queryName>`, e.g. `/catalog/books@inStockCount`. Take refs from `builder_page_structure`'s `queries`.

## DataType, component and reference values

- A config field the catalog marks `x-dataType` (a Form field's `type`, a TableView column `type`, a resource field's `dataType`) takes a **DataType value** `{ $dataType: "<id>", config: {…} }`, an id from `builder_catalog`'s `dataTypes`. Pass no raw `$expr`: MCP mode refuses it.
- A config field marked `x-component` holds a nested block (a ChartCard's `chart`): pass `{ $block: { type: "<type>", config: {…} } }` with a `type` from `builder_catalog`.
- A builder-generated resource class named inside config (a relation column's `dataApiController`) takes a **reference value** `{ $ref: { resource: "<ref>", as?: "dataApi" | "table" | "model" } }` (default `dataApi`). The resource must exist. `$ref` is validated and allowed in MCP mode.

## Workflow

1. **Catalog first.** `builder_catalog` with no arguments returns every valid block `type` with its `container` / `controllerArg` flags, every DataType id and `reservedFieldNames`. Use only the types it lists. Then call it with `blocks: ["TableView", …]` and `dataTypes: ["select", …]` for the full schema of the entries you will use.
2. **Read before you write.** `builder_list_pages` finds a page or category; `builder_page_structure <pageRef>` gives the block tree, `editable` flags and the `version` hash. Model new blocks on an existing page.
3. **Create a page** with `builder_create_page` (a real `CategoryRef`), always with its `icon` and its `description`: one sentence saying what the page is for, copied from the mockup page when the page is built from one, else written as **dms-page-design** _Name every page_ says. `builder_create_page`, `builder_compose_page` and `builder_map_resources` warn `page_description_missing` when they create a page without one: set it with `builder_configure_page` before the page counts as done. It returns `{ ref, filepath }`. Then give the user the URL `navigate_to_page` answers for it, so they can watch it fill in.
4. **Build the blocks.** A whole page, or a set of blocks, goes in one `builder_compose_page` call: the blocks as an ordered tree, each data block with its `query` inline. Preview it first (`"preview": true`), as **dms-page-design** _Build a page in one call_ says. For one block, `builder_add_block`: omit `parent` for a top-level block or pass a container's BlockPath; `name` unique among siblings. A controller-leading block (catalog `controllerArg: true`, e.g. `TableView`) takes `controller` = the resource `ref`; other types refuse it.
5. **Configure or rearrange.** `builder_configure_block` merges options (`replace: true` overwrites); `builder_configure_table_view` sets a table's displays, views and footer. Children change only through `builder_add_block`, `builder_move_block` and `builder_remove_block` (which removes the subtree).
6. **Pages and categories.** `builder_configure_page` edits displayName, icon, order, description, `hidden` and `category` (a move changes the page's ref and route); `builder_delete_page` removes a page and its barrel import; `builder_create_category`, `builder_configure_category` and `builder_delete_category` manage categories; `builder_create_category` with `section: true` writes a sidebar section (a `RootCategory`, `type: "label"`), as a mockup's `categories` need, where a plain call writes a collapsible category; adding `placement: "footer"` (it needs `section: true`) pins the section in the sidebar footer, above Modules, as the business settings section is. `builder_configure_category` sets or clears `placement` later (`null` returns the section to the scrolling menu). A category delete is refused with `referential_integrity` while a page references it.
7. **Verify.** A typecheck-clean edit can still fail at runtime (a `fetchUrl` that 404s). Before the write, the `builder_compose_page` preview answers each block's data status. After it, `query_logs` shows the host's reload and runtime output, and `navigate_to_page` answers the page's dashboard URL (`unknown_route` until the reload registers the page); it drives no browser. Open that URL with your browser tool when you have one and look at every block; without one, give the URL to the user and ask them to check it. With `page_verify` among your tools, call it on the page with `viewports` `desktop`, `mobile` and `{ "name": "phone-360", "width": 360, "height": 780 }`: it checks for every role of the workspace whether the page opens as its grants say, and a role no member holds alone stays unchecked, which your report names. Then check what applies to the page, with at most 2 dashboard tabs open at once:
   - each role, and a 360 px width, when `page_verify` did not check them;
   - a reload, which shows the same blocks and data;
   - extreme data: a name of 100 characters or more, 1000 rows, a forced server error, a double submit, an empty table;
   - each empty state (no data yet, no filter result, no permission, an error), whose text reads right.

   The step is done when every page the change created has a description, every block the change touched shows data and the logs show no error from it.

On the code path, verify with the project's typecheck (the `typecheck` MCP tool, or the project's own script), then open the page in the browser as **dms-pages** _Verify in the browser_ says.

## Data resources and queries

A **resource** is the data a table or form shows: a `Table` + `Model` and a `DataAPI` controller at `/api/<name>`, generated as decorator classes kept in sync. Create it with the builder, then `builder_add_block` a `TableView` with `controller` = the resource `ref`.

A **query** is a derived-data endpoint on a page: an aggregate or one point per group, backed by a generated model method. Its `response` matches the block: `value` for a `KpiCard`, `card` for a `ChartCard`, `items` for a `TopListCard`, `series` for a bare chart. Run `builder_query_templates` and `builder_preview_query` first, add it with `builder_add_query` on the page that shows it, and wire the returned `route` as the block's `fetchUrl`.

A KPI that is a share or a rate (a ratio of two counts or two sums: utilisation rate, conversion rate) uses the `ratio` template, never one of its two sides: `params: { numerator: { op: "count", where: [...] }, denominator: { op: "count" } }`, `response: "value"`, and `valueFormat: "percent"` on the `KpiCard`. It answers in percent (25 for a quarter), which that format divides by 100; a zero denominator leaves the value out and the card shows its empty state. `compare: true` works with it. Utilisation rate = bikes rented / bikes: `{ "page": "/dashboard", "name": "utilisationRate", "resource": "bike", "template": "ratio", "params": { "numerator": { "op": "count", "where": [{ "field": "status", "op": "eq", "value": "rented" }] }, "denominator": { "op": "count" } }, "response": "value" }`. In code the model method returns `percentOf(numeratorQuery, denominatorQuery)` from `@antelopejs/interface-dms/base/query-response`.

Fields take per-column presentation (`display`, `group`, `isVisible`, `size`, `cellWrap`, `description`) and `builder_configure_column_groups` writes form groups, in MCP mode too: see REFERENCE.md _Column presentation_. [REFERENCE.md](REFERENCE.md) has the resource and query workflows, field rules, `$param` binding and opaque queries.

## Design system

Brand colours, logos, fonts, corner radius, shadows and the other design tokens belong to a design system of the project (`design/` for `default`, `design-systems/<name>/` for another), never to a page's blocks, a component's CSS or the frontend layer's `app.config.ts`. A request for one of them goes through `design_get` and `design_update` only, in MCP mode too. Write no colour the user did not give: a colour they name is a palette name, a colour they give anchors its palette.

1. **Read** with `design_get`, naming in `variables` those you will change (`--ui-radius`, `--font-sans`). Pass its `version` back as `expectedVersion`.
2. **Change** only what the user asked, in one `design_update` whose `action` is the request in a few words. A whole look ("editorial", "brutalist", "dark and technical") starts from the closest preset: send `preset` (`clean`, `editorial`, `brutalist`, `pastel`, `terminal` or `glass`, or `dms-default` for no differences) with the wishes beside it. The preset applies first, so the system's theme and tokens become the preset's (its brand and vision stay) and your `theme` and `tokens` apply over it; the design context lists each look. Read `design_get` first, and tell the user what of the system's own the preset replaces. After a preset, change only what the user asked over it.
   - A colour by name: `theme.roles.primary: "violet"`, a Tailwind palette. Never write out its shades.
   - An exact brand colour the user gives as a value: `color` tokens `color.brand.50` to `color.brand.950` in `tokens.base`, the user's value at the step nearest its lightness and the others lighter and darker in its hue, and `theme.roles.primary: "brand"`.
   - A logo: the user's file in `uploads`, one per slot (`default`, `collapsed`, `favicon`, `email`) and mode.
   - A font: `tokens.base.font.sans`, a `fontFamily` token with its `$type`, the family first: `font: { sans: { "$type": "fontFamily", "$value": ["Inter", "sans-serif"] } }`. A bare string or a token with no `$type` is refused. `design_update` downloads a family the builder hosts and fetches another from Google Fonts. Add no font package, `<link>` or `@font-face`. Prefer a family the builder hosts.
   - Corner radius: `tokens.base.ui.radius`, a `dimension` token in `rem`: `ui: { radius: { "$type": "dimension", "$value": { "value": 0.75, "unit": "rem" } } }`.
   - An atom: `theme.components`, per atom and scope, for `button`, `badge`, `input`, `card`, `label`, `sidebar`, `nav` and `chart` only. The design context lists each atom's scopes, settings and values; a value outside them is refused. Pill buttons: `components.button["*"].radius: "full"`; a label's `case`, `tracking` and `weight` under `components.label["*"]`.
   - The style choices: the active menu item, `components.nav["*"].active` (`tinted`, `solid`, `outline`); the sidebar's layout, `components.sidebar["*"].layout` (`flush`, `floating`), and its colours, the tokens `dms.sidebar.bg`, `surface`, `field`, `text-highlighted`, `text`, `text-toned`, `text-muted`, `text-dimmed`, `border`, `hover`, `active`, `active-fill` and `on-active`, each following the page until set (a dark sidebar sets `bg` with its text levels and `on-active` so each reads at 4.5:1 or more); the width of every border, `tokens.base.border-width.thin`, a `dimension` token; the chart's series fill, `components.chart["*"].seriesFill` (`flat`, `gradient`, `outlined`, `hatched`), beside its other choices.
   - A shadow: the elevation scale `shadow.xs` to `shadow.xl`, and `dms.shadow-card` (cards), `dms.shadow-pop` (menus, popovers, toasts), `dms.shadow-modal` (modals and drawers) and `dms.shadow-cmdk` (the command palette), each in `tokens.light` and `tokens.dark`. A softer or stronger shadow points the token at another step of the scale, in both modes: `dms: { "shadow-card": { "$value": "{shadow.xs}" } }`. Write no shadow value of your own. `shadow.edge` and `shadow.edge-end` (the edge a pinned table column casts) are tokens of the same scale. The status halo and glow (`shadow-halo`, `shadow-glow`) are formulas in the dot's text colour, which a token would freeze.
   - A series, channel or segment colour: `dms.data.1` to `dms.data.8`, the data palette in its order, as `color` tokens in `tokens.light` and `tokens.dark`.
   - A third-party mark (a provider's or a partner's colour, apart from the app's brand, which is the `primary` role): a brand declaration, the `color` token `color.brand.<name>` in `tokens.base` with `"$extensions": { "com.antelopejs.dms": { "public": true } }`, which puts it in the design contract agents and sketches read; custom Vue writes it as `text-brand-<name>`. `brand.claude` and `brand.openai` ship.
3. **Report** from the answer's `changed`, the variables whose value moved, and from the dashboard, which follows without a reload: look at it as _Verify_ says before you say it changed.

Spacing has no token. The space between blocks is the `gap` of a `Grid` (default `"1rem"`) or the `spacing` of an `HStack` or `VStack` (default `"8px"`), each a CSS length such as `"1.5rem"`, set with `builder_configure_block`. Inside a custom block it is an atom's `spacing` prop, a step the component registry lists, not a length. When neither a token nor a block option holds the value asked for (a card's inner padding, say), tell the user the design system has none, and write no class or stylesheet value for it.

The live dashboard is built from the platform's design system, marked ★. A wish for the dashboard itself names no `mockup`, and `design_update` writes the ★ system. A brand or theming wish made while the user works on a mockup (one they name, or one in `mockups/` under review) names it, and writes the system that mockup uses:

1. Call `design_get` with `mockup` first. When it answers `not_found`, the mockup does not exist yet: write its spec first (**dms-mockup**), then the wish. Without `design_update` among your tools, list the wish in your report for the build.
2. Pass the same `mockup` to `design_update`. Each write is kept as a version of the system, and the user can restore an earlier version from the viewer's history.
3. Tell the user where the change shows, from `system` in `design_get`'s answer. With `system.platform: true`, the live dashboard changes at once, for every user. Otherwise only the mockups that use `system.name` change, and the live dashboard keeps the ★ system.

No tool moves the ★. The platform owner moves it from a system's Design system screen in the viewer.

`design_get` answers `editable: false` with a `reason` when the system's folder is not laid out the way the builder writes it, and `design_update` answers `unsupported`. When the reason is a file `theme.json` does not name, add `"vision": "vision.md"` (for `vision.md`) or `"resolver": "tokens/design.resolver.json"` (for the resolver and `tokens/*.tokens.json`) to `theme.json`; in MCP mode, ask the user to.

A `themeLayer` in `design_get`'s answer is a theme the frontend layer still holds from before `design/`, and it wins over the design system. Show the user what it moves and keeps; once they agree, send `migrateThemeLayer: true` with the change and no `mockup`, which writes the ★ system, and report what its answer's `themeLayer.kept` left in the layer.

`builder_create_frontend_layer` makes a frontend layer for the project's own Vue code; the design system needs none. On the code path, edit the folder of the design system in use as https://dms.antelopejs.com/docs/extending-the-dashboard/theming-and-branding says.

## Errors

- `typecheck_failed`: read `diagnostics`, fix the `config` or `type`, retry. Nothing was written.
- A refusal that names a read-only connection (a `writable: true` mapping, a `ResourceForm` in `new` or `edit` mode, a `TableView` that serves write routes): follow **dms-external-database** _Connection access_.
- `invalid_config`, `duplicate_name`, `not_found`: fix the input. A value refused as not one of an enum's allowed values (the error lists them): pick the closest allowed value yourself, send it and mention the substitution in your reply (a badge tone `pink` becomes `warning`); ask the user only when none is close.
- `stale`: the page changed under you; read it again with `builder_page_structure` and retry.
- `builder_unavailable`, `request_failed`: the builder engine is unreachable or does not implement the operation (`HTTP 400` means `unknown_op`). Explain the limitation; retry nothing.
- `opaque_target`, `unsupported`: the builder cannot make this change. Without MCP mode, make it in code with **dms-pages**, then call `builder_refresh` (scoped to the page): it clears the builder's caches, so it reads the file again. In MCP mode, ask the user whether to turn MCP mode off for that one step; never force it.

## Guardrails

- Read the full schema of each block type before you add one; use only its listed config keys. Read `builder_query_templates` before adding a query.
- Every block and child has a name, unique among its siblings.
- A card showing an aggregate reads a query, never a DataAPI route.
