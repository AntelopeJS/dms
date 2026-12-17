---
name: dms-mockup
description: Mocks up AntelopeJS DMS apps in mockups/<name>/spec.json before any page is built: interviews the user, matches every wish to a DMS block or a custom sketch, applies the user's annotations on the mockup, and exports it to PDF. Use when the user wants to mock up, sketch or prototype a DMS app or page, of the current app, over an existing database or not, has commented on a mockup, wants a mockup as a PDF, or asks for a theming wish on a mockup in progress (corners, font, shadow, palette).
---

# DMS mockups

A mockup is `mockups/<name>/spec.json` in the project: the pages of an app as trees of real DMS blocks, with **fixtures** standing in for their data, **Composition** blocks composed from the project's component registry for the custom parts, and **sketch** nodes for a custom part the user chose to draw in HTML. The dev-only `/studio` page of the running DMS draws the spec with the real renderer and redraws it on every save, with no typecheck and no reload. The user comments on any element there; the comments land in `mockups/<name>/annotations.json`. [SPEC.md](SPEC.md) holds the file formats.

A mockup always starts from the current app: it holds each page the project already owns, converted, and there is no template or empty start to pick. It may come with more than the request:

- **Reference files.** The user may attach files or images (a screenshot, a Figma export, a spec): they are saved under `mockups/<name>/references/`. Read every one before the interview, images included, and ask only what they leave open.
- **A database connection.** The request may name a connected database: it is the spec's `data` field (`connection` and `access`, [SPEC.md](SPEC.md) _Connection access_), and the mockup is over that database.

The mockup is done when the user approves it. Building the real pages from it is **dms-mockup-build**.

## Detect what the project has

- **The block catalog.** With the builder MCP (`builder_catalog` among your tools, see **dms-builder-mcp**), `builder_catalog`. Without it, the catalog of the running DMS (`GET /api/block-preview/types`, or the spec schema at `GET /api/mockup/schema`), else the schema file `@antelopejs/dms` ships ([SPEC.md](SPEC.md) _Schema_). The running DMS lists the blocks of the installed modules too; the file lists the core blocks only.
- **The module catalog.** `mockup_module_catalog` among your tools, else `data/module-store/catalog.json` of `@antelopejs/dms` ([SPEC.md](SPEC.md) _The module catalog_), which gives each module only its `id`, `package`, `icon` and `category`. It is the only source of the modules you propose: never a list from memory. The tool also says which modules the project runs (`installed`) and what each of those registers (`provides`: its root, pages, extensions, settings and tenancy).
- **The module install.** `mockup_install_modules` among your tools installs the catalog modules the spec lists that the project lacks, only with `approved: true` after the user said yes ([SPEC.md](SPEC.md) _Installing the modules_). MCP mode refuses it. Without it, the user installs them from the viewer's module store (**Install** on a **Not installed** card).
- **The project's real pages.** `mockup_module_catalog` `provides.pages` and `provides.settings` for the installed modules, `builder_list_pages` and `builder_page_structure` for the app's own (see **dms-builder-mcp**), and `list_pages` for every page the project serves, by full id, the DMS's own settings pages included (`settings.user.profile`, the Profile page of the Account section; `settings.workspace.members`). The viewer draws an `extends` page on its real target and a settings page in the real settings navigation: read the target's title, icon, description and blocks, and the real settings pages, here, never invent them.
- **The component registry.** The first `mockup_*` answer of a session ends with the project's design context: its `DESIGN.md`, the component registry (each component with its props, the values they allow, and its slots), the project's named compositions and the rules below. Read the registry there, never from memory. A DMS whose answers carry no design context has no registry: a custom part goes through the sketch choice of step 2.
- **Reusable components.** `mockup_convert_to_component` among your tools makes a custom section of the mockup a reusable component, in MCP mode too, as step 2 says. Without it, the Studio's editor's **Convert to reusable component** does the same.
- **Reading files.** Read a file of the project (the schema, the catalog, `spec.json`, `annotations.json`, a page class) with your file tools, one file per call (`Read`, `Glob` and `Grep` in Claude Code), never with chained shell commands (`cd … && ls … && wc …`): auto review stops on each shell command for the user's approval. A harness with no file tool runs one plain command per call (`cat <file>`), never chained with `&&` or `;`.
- **The preview.** `/studio/<name>` answers while `ajs project dev` runs. When it does not, write and validate the spec all the same, show the user each page as a text outline (one line per block, sketches marked _Custom_), and tell them `ajs project dev` turns it into a live preview.
- **Annotations.** When `mockup_annotations` is among your tools, it lists them and `mockup_resolve_annotation` resolves one. Without them, use the HTTP API of the running DMS, else edit `mockups/<name>/annotations.json` directly ([SPEC.md](SPEC.md) _annotations.json_).
- **Writing the spec.** When `mockup_write_spec` and `mockup_patch_spec` are among your tools, every write of the spec goes through them: `mockup_write_spec` creates the mockup (and rewrites it only when the user asks to start over), `mockup_patch_spec` (RFC 6902 operations) makes every other change. Both validate and write `spec.json` only, and MCP mode allows them, as it allows `mockup_resolve_annotation` and `mockup_read_spec`. `mockup_read_spec` (`{ mockup, path? }`, `path` a JSON pointer, the whole spec when left out) is read-only: read only the parts you need with it, and never probe the spec with JSON-patch `test` operations or temporary keys. Without them, write the file directly.
- **The render check.** `mockup_verify` among your tools opens a page of the mockup in `/studio` in a headless browser and reports what it drew wrong, with a screenshot (step 3, _Verify_). It runs only while `ajs project dev` runs. Without it, or without a running DMS, there is no render check: say so in your report, and never say a page looks right.
- **The PDF export.** `mockup_export_pdf` among your tools, else the export job routes of the running DMS: `POST /api/mockup/<name>/export` answers `{ ok, id }`, `GET /api/mockup/<name>/export/<id>` its progress and `GET /api/mockup/<name>/export/<id>/pdf` the PDF ([SPEC.md](SPEC.md) _PDF export_). Without either, there is no export to offer.
- **The asking tool**: `ask_user` in the dms-assistant chat, your harness's question tool elsewhere (`AskUserQuestion` in Claude Code), else one closed question in chat. Batch questions: up to 4 per call.

## 1. Interview

Collect the user's **wishes**: each thing a screen must show or let someone do. Ask, in as few rounds as the answers allow:

- what the app is for, and who opens it (roles);
- whether the app is SaaS: does each customer company (a tenant) see only its own data in one shared app? Infer it when the user already said so (workspaces, customers who sign up, plans, subscriptions), and ask only otherwise. When yes, propose installing `@antelopejs/dms-saas` (catalog id `saas`): the app is SaaS because it installs that module, and the mockup has no tenancy switch of its own. On yes, ask for 2 or 3 sample tenants (a name, and a plan when the app sells plans) and which entities each tenant owns rows of;
- which catalog modules the app uses: call `mockup_module_catalog` first, then offer the modules whose `description` or `category` covers a wish, one multi-select question, each named with its `id` and its `package`, and marked installed when `installed` is `true`. The `catalog.json` fallback has only `id`, `package`, `icon` and `category`: offer its modules by `id` and `package`, matched to the wishes by `category`. Then, for the chosen modules the project does not run, ask once whether to install them now, naming each package: a module that is not installed draws none of its pages, settings, widgets or tenancy in the mockup and is a warning until it is. On yes, call `mockup_install_modules` with `approved: true` and do what its `next` says; on no, leave them listed and say the user can install them from the viewer's module store. Never pass `approved: true` without that yes, and never install a module the user did not choose;
- the pages, and for each the question it answers or the job it does (its description, one sentence), and who opens it. Sort each page by where it lives, and ask only where the answers do not settle it:
  - a page of the app: in the app's sections;
  - a business setting (the company's details, numbering, taxes, payment terms): a page of the app's settings section, the last of its sections (**dms-page-design** _Group pages into sections_);
  - a setting a real settings page already holds, or that belongs on one (read the project's settings first, _Detect what the project has_): an extension of that page, never a copy of it. A field added to the user's profile extends the real Profile page (`settings.user.profile`); a new Profile page beside it is a duplicate;
  - another technical setting: a settings page, in the dashboard's Settings, in the section it belongs to: `account` for the user's own (their alerts, their signature, their shortcuts), since an Account page opens to every member with no role, `workspace` for the team's (an integration, an API key, a seat policy), and the settings root (`true`) only when neither fits;
  - blocks added to a page the app or an installed module already has (a seat quota above the members table): an extension of that page, never a copy of it, placed before or after one of the blocks the real page declares. A page of the project itself whose blocks the user wants moved, removed or reconfigured is converted instead (step 3, _To change an existing page_);
  - a page added to an installed module: a page of that module;
  - a page the user asks for in a new module ("a Fleet module with a Vehicles page"): a page of a custom module the mockup creates (`{ id, title, icon, description }` in `modules`, `module: "<id>"` on the page), with its title, an icon and a one-sentence description written from the request and its pages, and no question about it. Say in your reply that only the platform owner opens a module's pages;
  - another page only the platform owner opens (an admin console, a billing overview): propose a new custom module for these pages, with a title, an icon and a description (a _Fleet_ module over vehicles and drivers), confirmed in one question. A module's root is owner-only, so a page other roles open stays in the app's sections;
- the layout of a page that does not sit in the dashboard frame (a full-screen kiosk, a counter terminal, a page with a side panel): a built-in layout when one draws it, else a custom layout, proposed as **dms-best-practices** _Before any custom block_ says;
- the data model: the entities, their fields and types, and how they reference each other, the entity each form or table action writes to, then the figures each page shows;
- the actions: create, edit, approve, export, …;
- a reference: a screenshot, a Figma frame, another product. When there is one, frame it once as **dms-best-practices** _Design-fidelity protocol_ step 1 says.

When the project already has a database or resources (`builder_list_resources`, `database_connections`), read their names and fields first, never their rows, and ask only what they do not answer. Over a database, read the Builder's **proposal** too: `builder_mapping` for the relations a module maps, else `builder_analyse_database` (`detail` naming the relations you mock up), and its `access`. Data pages follow **dms-page-design**: its shapes, layout, naming and _Tables_ rules decide the blocks of an analytics or table page, and _Group pages into sections_ the menu. A mockup over a database always has the dashboard of **dms-page-design** _The analytics dashboard_, asked for or not: its KPI cards and charts read fixtures that stand for aggregates of the relations' measures, time axes and category columns.

The interview is done when every page has a description, its data, its actions and its place (app, settings, extension or module), every extension names a real page and one of its real blocks, every wish names the page it lives on, every entity its pages read or write has its fields, the SaaS question, the catalog modules and their install are answered, and a mockup over a database lists its dashboard first.

## 2. Check every wish against the catalog

For each wish, find the closest DMS block or composition in the catalog, with the mapping table of **dms-best-practices** [REFERENCE.md](../dms-best-practices/REFERENCE.md). Then:

- **A block covers it** (through its options or a composition): use it. A difference the theme or the options handle is no question.
- **A custom part the registry can draw** (a banner, a summary panel, a hero): compose it as a `Composition` block from the registry, or reuse a named composition with `uses`, as [SPEC.md](SPEC.md) _Compositions_ says. Compose a custom part from the registry. When the registry cannot draw part of the request (an illustration, a background, a colour the tones lack), compose the rest and end your reply with the list of what is missing, each with the way to get it: a sketch limited to that part, a new registry component, or the data palette. Never add a sketch on your own. A tone you chose in place of a colour the request names (a gold tier drawn `warning`) is a colour the tones lack: list it, with the tone you used and the data palette as the way to get it (`--dms-data-1` to `--dms-data-8`, the design system's colours for series, segments and tiers).
- **A section the user wants reusable** (asked to reuse it, make it reusable, or put it on several pages), or a custom section that repeats across pages: make it a reusable component, then place it by name, never copy its tree and never send the user to Code mode for it.
  1. **Convert.** `mockup_convert_to_component` with `{ mockup, path, name }`: `path` the section's JSON pointer (`/pages/1/tree/0`), `name` in kebab case (`loyalty-banner`). A `Composition` drawing its own tree moves it to `design/components/<name>.json`, and the node becomes `{ "type": "Composition", "options": { "uses": "<name>" } }`. A sketch stays drawn and is only linked to the name, so compose it from the registry first (the bullet above), then convert the `Composition`. A name already taken is refused: place that component, or pick another name.
  2. **Reuse.** One `mockup_patch_spec` that adds `{ "type": "Composition", "options": { "uses": "<name>", "props": { … } } }` where it goes, with only the props the definition declares. Every block that uses the name follows an edit of it.
- **Nothing in the registry covers it, or the user asked for exactly this look**: propose the choice as **dms-best-practices** _Before any custom block_ says, with the closest DMS option beside a **sketch** of the custom part, one closed question per element or batch: _Keep the DMS block_ / _Adjust it through its options_ / _Build a custom block_. Only _Build a custom block_ puts a sketch in the spec.
- **A whole page no arrangement of blocks draws** goes through the same choice, then the mockup cuts it by block when it is made: a page of blocks where each part is the block that draws it, or a sketch for a part no block draws, one sketch per block the part stands for (never one sketch of the whole page, never a part left for the build to cut).
- **A DMS module covers it** (a module `mockup_module_catalog` lists, as **dms-best-practices** _Match the need_ says): write its catalog id in the spec's top-level `modules` ([SPEC.md](SPEC.md) _Modules_), such as `"mailing"`, and sketch no copy of what the module provides. The mockup never draws the module's own pages: mock up only the pages of the app that read its data, and, when the user wants one of the module's pages changed, an `extends` page holding the blocks added to it.
- **A brand wish** (a colour, a logo, a font, rounder corners, a softer shadow) belongs to the design system, never to a sketch or a block's options. With `design_update` among your tools, apply it as **dms-builder-mcp** _Design system_ says (a colour by name is its palette, `theme.roles.primary: "violet"`, never a value you pick; a font is `tokens.base.font.sans`, a token with its type, `{ "$type": "fontFamily", "$value": ["Inter", "sans-serif"] }`, which `design_update` downloads or fetches from Google Fonts with no font package or `<link>`; rounder corners raise `tokens.base.ui.radius`, `{ "$type": "dimension", "$value": { "value": 0.75, "unit": "rem" } }`). Read `design_get` with `mockup` first; when it answers `not_found`, the mockup does not exist yet: write its spec first, then the wish. Pass the same `mockup` to `design_update`, which writes the design system the mockup uses, and tell the user where the change shows. With `system.platform: true`, it is the platform's system, and the live dashboard changes at once. Otherwise only the mockups that use `system.name` change. Without `design_update`, list the wish in your report for the build. A spacing wish is not a design token: it is the `gap` of the page's `Grid` or the `spacing` of an `HStack` or `VStack` in the spec, a CSS length such as `"1.5rem"`. A sidebar wish is a design wish too: a floating sidebar is `theme.components.sidebar["*"].layout: "floating"` (`flush` is the default), a filled, tinted or outlined active menu item is `theme.components.nav["*"].active` (`solid`, `tinted` or `outline`), and a sidebar of another color is the tokens `dms.sidebar.bg`, `text-highlighted`, `text`, `text-toned`, `text-muted`, `text-dimmed`, `border`, `hover`, `active`, `active-fill` and `on-active`, each following the page until set. A dark sidebar sets `bg` with its text levels, `active` and `on-active`, so each reads at 4.5:1 or more on it. A chart wish is a design wish too: round bars, a circle legend marker, a dashed or hidden grid, a gradient, outlined or hatched fill, a thinner or thicker donut or line, and the data font on the labels are `theme.components.chart["*"]` with `barRadius` (`default`, `none`, `xs` to `2xl`, `full`), `legendMarker` (`square`, `circle`), `grid` (`solid`, `dashed`, `none`), `seriesFill` (`flat`, `gradient`, `outlined`, `hatched`), `donutThickness` and `lineWidth` (`regular`, `thin`, `thick`) and `labelFont` (`label`, `data`); the first value of each is the default, and a chart's own props win. A shape wish is a design wish as well: square or round icon wells are `theme.components.iconWell["*"].corners` (`rounded` is the default, `circle` or `square`), a thicker or no card border is `theme.components.surface["*"].border` (`thin` is the default, `thick` or `none`), and the shadow of the cards and of the buttons, fields and tabs is `surface["*"].cardShadow` and `controlShadow` (`soft` is the default, `none`, `hard`, `diffuse` or `glow`). "Neo-brutalist: square wells, hard shadows" is `iconWell.corners: "square"` with `surface.cardShadow` and `surface.controlShadow` set to `hard`, and `surface.border: "thick"` for thick borders. A project that wants another hard shadow declares a `shadow` token `dms.shadow-hard` (`--dms-shadow-hard`), `dms.shadow-diffuse` or `dms.shadow-glow`; a sketch draws a style with `var(--dms-shadow-hard)`, `var(--dms-shadow-diffuse)` or `var(--dms-shadow-glow)`.
- **A sidebar part no module provides** (a plan card, a help box) is a **sidebar widget** ([SPEC.md](SPEC.md) _Sidebar widgets_).
- **A top bar button no module provides** (an inbox, a help button) is a **top bar action** ([SPEC.md](SPEC.md) _Top bar actions_), and **a dock chip** (a sync status) is a **dock widget** ([SPEC.md](SPEC.md) _Dock widgets_).

This step is done when every wish maps to a block, a `Composition`, or a sketch the user chose.

## 3. Write the spec live

The user watches the mockup fill in `/studio/<name>`, so write it in small saves, never as one big spec: each save redraws the viewer in under a second, while one call that types the whole spec shows nothing until it ends and, when it fails validation, loses all of it. Follow [SPEC.md](SPEC.md) _Writing in steps_:

1. **Create it.** `mockup_write_spec` with `pages: []`, the `title`, the `categories` that **dms-page-design** _Group pages into sections_ gives the app, and the `source` (`claude-code` in Claude Code, `codex` in Codex, left out when you cannot tell which harness runs you). `<name>` is kebab case, from the app or the area: `crm`, `stock-dashboard`. In the same write go the catalog ids in `modules` and each custom module as `{ id, title, icon, description }`, the custom layouts in `layouts` ([SPEC.md](SPEC.md) _Layouts_), the data model in `entities` ([SPEC.md](SPEC.md) _Entities_), each entity that no page fixture will point at (a `ref` target no page lists, an entity only a form writes to) with 6 to 8 `rows` of its own (step 4), and for a SaaS app `"saas"` in `modules`, the sample tenants in `fixtures.tenants` and `tenantScoped: true` on each entity a tenant owns rows of ([SPEC.md](SPEC.md) _Tenants_). Over a database, write `data` with the connection and the `access` the proposal answers ([SPEC.md](SPEC.md) _Connection access_), and declare as `entities` only the relations the pages read, with the columns and types the database declares. Give the user the link `/studio/<name>` now, before any page exists. A mockup the user started in the viewer is already filled from the current app: it converted each page the project itself owns (home included, no module page) into a page linked with `livePage`, in the sidebar's order and sections, so list the pages with `mockup_read_spec` before you add any. With no builder, no owned page or no readable page it holds one empty `home`. A mockup you create yourself starts from the current app too: after the write, call `mockup_from_page` with `into` for each page `builder_list_pages` lists that the project owns (step 2), in the sidebar's order, before you add a page. A page with no `category` shows under the default _PAGES_ heading.
2. **Add the pages one at a time**, each as a skeleton: one `mockup_patch_spec` with `add` at `/pages/-`, the page with its `title`, `icon`, `description` (one sentence saying what it is for, from the interview), its `category` and all its blocks in reading order, a sub-page right after its parent, each block with an `id` and a title, and its data as fixtures (step 4). Every page needs its description: a page with none is a warning. **To change an existing page** of the project (move, remove or reconfigure its blocks), call `mockup_from_page` with `{ pageRef, into: "<current mockup>" }` (`pageRef` as `builder_list_pages` lists it): it brings the live page into the mockup at its real section and order, with `livePage`, `liveRoutes` and samples shaped as each block reads them, as fixtures: the preview draws fixtures only and never reads live data. Then edit it with `mockup_patch_spec`. To refresh a linked page from its built page, call `mockup_from_page` with `{ pageRef, into: "<current mockup>", replace: true }`, or press **Sync from build** in the viewer's top bar (or on the mockup card): it converts the built page over the linked page again, changed or not, and replaces the edits made to it. Never redraw or copy an existing page into the spec by hand. To only add blocks to an existing page, a page of a module included, write an `extends` page (below) instead: it adds blocks and never moves, removes or changes the target's own. It refuses a page already in the mockup unless `replace: true`. Without `into`, `mockup_from_page` makes the page's own single-page mockup, only when the user asks for just that page. It runs only while `ajs project dev` runs. Add a new page at its menu place (`/pages/<i>`, with its `category`), not at the end by default. The spec holds the project's pages as converted from the build and the pages the app adds, never a page of the project redrawn by hand, and each page's place is the one the interview gave it ([SPEC.md](SPEC.md) _Modules_, _Settings pages_):
   - a page of a module sets `module: "<id>"` and no `category`, and the module is in `modules`;
   - blocks added to an existing page, a module page above all, are a page with `extends: "<full page id>"` (`settings.workspace.members`, `saas.billing`) holding only those blocks, with `before` or `after` naming a block the real target declares (`table`; its `blocks` in `mockup_module_catalog` `provides.pages`, else `builder_page_structure`) and `order` when several extensions land at one spot; with neither anchor they go after the target's own blocks. The viewer draws the real target, live, with these blocks inserted. Give the page the target's `title`, `icon` and `description` as the project registers them, read as _Detect what the project has_ says, never invented. Never extend a page of the spec: change it directly;
   - a page of business settings sets the `category` of the app's settings section, the last of `categories` ([SPEC.md](SPEC.md) _Settings pages_);
   - a page of the dashboard's Settings, for a technical setting, sets `settings` to its section, `"account"` or `"workspace"` (`true` for the settings root), with no `category`, `module` or `extends`, and its own `title`, `icon` and `description` ([SPEC.md](SPEC.md) _Settings pages_). The viewer files it in that section's group of the real settings navigation, after the real pages, so it never duplicates one of them: a setting a real page holds is an `extends` page on it (`settings.user.profile`), as above;
   - a page that does not sit in the dashboard frame sets `layout` ([SPEC.md](SPEC.md) _Layouts_): `form-page` for a page that only holds a form, `settings` for a settings page, `empty` with its options for a full-screen page such as a kiosk or a counter terminal, a custom layout as `{ "type": "custom", "id": "<id>" }`, declared in `layouts` before the page names it. Leave `layout` out for the default frame, and never write it in the page's `options`.
3. **Fill each page section by section**: 2 or 3 related blocks per patch (the KPI row, then the table, then the form). Never one call per block, never the whole spec in one call.
4. **Data.** Rows of a declared entity are an entity fixture, `{ "entity": "<name>", "rows": [...] }` ([SPEC.md](SPEC.md) _Entity fixtures_), 6 to 8 hand-written rows whose fields are the entity's and whose `ref` values are `id`s of the target's rows; a SaaS app gives each tenant rows in every tenant-scoped fixture, with its `tenantId`, so switching tenants changes each page. Every declared entity has 6 to 8 rows, whether a page shows it or not: one no page fixture points at holds them in its own `rows` ([SPEC.md](SPEC.md) _Entities_), so the viewer's database lists it and every `ref` to it resolves. A block that writes rows (a `ResourceForm` in `new` or `edit` mode, a `TableView` with an add, edit, duplicate, delete, archive or restore row action, `archiveMode` or `kanban.draggable`) writes to a declared entity: its `fetchUrl` reads an entity fixture of it, on its page or an ancestor page, and a form page a table's `formContainer.pages` opens writes to that table's entity. Declare the entity a form writes to (a settings form's preferences included) before you write the form, and point the form's `fetchUrl` at an entity fixture of it, as the [SPEC.md](SPEC.md) _Settings pages_ example does: the spec check reads the fixture's first row as the form's record, so a `new` form's fixture may hold no row. An entity of one record per workspace, such as its settings, has that one row instead of 6 to 8. Rows of no entity use `$generate` with the default 8 rows. Write other hand values only where a figure must read true: a KPI headline, a total repeated on another page. Every block's data, hand-written or generated, sits in the page's `fixtures`, shaped as [SPEC.md](SPEC.md) _Fixture shapes_ says for its block, and the block reads it with `fetchUrl: "fixture:<key>"`: never inline a series or a list of items in a block's options (`staticItems`, `staticDataset`), which nests the payload deep enough to break its JSON, and never dig through `node_modules` for a block's data shape: the table says it. Date hand-written rows that should look recent in the last 30 days, as `$generate` dates are. A `KpiCard` or `ChartCard` fixture gets a `delta` or `previousValue` only on a page with a `PeriodSelector`: the built card shows no change figure elsewhere, so leave them out, or add a `PeriodSelector` when the user wants change figures. Money is a whole number of minor units everywhere in the spec: a `price` field's value (12050 is €120.50, and 120.5 is refused), a `{ "money": [min, max] }` generator and its bounds, a `currency` card's figures, a `KeyValueList` `money` value. Keep entities, names and figures coherent across pages, and over existing resources use the columns and types they declare.
5. **Tables.** Give each `TableView` its `caption` and every feature **dms-page-design** _Tables_ gives its data, written as [SPEC.md](SPEC.md) _Tables_ says: badges and prices as column `display`, each price with its `unit` (a rating 1 to 5 is a `badge`, 1 and 2 `error`, 3 `warning`, 4 and 5 `success`, never a cell display), status tabs as `tabsFrom`, the board, cards or groups with the default display, and the saved views. Over a database, write what the proposal holds: a column it draws as a badge is a badge, its relation's `tabs` are `tabsFrom`, a price is a price. The proposal shows how many values a badge draws, never which: write that many items, each a value of the column's fixture, toned as _Tables_ says, or a native enum's labels when the schema declares them.
6. **Links, sub-pages and forms.** The mockup clicks through like the app: write every detail page, form and link that **dms-page-design** _Records, forms and links_ decides, as [SPEC.md](SPEC.md) _Links and sub-pages_, _Table forms_ and _Archive mode_ say. A table on a page with a `route` that lists the open row's children (an order's lines) takes `routeParamFilters` on the route parameter ([SPEC.md](SPEC.md) _Tables on a record page_), never a query in its fixture key nor one page per record. A header button that opens a page takes `target: { "type": "page", "url": "page:<id>" }`, and one that asks before it acts takes the `confirm` dialog the user wants ([SPEC.md](SPEC.md) _Header buttons_). A button whose action is not a page (an API call, a quick action, a drawer) keeps no `target`: note what it does for the build. On a `read` connection the tables write nothing; on `read-write`, propose each table's add, edit, delete or archive actions as **dms-page-design** _Records, forms and links_ decides from the proposal's `writes`, with the `formContainer` it picks, as **dms-external-database** _Connection access_ says.
7. **Sketches.** One per custom part the user chose, cut by block when you write it: one sketch per block the part stands for, kept to that element, as [SPEC.md](SPEC.md) _Sketches_ says. A sketch that leads to another page links to it with `<a href="page:<id>">`. Draw each empty, error or loading design the part must handle as a state, so the build handles it too. Style it with the public variables of _Sketch variables_ only, and mark each value it invents with `data-fixture` (`<b data-fixture>1,687</b>`): the viewer underlines it, and the build replaces it with real data.
8. **A failed patch** costs only that patch: its `errors` name the nodes. Fix it and send it again, never rewrite the spec. A value refused as not one of an enum's allowed values (the error lists them): pick the closest allowed value yourself, send it, and say in your reply which value you replaced with which (a `refunded` badge tone `pink` becomes `warning`); ask the user only when none is close. A call refused because its input "could not be parsed as JSON" never reached the mockup: never send that payload again as it was. Send the same change as two smaller patches, the page's `fixtures` in one and its blocks in the other, or half its blocks in each.
9. **Verify each page.** `done: true` says the spec is valid, not that the page draws well. Once a page is filled and its last save reads `done: true`, call `mockup_verify` with `{ name, page: "<page id>" }` and look at the screenshot it attaches. Fix what its `failures` list with `mockup_patch_spec`, then call it again:
   - a console error or warning: the block or fixture it names, such as an i18n key a block cannot find, or a fixture shaped wrong for its block;
   - a failed request: the `fetchUrl` or link that names no fixture or route of the mockup;
   - a block `empty`, `error`, `loading` or `issue`: its fixture or its options, as [SPEC.md](SPEC.md) _Fixture shapes_ says. An empty table the page means to show empty draws that state on purpose: leave it;
   - a sketch `refused`: the markup or CSS its `reason` names ([SPEC.md](SPEC.md) _Sketches_). A sketch drawn `empty`: its `html`;
   - an `overflow`: the block's options or the sketch's CSS that make it wider than its place;
   - a `contrast` alert: the design system, through `design_update` as step 2 _A brand wish_ says, never a colour in a block or a sketch. It concerns the whole mockup: fix it once.

   Run at most 2 fix rounds per page. When a third call still reports something, stop fixing that page and list what is left in your report, each with the fix you would try next. When the whole mockup is written, call `mockup_verify` once with `{ name }` and no `page`: it checks every page and attaches a screenshot of each page with a finding. Fix what it finds, with the same limit of 2 rounds per page, then report what is left.

Texts are in the user's language. Without `mockup_write_spec` and `mockup_patch_spec`, edit `spec.json` in the same order, one save per step: the file empty first, then each page, then each section.

Validate every save: `mockup_write_spec` and `mockup_patch_spec` answer `{ ok, done, errors, warnings }`; otherwise `GET /api/mockup/<name>` answers every issue and warning with the JSON pointer of its node ([SPEC.md](SPEC.md) _Validation_); without a running DMS, check the file against the schema. A warning never refuses the save, but the mockup is not done while the answer reads `done: false`: apply each warning's `fix` with the next `mockup_patch_spec`, and keep patching until the answer reads `done: true` (0 issues, 0 warnings). Never stop at `ok: true`, never leave a warning for the user, and never call the mockup done before `done: true`. The warnings name a page with no description, a fixture its block cannot draw, a `TableView` quick filter on a column with no values to pick, a `ResourceForm` `mode` other than `new`, `edit` or `view`, a key a block does not know, an entity with no rows, a block that writes rows to no entity, an extension anchor the target does not declare or a target no running module registers, and a catalog module the project does not run. A module warning clears only by installing the module (`mockup_install_modules` once the user approved, _Interview_) or by removing it from `modules` when the user drops it: ask, never remove it on your own. The step is done when, also, every page of the interview exists, with its sub-pages and, over a database, the dashboard first with no `category`, and `mockup_verify` ran over the whole mockup (item 9) when it is among your tools.

Read the preview before you describe it. The answer of each write lists, by path, every node the preview draws as an issue in its place; `mockup_verify` shows the page as the Studio drew it (item 9); once a page is built from the mockup, `page_verify` with `mockup` reads the drawn preview block by block. Describe only what one of them showed, and never write that the preview updated, or how it looks, without having read it: say what you wrote, and give the link.

## 4. Iterate on annotations

When the user says they commented, or asks what is left, list the open annotations. For each one:

1. Find the node it is pinned on, and the wish behind it. `mockup_annotations` answers each annotation's block with its JSON pointer and its node: patch from those, and read only the parts of the spec you still need with `mockup_read_spec`, never the whole file and never by probing with `test` operations or temporary keys. Without it, use the file tools, as _Reading files_ says.
2. Change the spec. A request the DMS blocks cannot meet goes through step 2 again, never straight to a sketch.
3. Resolve the annotation, and note what changed for the report.

Save after each batch, as one `mockup_patch_spec` call when it is among your tools: the preview redraws on its own. A patch that fails, or a spec it leaves invalid, is not written: fix it and send it again. Keep patching until the answer reads `done: true`, as step 3 says. Report the annotations you resolved and those you left open, with the question each one raises.

The mockup is done when no annotation is open and the user approves it. Then offer the PDF export and **dms-mockup-build**.

## 5. Export to PDF

When the user wants to share or print the mockup, or once it is approved, offer the PDF. Call `mockup_export_pdf` with `{ "name": "<name>", "annotations": false, "includeSchema": true }`, `annotations: true` when the user wants their open comments printed, `pages` when they want only some pages, and for a SaaS app `saasTenant` when they want it drawn as a tenant other than the first ([SPEC.md](SPEC.md) _PDF export_). Give the user the `path` it answers, and name each page of `undrawn`, printed without its picture. The viewer's **Export PDF** button prints the same file.

## 6. Re-cut a legacy custom page

A page with `"custom": true` is one whole-page sketch from a mockup written before sketches were cut by block; **dms-mockup-build** refuses it and sends the user here. Read the page with `mockup_read_spec`, then replace it, in one `mockup_patch_spec` call on its index, with a page of the same `id`, `title`, `icon`, `description`, `headerActions`, `layout` and `category`, and a `tree` in reading order:

1. Split its `html` into the parts it draws. A part a DMS block draws (a table, a KPI, a card, a form, a chart) becomes that block over `$generate` fixtures, matched as step 2 says. Only a part no block draws becomes a `sketch` node, one per block, kept to that element as [SPEC.md](SPEC.md) _Sketches_ says, with the `css`, `caption` and `states` that part had.
2. Carry the page's own `states` onto the sketch they belong to, and keep every `page:<id>` link working.
3. Annotations pinned on the old page stay open: list them in your report with the new node each now sits near.

The page is re-cut when it has no `custom: true`, no `html` at its level and a non-empty `tree`, and the last save has no issue. Report the blocks and sketches it became, then offer **dms-mockup-build**.

## Sketch variables

A sketch's frame is transparent and has no margin or padding: the sketch sits directly on the page, so it draws its own card (on `var(--dms-surface-card)`) and its own padding, as the built component will. It inherits nothing else from the dashboard: it receives the public variables below, at the values of the design system the mockup uses, in light and dark mode. Write every colour, font, radius, shadow and text size of a sketch, its states, its sidebar widgets, its top bar popovers and its dock widgets as one of them, such as `var(--ui-text-muted)` or `var(--dms-accent-fill)`. Never write a hex, `rgb()` or `hsl()` colour, a palette step such as `--ui-color-primary-500`, or a custom property of your own. The viewer warns on the first two with the public variable to write instead. A series, a segment or a tier takes `--dms-data-1` to `--dms-data-8`. Spacing has no public variable: write a sketch's gaps and padding as lengths in `rem`. In an older sketch, replace each `--sketch-*` name with the variable it stands for.

<!-- sketch-variables:start -->

- `--border-width-thick`: The width of an emphasised border or divider, as border-thick, border-b-thick and divide-y-thick: twice border-width.thin until a token pins it.
- `--border-width-thin`: The width of every border and divider of the dashboard's surfaces and controls: border-thin, border-b-thin and divide-y-thin, and the bare border, divide and ring classes Nuxt UI's atoms use for their edges. border-width.thick is twice it.
- `--color-brand-claude`: Claude: text-brand-claude, bg-brand-claude/12.
- `--color-brand-openai`: OpenAI: text-brand-openai, bg-brand-openai/12.
- `--color-data-1`, `--color-data-2`, `--color-data-3`, `--color-data-4`, `--color-data-5`, `--color-data-6`, `--color-data-7`, `--color-data-8`: The data palette as classes: eight categorical colors for channels, series, segments and tiers, each the dms.data step of the same number, so it follows the theme: bg-data-3, bg-data-3/12, text-data-3, fill-data-3.
- `--color-media-overlay`: Content over a photo or a video, dark in light and in dark since a picture is. Write it with an opacity: bg-media-overlay/60, from-media-overlay/75. dms.scrim and dms.scrim-strong are it at 60 % and 80 %.
- `--color-on-media-overlay`: Text and icons on color.media-overlay: text-on-media-overlay. dms.on-scrim is this color.
- `--dms-accent`: The accent, the primary role's 500 in light and 400 in dark.
- `--dms-accent-fill`: The fill of primary solid buttons and checked controls. Older sketches: `--sketch-accent-fill`.
- `--dms-accent-fill-hover`: The accent fill under the pointer.
- `--dms-accent-line`: A translucent accent border.
- `--dms-accent-on-fill`: Text and icons on the accent fill.
- `--dms-accent-tint`: A translucent accent wash: selected rows, active items, hovered drop zones.
- `--dms-accent-tint-strong`: A stronger accent wash.
- `--dms-bg-field`: The fill of form fields.
- `--dms-bg-muted`: Bands inside a card (table header, filters row, footer), a step off the card; ui.bg-muted is the page canvas. Older sketches: `--sketch-surface-muted`.
- `--dms-data-1`: color.dms.600, the DMS cyan.
- `--dms-data-2`: Tailwind's color.orange.600 in sRGB.
- `--dms-data-3`: Tailwind's color.blue.500 in sRGB.
- `--dms-data-4`: Tailwind's color.yellow.600 in sRGB.
- `--dms-data-5`: Tailwind's color.fuchsia.500 in sRGB.
- `--dms-data-6`: Tailwind's color.green.600 in sRGB.
- `--dms-data-7`: Tailwind's color.violet.400 in sRGB.
- `--dms-data-8`: Tailwind's color.rose.500 in sRGB.
- `--dms-error-line`: The border of error badges and callouts.
- `--dms-error-tint`: The fill of error badges and callouts.
- `--dms-halo-accent`: A soft accent halo around a large target: a drop zone, a highlighted panel, the command palette.
- `--dms-halo-accent-sm`: A small accent halo around a small selected or active element: a row marker, a tab, an open trigger.
- `--dms-halo-error-sm`: A small error halo around an invalid control.
- `--dms-info-line`: The border of info badges and callouts.
- `--dms-info-tint`: The fill of info badges and callouts.
- `--dms-neutral-tint`: The fill of neutral badges and flat trends.
- `--dms-on-scrim`: Text and icons on dms.scrim and dms.scrim-strong.
- `--dms-on-scrim-light`: Text and icons on dms.scrim-light.
- `--dms-radius-card`: The corner radius of cards. Older sketches: `--sketch-radius`.
- `--dms-scrim`: A dark veil over an image or a video, behind the labels and icons placed on it. The same in light and dark, since a picture is.
- `--dms-scrim-light`: A light veil behind controls placed on an image.
- `--dms-scrim-strong`: The dark veil under the pointer, and the opaque end of a caption gradient over an image.
- `--dms-shadow-card`: Cards.
- `--dms-sidebar-active`: The text and icon of the active item of the sidebar in the tinted and outline styles, and its tint and outline.
- `--dms-sidebar-active-fill`: The fill of the active item of the sidebar in the solid style.
- `--dms-sidebar-bg`: The background of the sidebar.
- `--dms-sidebar-border`: The borders and dividers inside the sidebar.
- `--dms-sidebar-field`: The background of the fields inside the sidebar, such as its search.
- `--dms-sidebar-hover`: The background of an item of the sidebar under the pointer.
- `--dms-sidebar-on-active`: Text and icons on the fill of the active item of the sidebar.
- `--dms-sidebar-surface`: The background of the chips and outline buttons inside the sidebar, such as its search shortcut and its New section button.
- `--dms-sidebar-text`: The text of the items inside the sidebar.
- `--dms-sidebar-text-dimmed`: The dimmed text inside the sidebar: placeholders and hints.
- `--dms-sidebar-text-highlighted`: The strongest text inside the sidebar: the name of the project.
- `--dms-sidebar-text-muted`: The muted text inside the sidebar: the headings of its groups.
- `--dms-sidebar-text-toned`: The toned text inside the sidebar.
- `--dms-success-line`: The border of success badges and callouts.
- `--dms-success-tint`: The fill of success badges and callouts.
- `--dms-surface-card`: The surface of cards. Older sketches: `--sketch-surface`.
- `--dms-warning-line`: The border of warning badges and callouts.
- `--dms-warning-tint`: The fill of warning badges and callouts.
- `--font-data`: The font of KPI values and amounts, and of the chart's axes and data labels when the chart atom's labelFont is data, as font-data: the body font until a font.data token sets one.
- `--font-heading`: The font of page titles and headings, h1 to h3: the body font until a font.heading token sets one.
- `--font-label`: The font of small labels, IDs, counts and the uppercase eyebrow, as font-label: the code font until a font.label token sets one.
- `--font-mono`: The fonts again on :root in the dms layer, so they win over a framework's theme whatever the stylesheet order. Older sketches: `--sketch-font-mono`.
- `--font-sans`: The fonts again on :root in the dms layer, so they win over a framework's theme whatever the stylesheet order. Older sketches: `--sketch-font`.
- `--font-weight-medium`, `--font-weight-normal`, `--font-weight-semibold`: The DMS weights: text, labels, titles. Tailwind's own.
- `--radius-lg`: 2 times the radius unit: panels and popovers.
- `--radius-md`: 1.5 times the radius unit: buttons, fields, menus.
- `--radius-pill`: The rounding of pills, chips, status dots and every full rounding but avatars, as rounded-pill: fully round until a radius.pill token sets it.
- `--radius-sm`: The radius unit: small controls.
- `--radius-xl`: 3 times the radius unit: large panels and modals.
- `--radius-xs`: Half the radius unit: badges, chips, small marks.
- `--shadow-edge`: The edge a column pinned to the start of a table casts toward the end, on the rows that scroll under it.
- `--shadow-edge-end`: The edge a column pinned to the end of a table casts toward the start, on the rows that scroll under it.
- `--shadow-glow`: A soft glow of 6 px around a status dot, in its current color: shadow-glow with a text color.
- `--shadow-halo`: A halo of 4 px around an element, such as a status badge or an active step, in its current color: shadow-halo with a text color.
- `--shadow-halo-lg`: A halo of 6 px around a large target, such as a drop zone, in its current color: shadow-halo-lg with a text color.
- `--shadow-halo-sm`: A halo of 3 px around a small element, such as a status dot, in its current color: shadow-halo-sm with a text color.
- `--shadow-halo-xl`: A halo of 8 px around a prominent element, such as a completed state, in its current color: shadow-halo-xl with a text color.
- `--shadow-lg`, `--shadow-md`, `--shadow-sm`, `--shadow-xl`, `--shadow-xs`: Elevation is softer in dark: most depth comes from borders.
- `--text-2xs`: 11 px at the default interface scale.
- `--text-2xs--line-height`: 16 px at 11 px.
- `--text-3xs`: 10 px at the default interface scale.
- `--text-3xs--line-height`: 14 px at 10 px.
- `--text-base`: 16 px at the default interface scale.
- `--text-base--line-height`: 24 px at 16 px.
- `--text-md`: 13 px at the default interface scale: the text of tables, lists, menus and tabs.
- `--text-md--line-height`: 20 px at 13 px.
- `--text-sm`: 14 px at the default interface scale.
- `--text-sm--line-height`: 20 px at 14 px.
- `--text-xs`: 12 px at the default interface scale.
- `--text-xs--line-height`: 16 px at 12 px.
- `--ui-bg`: The v2 dark scale: canvas ui.bg-muted, sidebar dms.bg-sidebar and cards ui.bg, with the hover and pressed tints above them.
- `--ui-bg-accented`: The pressed tint of a surface, as Nuxt UI components use it.
- `--ui-bg-elevated`: The hover tint of a surface, as Nuxt UI components use it.
- `--ui-bg-muted`: The canvas behind cards. Older sketches: `--sketch-canvas`.
- `--ui-border`: Borders are opaque in dark, not translucent. Older sketches: `--sketch-border`.
- `--ui-border-accented`: Borders that must stand out: fields, outlined controls.
- `--ui-border-muted`: Light dividers inside a card.
- `--ui-error`: Text and icons that say error. Older sketches: `--sketch-error`.
- `--ui-info`: Text and icons that inform.
- `--ui-on-error`: Text and icons on an error solid fill.
- `--ui-on-info`: Text and icons on an info solid fill.
- `--ui-on-primary`: Text and icons on a primary solid fill, the accent fill: --dms-accent-on-fill.
- `--ui-on-secondary`: Text and icons on a secondary solid fill.
- `--ui-on-success`: Text and icons on a success solid fill.
- `--ui-on-warning`: Text and icons on a warning solid fill.
- `--ui-primary`: Text, icons and rings in the primary color on the default surfaces. Older sketches: `--sketch-accent`.
- `--ui-radius`: The radius unit: --radius-xs to --radius-xl, as rounded-xs to rounded-xl, are 0.5, 1, 1.5, 2 and 3 times it.
- `--ui-secondary`: Text and icons in the secondary color on the default surfaces.
- `--ui-success`: Text and icons that say success. Older sketches: `--sketch-success`.
- `--ui-text`: Body text. Older sketches: `--sketch-text`.
- `--ui-text-dimmed`: Tertiary text: at least 4.5:1 on cards, bands and the canvas.
- `--ui-text-highlighted`: Titles and values. Older sketches: `--sketch-text-strong`.
- `--ui-text-muted`: Secondary text: at least 7:1 on cards, bands and the canvas. Older sketches: `--sketch-text-muted`.
- `--ui-text-toned`: Labels and text a step quieter than ui.text.
- `--ui-warning`: Text and icons that warn.

<!-- sketch-variables:end -->
