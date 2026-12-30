---
name: dms-best-practices
description: Enforces the rules for building AntelopeJS DMS pages (every page a tree of DMS blocks, custom code only for the missing block, `.meta()` on every custom block), finds the DMS module or block feature a need already has before anything is built (mails, notifications, tenants and SaaS, permissions and roles, stored secrets, translated fields, archiving) and proposes installing a missing module, decides when to leave DMS blocks and proposes it to the user, and runs the design-fidelity protocol. Use when creating or changing any DMS page, dashboard or screen (its colours, fonts, radius, spacing and shadows included), before building a feature or business logic in a DMS project (sending an email or a notification, tenants or subscriptions, a permission or a role, a stored secret, translatable fields, archiving rows), before writing a CustomComponent or Vue for one, or when the user provides a design, mockup, Figma frame or screenshot to reproduce. Not for a question about one block option or DataType (dms-pages).
---

# DMS best practices

Four rules hold for every page, a path runs before any custom block, and a protocol runs whenever a design is involved. They keep each part of a screen a permission of its own, editable by the builder, and driven by the theme. **dms-pages** has the code APIs and **dms-builder-mcp** the builder tools; this skill decides what to build.

Three facts about the project change the steps below. **dms-builder-mcp** _Detect what the project has_ tells how to settle them:

- **The builder MCP** answers (`builder_catalog` is among your tools), or not. **Mockup tooling**: **dms-mockup** is available (its `mockup_*` tools answer), or not.
- **MCP mode** is on (the builder tools are the only way to write), or not.
- **The asking tool**: `ask_user` in the dms-assistant chat, your harness's question tool elsewhere, else one closed question in chat.

With mockup tooling, a request that covers several pages, or pages over an existing database, starts with a mockup: propose **dms-mockup**, and build directly when the user declines. The mockup starts from the current app, reads the files and images the user attached (`mockups/<name>/references/`), and carries a database connection that came with the request (the spec's `data` field). One page or a targeted change is built directly.

## Before you build

Run this before any feature, a page or business logic alike. Most needs already have a DMS module or a block feature, and a home-made copy loses its admin pages, permissions and upgrades.

1. **List what the project has**: the `@antelopejs/*` dependencies of `package.json`, the modules of `antelope.config.*`, and the synced skills (**skills**). A table is `@RegisterTable("<table>", "<schema>") class X extends Table` with `@Field("<type>") declare <name>: <T>` fields and an inherited `_id` (no primary-key decorator), read and written through `GetModel(BasicDataModel(X))` (a tenant table through its tenant, as _Rights, tenants and messages_ says). From `@antelopejs/interface-database-decorators`: `Table` and `Field` from `/table`, `RegisterTable` from `/schema`, `GetModel` and `BasicDataModel` from `/model`. **database-decorators-interface** has the rest.
2. **Match the need.** A need a DMS module covers (mails, tenants and SaaS, plans and billing, media, automation, translations, AI, an API, the database explorer) is matched against the module catalog: call `mockup_module_catalog` (read-only, allowed in MCP mode), which answers each module's `id`, `package`, `category`, npm `description`, whether the project runs it (`installed`), and for an installed one what it registers (`provides`: its root, pages, extensions, settings and tenancy), and match the need to a `description` or `category`. Without the tool, read `data/module-store/catalog.json` of `@antelopejs/dms` (each `id` with its `package`), and the resolver's `list` (**interface**), where each `dms-*` interface is a module's contract. Never propose a module from memory. The table holds the needs a block or a core API already covers, most often rebuilt.

| Need                                                        | Use                                                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A notification to a user about an event                     | `Notification()` from `@antelopejs/interface-dms/notifications`, under a `NotificationSubject` declared per event, so each member turns it on or off in Settings › Notifications                                                                                                                                          |
| A secret the business stores (an API key, bank credentials) | `@Encrypted({ secretKey })` on a field of a `Table.with(EncryptionModifier)` (`@antelopejs/interface-database-decorators/modifiers/encryption`), the key read from the environment; the form edits it with `SecretType({ revealable: false, copyable: false })` behind a permissioned route, and logs name the field only |
| A field in several languages                                | `@Localized()` on a field of a `Table.with(LocalizationModifier)` (`@antelopejs/interface-database-decorators/modifiers/localization`); the DMS form edits each locale                                                                                                                                                    |
| Archive and restore rows instead of deleting them           | `@ArchiveField()` on a `@Field("boolean")` of the `Table`, and `TableViewRoutes.Archive` / `Restore`: both from `@antelopejs/interface-dms/base`, not the decorators                                                                                                                                                      |
| Status tabs, saved views, kanban, footer totals             | `TableView` options (**dms-page-design**)                                                                                                                                                                                                                                                                                 |

3. **Installed**: load that module's skill, or its contract through **interface**, and build on it. **Absent**: never build a copy. Open with one question, asked with the asking tool, whether you may install it, and show no code or command before it. On yes, run `ajs project modules add <package>` with the `package` the catalog names, and build on it. In a mockup, the module goes in the spec's `modules` instead, and is installed through `mockup_install_modules` only after the user said yes, as **dms-mockup** says: the mockup reads its pages, settings and tenancy from the running module, so it draws them only once the module is installed. A mockup's Database view needs no module: the viewer draws it itself. A mail, say, is a template of `@antelopejs/dms-mailing`, sent with `SendTemplate` and shipped with `DeclareTemplate` (`@antelopejs/interface-dms-mailing`); the mail provider is its transport only, and holds no template.
4. **Before adding a field, column, route or custom code to a block**, read what the block already offers: `builder_catalog` with the builder MCP, else the block's TSDoc through **interface**: `contract dms base/<block>` (`base/table-view`) lists what it re-exports from each file, and `contract dms base/<block>/<file>` (`base/table-view/meta`, `base/table-view/routes`) prints that file.
5. **A real gap in the DMS.** When steps 2 and 4 found no option, block or module for the need, build the workaround in the project. Then tell the user what the module lacks and offer to open a pull request on it; open one only on their yes.

## Rights, tenants and messages

The DMS already decides who may do what, whose data a request reads and who hears about an event. Build on its model as it is:

- **Every right is a DMS permission**, granted per role in the Roles editor. A page's or a block's own permission and a permissioned `.action()` are checked with `@AuthUserWithPermission(<page, block or action>)` on the route. A right no block carries is a `RegisterPermission` id (`@antelopejs/interface-dms/permissions`), checked with `HasPermission` over `GetEffectiveUserPermissions`. Code names permission ids only, and the role holding them is the administrator's choice. A permission grants what the DMS says it grants; `RegisterPermissionsResolver` is for a module gating by plan or quota (the dms-saas plan gate).
- **A role you propose for non-administrators** holds none of the grants the Roles editor flags as "Owner-level access" (adding and editing members, editing invitations, adding, editing and deleting roles).
- **Business data lives in tenant tables**, registered in the tenant schema (`TENANT_SCHEMA_NAME`, from `@antelopejs/interface-dms/constants`). A request reads them through `@TenantScopedModel(Model)` (`@antelopejs/interface-dms/tenant-scoped-model`), on the route handler or the `DataController`'s model field; a job or a hook with no request through `GetModel(Model, tenantId)`. A model with no tenant reads the default instance, not the request's workspace. A test reads as two tenants, finds only each one's rows, and is refused another tenant's.
- **One company's data is tenant data**: its clients, numbering, legal notices, bank details and settings live in tenant tables, edited from the app, and the code holds none of them as a constant. With dms-saas, the workspace name and logo are its General settings.
- **Publish tenant data with the tenant id**: a `PublishMessage` about one workspace's data passes `{ tenantId }`, or it wakes the page of every workspace.
- **Every write is audited by the DMS**, shown under Settings > Workspace > Audit log, and you add nothing for it. A table view's `new`, `edit`, `delete`, `archive` and `restore` record one event per record, with the values of the fields `audit: { fields: [...] }` on the `TableView` opts in (default: field names only). Every other write a member's request makes (a custom route, a row action) records the names of the fields it changed, once a DMS guard or auth decorator in the route's parameters (`AuthUser`, `AuthTenantMember`, …) verified the member; a route that checks its credential in its body runs the rest under `runWithRequestPrincipal(ctx.principal, …)` (after a guard, since `principal` is optional) from `@antelopejs/interface-api`. A write no member makes is recorded once its code says who runs it: a cron's work runs inside `runAsCron("<cron name>", work)`, and an automation procedure's outside dms-automation inside `runAsAutomation({ procedureId, runId }, work)` (a dms-automation step needs neither). All of these come from `@antelopejs/interface-dms/audit-trail`, and you record only what the DMS cannot see:
  - an event that is no write (an invoice sent, a contract signed) is `recordBusinessEvent`, a named action with the actor, origin and workspace of the running call, never a made-up update of a field such as `status`;
  - the values of a write the DMS records by name only are one `RecordAuditEvent` (`RecordAuditEvents` for a bulk write) once the write succeeded, spreading `currentAuditSource()` for its workspace, actor and origin (a cron's source is the default workspace: when it records a workspace record it passes the record's `tenantId` after the spread), with no secret value in `before` or `after`. The DMS still records the write itself, so add only the values.

  ```ts
  await sendInvoice(invoice);
  await recordBusinessEvent({
    table: "invoices",
    recordId: invoice._id,
    name: "invoice-sent",
  });

  const source = await currentAuditSource();
  if (source) {
    await RecordAuditEvent({
      ...source,
      table: "invoices",
      recordId: invoice._id,
      action: "update",
      changedFields: ["total"],
      before: { total: 100 },
      after: { total: 120 },
    });
  }
  ```

- **A notification or a mail about an action goes to the people the record names** (the assignee, the owner), the actor left out, through `toUser` / `toUsers`.

## Guard every route

DMS guards some entry points itself and leaves the rest to you. An unguarded route answers anyone who calls it, whatever the page hides.

- **Guarded by DMS**: the `TableViewRoutes.*` routes, the page's layout route, and a custom route declared under a page controller, which inherits the page permission.
- **Guarded by the author**: a `Form`'s `submitUrl`; the `fetchUrl` of a `Chart`, `KpiCard`, `Grid` or `CustomComponent`; the target of a row action, a bulk action or a button; a custom `Controller` route; `DefaultRoutes`; and a custom `DataController` method. Put `@AuthUserWithPermission(<page, block or action>)` on each, or a `RegisterPermission` id checked with `HasPermission`.
- **A `permission` option on an action only hides it** in the UI. The route it calls stays open until it carries the guard.
- **Tenant data needs `@TenantScopedModel`** on the route handler or the `DataController`'s model field, so a guarded route still reads only the caller's workspace.

## The rules

1. **A page is always blocks.** Describe every page on the backend as a tree of DMS blocks: `PeriodSelector`, `Grid` / `GridRow`, `KpiCard`, `TableView`, `Form`, … Each static field and each `.child()` is a line in the roles editor, a `.watch()` target, a `periodScope` subscriber and a node the builder can move. One block that draws the whole screen loses all of that.
2. **Custom = the missing block only.** When a part has no DMS equivalent, build **that block** as a `CustomComponent` and keep everything around it (toolbar, filters, stats, tables) as DMS blocks on the backend. A custom page asked for directly too, as _Custom pages are blocks_ says.
3. **Every custom block carries `.meta()`.** `.meta({ name, description, icon })` in its backend declaration, `name` and `description` as `$` i18n keys added to every locale file. Without it the roles editor shows the raw component name. Every other text (page names, titles, labels) is a `$` key too. Only the UI's own texts are translated: user data (the rows, names and values people typed) shows as it was typed.
4. **Design values live in the design system.** A colour, font, corner radius or shadow the user asks for is a token of the design system in use (`design/` for `default`, `design-systems/<name>/` for another), with or without a mockup. Change it with the `design_*` tools as **dms-builder-mcp** _Design system_ says, or in that folder as **dms-pages** _Design values_ says when the builder MCP does not answer. Spacing has no token: the space between blocks is the `gap` of a `Grid` or the `spacing` of an `HStack` or `VStack`, each a CSS length such as `"1.5rem"`. When neither a token nor a block option holds the value asked for, tell the user the design system has none. Never write any of these values as a class, in the frontend layer's `app.config.ts` or in a stylesheet. A tone a block option names (a badge's `success`, a date's `pastTone`) picks a theme colour and stays a block option.

```ts
// Good: blocks around the one custom block, which carries its metadata
static period = PeriodSelector({ id: "api" });
static kpis = Grid().child("row", GridRow()
  .child("calls", KpiCard({ title: "$api.routes.calls", fetchUrl: "/api/routes/calls", periodScope: "api" })));
static graph = CustomComponent("ApiRouteGraph")
  .options({ fetchUrl: "/api/routes/graph", periodScope: "api" })
  .meta({ name: "$api.routes.graph.name", description: "$api.routes.graph.description", icon: "i-ph-graph" });

// Bad: one component draws the period picker, the KPIs and the graph; no .meta()
static screen = CustomComponent("ApiRoutesScreen");
```

`CustomComponent` comes from `@antelopejs/interface-dms/base/custom` (not the `base` barrel); `.meta()` takes `Partial<ComponentMetadata>` (`name`, `description?`, `icon?`). Every DMS factory sets its own metadata; a custom block is the one place you must.

## When to leave DMS blocks

A custom block is a deviation, and you **propose** it: the user decides, after the path below. It is worth proposing only when one of these holds:

| Leave DMS blocks when                                                                  | Stay on DMS blocks when                                                                                  |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| No block covers the need, even through its options or a composition of blocks          | The difference is spacing, color, radius, font or a minor layout the theme or the block's options handle |
| The interaction model differs: a drag-and-drop canvas, real-time collaborative editing | The DMS block only "looks slightly different" from the mockup                                            |
| The user asked for pixel perfect on **this** element                                   | Another element of the page is custom: a custom block never pulls its neighbours along                   |
| A measured constraint (performance, data volume) the block cannot meet                 | The constraint is a guess, not a measurement                                                             |

## Custom pages are blocks

A **custom page** is a page the user designs, asked for directly, rather than one a table generates. A mockup's `custom: true` sketch is not built: **dms-mockup-build** asks for a re-cut by block. Build a custom page as a tree of DMS blocks (`TableView`, `KpiCard` / `StatGroup`, `Card`, `ResourceForm`, a `ChartCard`, …), and only the parts no block draws as `CustomComponent`s, each through the path below, with its `.meta()` and a permissioned `.action()` per action it takes. A page whose one block is a full-page `CustomComponent` is never the result.

An order details page, say, becomes a header with a status badge, a `TableView` of the items with a totals row (`footer.summary`), and `Card`s for the customer and the shipping. Only a timeline, when no block draws it, is a `CustomComponent`.

## Before any custom block

Run this path before writing a `CustomComponent` or its Vue, one element at a time:

1. **Search the catalog.** With the builder MCP, `builder_catalog`; otherwise the block catalog of the running DMS (`GET /api/block-preview/types`), else `ListBlockTypes()` from `@antelopejs/interface-dms/base/block-types` or the exports of `@antelopejs/interface-dms/base`. Try the block's options first, then a composition of blocks (`Card` + `KeyValueList`, `ChartCard` + a chart, `Grid` of `KpiCard`).
2. **Show the comparison.** With mockup tooling, build or update a mockup through **dms-mockup**: the closest DMS option as the page's tree, the user's design as reference, a sketch of the custom block in the spec; have the user annotate it, and apply the annotations. Without it, write the text table of [REFERENCE.md](REFERENCE.md).
3. **Ask.** One closed question with the asking tool, three options: _Keep the DMS block_ / _Adjust it through its options_ / _Build a custom block_.
4. **Build.** On _Adjust_, change the block's options and update the mockup. Only on _Build a custom block_, build that block alone, under the rules above, with `.meta()`, its Vue written as _A custom block's Vue_ says; the rest of the page stays blocks. The block meets the floor of a DMS block:
   - a skeleton at the block's final size while it loads;
   - an empty state;
   - an error with a retry: a failed request never shows as a 0 or an endless skeleton;
   - theme variables for every colour;
   - the DMS UI controls for its buttons, inputs and menus;
   - transitions of 150 to 250 ms;
   - the dashboard's font and scrollbars.

In **MCP mode** step 4 is out of reach, since the builder tools cannot write Vue: say so, offer the closest DMS composition, and ask whether to turn MCP mode off for that one block.

The path is done when the user has answered for the element. [REFERENCE.md](REFERENCE.md) has worked calls and the fallback table.

### A custom block's Vue

A custom block is composed from the component registry the design context lists (**dms-mockup** _Detect what the project has_), as a mockup `Composition` is: `DmsCardPanel`, `DmsSectionHeader`, `DmsStatGroup`, `DmsMeterBar`, `DmsStatusPill`, `DmsIconWell`, `DmsHStack`, `DmsVStack` and the others it lists, each written by its tag name (`<DmsStatGroup :items="tiers" />`), never imported by path.

- **Atoms draw, your markup arranges.** A card, a title, a figure, a pill, a bar or an icon well is the atom that draws it. Markup of your own is only the layout glue between atoms (a grid, a wrapper), plus a part no atom draws, such as an illustration.
- **Theme values only.** No hex, `rgb()` or `hsl()` colour, and no text size, radius or shadow of your own: a colour is an atom's `tone` or a theme class from the table below, a gap the atom's `spacing` step from the registry (a stack block's `spacing` is a CSS length instead), and your own markup reads the public variables (**dms-mockup** _Sketch variables_). The DMS default has a class for the values markup most often hard-codes, each written in full (a map from a provider to `text-brand-claude`, never a class built from a variable), since Tailwind generates only the class names it reads:

  | Need                                                    | Class                                                                                                                                                                                                       |
  | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | A halo or a glow around a status dot or badge           | `shadow-halo-sm` on a status dot, `shadow-halo` on a badge or an active step, `shadow-halo-lg` on a drop zone, `shadow-halo-xl` on a completed state, or `shadow-glow`, with a text colour (`text-success`) |
  | The edge a pinned table column casts                    | `shadow-edge` (start-pinned), `shadow-edge-end` (end-pinned)                                                                                                                                                |
  | A veil over a photo or a video                          | the `media-overlay` role with an opacity: `bg-media-overlay/60`; `text-on-media-overlay` on it                                                                                     |
  | A channel, a series, a segment or a tier                | the data palette, in order: `bg-data-1` … `bg-data-8`, `bg-data-3/12`, `text-data-3`, `fill-data-3`                                                                                                         |
  | A third-party mark (a provider's or a partner's colour) | `text-brand-<name>`, `bg-brand-<name>/12`: `brand-claude` and `brand-openai` ship; add another as a brand declaration in the design system (**dms-pages** _Design values_)                                  |

- **No raw control.** A Nuxt UI or DMS control, never a bare `<button>`, `<input>`, `<select>` or `<textarea>`. Three controls have no Nuxt UI atom: a whole row that is one button is `DmsRowButton`, a zone files are dropped on is `DmsDropZone` (`accept`, `multiple`, `@select` with the files, `dragging` in its slot), and a radio choice drawn as a row or a tile is `DmsRadioRow` (`v-model`, `value`, `name`, `media`, `leading`, `label` and `description` slots).
- **Lint it.** Run the project's lint on the file after writing it: the frontend layer's ESLint config carries the DMS design-system rules, and it reads classes, `style=`, `:style`, `<style>` blocks and `.css` files. Fix every finding in the code before you call the block built: its message names the class, variable or atom that replaces the value. A value with no token gets one in `design/`. A DMS layer holds no `eslint-suppressions.json` and no lint directive: a finding is fixed, never recorded, budgeted or silenced.
- **Link it to its mockup.** A block built for a mockup `Composition` is linked to it with `mockup_link_component`, as **dms-mockup-build** _`Composition`_ says.

## Design-fidelity protocol

Run it whenever the user hands you a design, mockup or screenshot. When the user wants to iterate on the design before any page exists, run **dms-mockup** instead: it applies this protocol inside the spec.

1. **Frame once.** Before building, ask **one** question with the asking tool:
   - _Pixel perfect_: reproduce the design, custom blocks allowed where nothing matches;
   - _DMS equivalents_: map every component to its closest DMS block silently; an element no block or composition covers still goes through the path;
   - _Component by component_ (**recommended**): decide each visible difference together.
2. **Map** every component of the design to its closest DMS block ([REFERENCE.md](REFERENCE.md) has the mapping table). Differences the right-hand column of the table above lists never trigger a question.
3. **Decide.** _Component by component_: run [the path](#before-any-custom-block) for each visible difference (layout, a missing element, another chart kind), batching several components in one mockup and one question. _Pixel perfect_ answers step 3 of the path for every element, so skip that question but still run step 1: only the parts no block or composition matches become custom.
4. **Build** under the rules above.

The protocol is done when every visibly different component has an answer and every custom block in the page carries `.meta()`.

## Checklist before handing back

A `docs/<path>` link is `https://dms.antelopejs.com/docs/<path>`.

- Every page field and child is a DMS block, except custom blocks the user chose through the path.
- Every page and custom block meets the _UI rules_ of **dms-page-design**: its copy, badges, banners, buttons and custom parts.
- Every page has a `description`, one sentence saying what it is for: copied from its mockup page when it was built from one, else written as **dms-page-design** _Name every page_ says.
- A page that extends another keeps the target's title, icon and description, read from the project, never invented.
- Every `CustomComponent` has `.meta({ name, description, icon })` with `$` keys present in every locale file.
- Every automation node a module registers names itself, its description and each schema property's `title` and `description` with `$` keys present in every locale file (`https://dms.antelopejs.com/docs/modules/automation/extending`).
- An automation action with side effects (email, notification, write) declares `dryRun(input, ctx)`: it checks the input as `execute` would and acts on nothing, so a builder Test run sends nothing (`https://dms.antelopejs.com/docs/backend-services/automation-nodes#test-runs`).
- Locale values escape vue-i18n's special characters as literals (`{'@'}`, `{'{'}`, `{'}'}`, `{'|'}`): a raw `@` or brace breaks the message's compilation (`docs/building/localization`, Special characters).
- Data comes from routes (`fetchUrl`) rather than options computed at registration; a custom block reads its route with `useApiData` (server-rendered, refreshed with the page) and writes with `$authFetch`.
- Verified live, as **dms-builder-mcp** _Verify_ says, or in the browser without the MCP (**dms-project**). The build typechecks `src/` only.
