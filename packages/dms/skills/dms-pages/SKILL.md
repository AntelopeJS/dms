---
name: dms-pages
description: Declares AntelopeJS DMS admin pages in code and composes their blocks. Use when writing a @RegisterPage / PageController class, composing Form, TableView, Chart, Grid or KpiCard blocks from @antelopejs/interface-dms/base, choosing DataTypes, wiring the routes and DataControllers that feed a page, editing page TypeScript when the builder MCP is unavailable or cannot make a change, or when the user asks to change a colour, font, corner radius, spacing or shadow on a page.
---

# Pages and components in code

The DMS is backend-driven: you declare a **page** and attach **blocks** to it as static fields. The builders produce a serializable description that the shared Vue frontend renders, so a standard screen needs no Vue. **Before composing a page, apply dms-best-practices** (blocks only, custom for the missing block, `.meta()`, design fidelity). A `docs/<path>` link is `https://dms.antelopejs.com/docs/<path>`: pages in `docs/building/pages-and-components`, the navigation tree in `docs/building/navigation`, one page per block under `docs/components`.

## Pick the path

- **The builder MCP answers** (`builder_catalog` is among your tools): build through **dms-builder-mcp**. It writes this same code, typechecked, and keeps the builder's index in step. Use this skill for what the builder reports `opaque_target` or `unsupported`, for routes and DataControllers, and for custom blocks; then call `builder_refresh`.
- **MCP mode is on**: the builder tools are the only way to write. Follow **dms-builder-mcp**.
- **No builder MCP**: write the TypeScript below yourself.

This skill ships with `@antelopejs/dms` and describes the version installed with it. The project's installed `@antelopejs/interface-dms` wins: when a name below is missing from its types (`node_modules/@antelopejs/interface-dms`, TSDoc and `docs/`), follow the installed version.

## Design values

A colour, font, corner radius or shadow the user asks for is a token of the design system in use (`design/` for `default`, `design-systems/<name>/` for another), with or without a mockup. Change it with the `design_*` tools as **dms-builder-mcp** _Design system_ says, or in that folder as `docs/design-system/overview` says when the builder MCP does not answer.

- **A shadow** is a token of the elevation scale, `shadow.xs` to `shadow.xl`, or `dms.shadow-card` (cards), `dms.shadow-pop` (menus, popovers, toasts), `dms.shadow-modal` (modals and drawers) or `dms.shadow-cmdk` (the command palette). A softer or stronger shadow points the token at another step of the scale, in the system's `tokens/light.tokens.json` and `tokens/dark.tokens.json` alike: `{ "dms": { "shadow-card": { "$value": "{shadow.xs}" } } }`. Write no shadow value of your own. More shadows are classes for custom Vue. The halos (`shadow-halo-sm` on a status dot, `shadow-halo` on a badge or an active step, `shadow-halo-lg` on a drop zone, `shadow-halo-xl` on a completed state) and `shadow-glow` go around an element: formulas in its current text colour, which a token would freeze to one colour. `shadow-edge` and `shadow-edge-end` go on a pinned table column: `shadow.edge` and `shadow.edge-end` tokens in both mode files.
- **A series, channel or segment colour** is the data palette, `dms.data.1` to `dms.data.8`, drawn in that order (`bg-data-3`, `text-data-3`). To recolour one, set that `color` token in both mode files: `{ "dms": { "data": { "3": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [0.388, 0.357, 1] } } } } }`.
- **A third-party mark** (a provider's or a partner's colour; the app's own brand is the `primary` role) is a brand declaration in the system's `tokens/base.tokens.json`: the `color` token `color.brand.<name>` in its owner's colour, flagged public so agents and sketches read it in the design contract: `{ "color": { "brand": { "stripe": { "$type": "color", "$value": { "colorSpace": "srgb", "components": [0.388, 0.357, 1] }, "$extensions": { "com.antelopejs.dms": { "public": true } } } } } }`. Custom Vue writes it as a class, `text-brand-stripe` or `bg-brand-stripe/12`; a `var(--color-brand-stripe)` in the layer's own CSS also needs the name in the lint's `settings.dms.variables`. `brand.claude` and `brand.openai` ship with the DMS default.
- **Spacing** has no token. The space between blocks is the `gap` of a `Grid` (default `"1rem"`) or the `spacing` of an `HStack` or `VStack` (default `"8px"`), each a CSS length: `Grid({ gap: "1.5rem" })`, `VStack({ spacing: "16px" })`. Inside a custom block it is an atom's `spacing` prop, a step the component registry lists, not a length.
- **No token and no option** holds the value asked for (a card's inner padding, say): tell the user the design system has none.

Never write any of these values as a class, in the frontend layer's `app.config.ts` or in a stylesheet. A tone a block option names (a badge's `success`, a date's `pastTone`) picks a theme colour and stays a block option.

## Declaring a page

A page is a class extending `PageController(id, options)` decorated with `@RegisterPage()`. Registration happens at import time: `src/index.ts` must import the pages module.

```ts
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";

@RegisterPage()
export class RecipesPage extends PageController("recipes", {
  displayName: "Recipes", // sidebar label (a "$dms_x.y" i18n key in real modules)
  icon: "i-ph-cooking-pot", // any iconify name
  description: "Every recipe of the cookbook, with its chef and rating.",
  module: "cookbook", // a RegisterModule'd module id; can be combined with a category inside the module
  order: 0,
}) {}
```

Every page declares a `description`: one sentence saying what the page is for, which its menu entry and header show. A page built from a mockup page copies that page's `description` word for word; another page gets one written as **dms-page-design** _Name every page_ says. A page with none is unfinished, sub-pages and settings pages included.

`options` is the `MenuOptions` shape: `displayName`, `icon`, `description` (required by the rule above), `module` and/or `category` (at least one; a module page's explicit category descends from the module's root), `urlSlug` (defaults to the id), `order`, `hidden`, `type`, plus auth options (`publicAccess`, `authOnly`, `memberAccess`, `permission`, `noComponentPermissions`, `ownerOnly`; see **dms-auth**). `ownerOnly: true` opens the page to the platform owner only, as on a module page: no role can be granted it, and the Roles editor does not list it. `Category(id, options)` returns a `CategoryInfo` for a page's `category`; `RootCategory(id, { displayName, icon, order, type: "label" })` returns one for a sidebar section, a heading of its own beside Pages, Modules and Settings (`pages`, `modules` and `settings` are reserved ids); `RegisterModule({ id, … })` creates a module root that pages join with `module: "<id>"`. Module pages live under `/modules/<moduleId>/<urlSlug>` and are **owner-only by design**: a screen for regular users goes under `pagesCategory` or a normal `Category`.

## Composing blocks

Each **static field on the page class whose value is a block builder** becomes a named block. Builders are fluent; import them from `@antelopejs/interface-dms/base` (barrel or subpaths):

```ts
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { Form } from "@antelopejs/interface-dms/base/form";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { HttpMethod } from "@antelopejs/interface-dms/base/types";

@RegisterPage()
export class SubmitRecipePage extends PageController("submit-recipe", {
  displayName: "Submit Recipe",
  description: "Send a recipe to the cookbook.",
  module: "cookbook",
}) {
  static form = Form({
    title: "Submit a Recipe",
    fields: [
      {
        id: "chef",
        label: "Chef Name",
        type: new DefaultDataTypes.StringType({ maxLength: 100 }),
      },
      { id: "email", label: "Email", type: new DefaultDataTypes.EmailType() },
    ],
    submitUrl: "/api/recipes",
    submitUrlMethod: HttpMethod.post,
    kind: "action", // "create" for a form making a row; omit for a record form (save bar)
  });
}
```

[REFERENCE.md](REFERENCE.md) has the block catalog (`Form`, `TableView`, the charts, layout containers, dashboard widgets, `CustomComponent`), nesting rules, the behavioral DSL (permissioned `.action()`s, `.watch()` reactivity) and patterns by topic.

**Custom UI is only the missing block.** A part with no DMS equivalent becomes one `CustomComponent` (from `@antelopejs/interface-dms/base/custom`) carrying `.meta({ name, description, icon })` with `$` keys, its Vue composed from the registry atoms, as **dms-best-practices** _A custom block's Vue_ says (`docs/extending-the-dashboard/custom-component`).

## Feeding blocks with data

Blocks pull data from URLs. Declare routes with the `@antelopejs/interface-api` decorators (`Controller`, `Get`, `Post`, `@Parameter`, `@JSONBody`); return a plain object for 200 or throw `new HTTPResult(status, body)`. `GetModel(Model)` (from `@antelopejs/interface-database-decorators`) gives `get`, `getAll`, `insert`, `update` and `delete`. Routes under a controller that a page or DataController wraps **inherit** its auth (see **dms-auth**). A route declared on a page class is served under `/dms/pages`, not at the page's own path: name it with `pageRoutePath(slug, "/route")` from `@antelopejs/interface-dms/page` in a `fetchUrl` or `submitUrl`. A plain `Controller` the frontend calls sits under `/api/<module>/`.

A **`TableView` is normally backed by a `DataController`**: a class `extends DataController(TableClass, TableViewRoutes.All, Controller("/path"))` registered with `@RegisterDataController()` (both from `@antelopejs/interface-data-api`). `TableClass` is a `Table` declared with `@RegisterTable(name, schema)` from `@antelopejs/interface-database-decorators`. `TableViewRoutes` (from `@antelopejs/interface-dms/base/table-view`) has the presets `Get`, `List`, `Select`, `Count`, `New`, `Edit`, `Delete`, `Archive`, `Restore` and `All`. Field decorators: `@Column`, `@Select`, `@Exported`, `@ArchiveField`, `@Searchable` from `@antelopejs/interface-dms/base` (plus class-level `@ColumnGroup(id, config)`), `@Listable` and `@Sortable` from `@antelopejs/interface-data-api/metadata`. Read a real one first: `@antelopejs/interface-dms/data-controllers` (`members`); guide in `https://dms.antelopejs.com/docs/data/data-controller`. Database rows carry **`_id`** as the primary key: return and type it as `_id`. A table's details view and forms open where **dms-page-design** _Records, forms and links_ decides (`formContainer`), and a table over a connected database writes only as **dms-external-database** _Connection access_ allows.

## DataTypes

A field's `type` is a **DataType instance**, `new DefaultDataTypes.StringType({ … })`; the same types drive TableView columns and filters. [REFERENCE.md](REFERENCE.md) lists the built-in types and how to register custom ones.

**Money** is stored as a whole number of minor units: 1234 is €12.34, the decimals coming from the ISO 4217 code (EUR 2, JPY 0, KWD 3). Every price column is `new DefaultDataTypes.PriceType({ currency: "EUR", unit: "minor" })`, one currency per column (`currency`, or `currencyFrom: { column }`), and its `min`, `max` and `step` count minor units. Write the `unit` every time: the DMS logs a startup warning for each `TableView` price column without one. A route feeding a `KpiCard`, `ChartCard` or `TopListCard` with `valueFormat: "currency"`, or a `KeyValueList` `money` value, answers minor units too. Do arithmetic on the integers and round once, at a named point, with the project's own VAT and rounding policy. `unit: "major"` is for a project that already stores decimal amounts and has not migrated them (`https://dms.antelopejs.com/docs/data/money`).

## Gotchas

- **One writing `TableView` per data controller.** A `TableView` writes when any of add, duplicate, edit, delete, archive or restore is on. A second writing one over the same controller, on the same page or another, fails its page's registration at boot (`WritingTableViewConflictError`); read-only ones (every write action `false`, no `archiveMode`) share it. For a second writing screen, derive a controller: `@RegisterDataController() class boardTaskDataAPI extends DataController(Task, {}, Controller("/api/board-tasks", taskDataAPI)) {}`. It inherits the routes, columns, groups, archive field and searchable fields, not the table views, rules or permissions (`https://dms.antelopejs.com/docs/data/data-controller#derived-controllers`).
- **TS2742 on an exported `DataController`.** Exporting the class makes `tsc` emit a `.d.ts` naming types from nested copies of `@antelopejs/interface-core` ("The inferred type of … cannot be named without a reference to …"). Keep the class unexported and export an alias typed `ControllerClass` (from `@antelopejs/interface-api`): `export const productController: ControllerClass = productDataAPI;`. Pass the alias to `TableView`, `RelationType({ dataApiController })` and every other option that takes the controller.
- **Dates relative to now.** Fixtures, seed rows and test rows compute their dates from the current date, so period-bound blocks, relative views (`{{now-7d}}`) and due dates show data whatever the day.

## Verify in the browser

The build typechecks `src/` only: it misses a Vue error in a custom component and a wrong URL. After editing pages, restart the project and open each page as **dms-builder-mcp** _Verify_ says, or in the browser without the MCP (see **dms-project**). A hand-written link to a module page includes the `/modules/<moduleId>` prefix (or reads `fullSlug` from the layout): a missing prefix 404s through the frontend catch-all even though the build is clean. The page is done when every block it shows has data and the browser console and server logs hold no error from it.
