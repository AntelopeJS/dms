# Mockup file formats

The formats of `mockups/<name>/spec.json` and `mockups/<name>/annotations.json`, for **dms-mockup** and **dms-mockup-build**. `<name>` matches `^[a-z0-9][a-z0-9-]{0,63}$`, and so does every page `id`. Never name a mockup `schema`: `/api/mockup/schema` answers the schema, so that mockup's routes never answer.

## Schema

A running DMS serves the JSON Schema of the spec, built from the blocks of the installed modules, at `GET /api/mockup/schema`, and a two-page example spec that compiles with no issue at `GET /api/mockup/example`: model the pages on it. When the schema and this page disagree, the schema wins.

Fallback with no running DMS: `@antelopejs/dms` ships the same files at `node_modules/@antelopejs/dms/data/mockup-spec.schema.json` and `node_modules/@antelopejs/dms/data/mockup-example/spec.json`, but a project that installs its modules under `.antelope/cache` has no `node_modules/@antelopejs/dms`. When the schema file exists, point the spec's `$schema` at it, so an editor checks the spec as the user types; otherwise leave `$schema` out.

## spec.json

```json
{
  "$schema": "../../node_modules/@antelopejs/dms/data/mockup-spec.schema.json",
  "version": 1,
  "title": "Order desk",
  "modules": ["mailing", "media"],
  "categories": [
    { "id": "sales", "title": "Sales", "icon": "i-ph-storefront" }
  ],
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "Track every order and the revenue it brings.",
      "category": "sales",
      "options": { "theme": "light", "locale": "en", "padding": true },
      "fixtures": {
        "orders": [
          { "_id": "o1", "customer": "Acme", "total": 120, "status": "paid" },
          {
            "_id": "o2",
            "customer": "Globex",
            "total": 87.5,
            "status": "pending"
          }
        ],
        "revenue": {
          "value": 4821000,
          "series": [
            {
              "name": "Revenue",
              "data": [
                { "x": "2026-01-05T00:00:00.000Z", "y": 580000 },
                { "x": "2026-01-06T00:00:00.000Z", "y": 640000 }
              ]
            }
          ]
        },
        "weekly": {
          "series": [
            {
              "name": "Revenue",
              "data": [
                { "x": "2026-01-05T00:00:00.000Z", "y": 3120000 },
                { "x": "2026-01-12T00:00:00.000Z", "y": 2890000 }
              ]
            }
          ]
        }
      },
      "tree": [
        {
          "type": "ChartCard",
          "options": {
            "title": "Revenue",
            "fetchUrl": "fixture:revenue",
            "valueFormat": "currency"
          },
          "children": [
            {
              "id": "chart",
              "type": "ChartArea",
              "options": { "xaxisType": "datetime" }
            }
          ]
        },
        {
          "type": "ChartCard",
          "options": {
            "title": "Revenue per week",
            "fetchUrl": "fixture:weekly",
            "valueFormat": "currency"
          },
          "children": [
            {
              "id": "chart",
              "type": "ChartColumn",
              "options": {
                "xaxisType": "datetime",
                "xAxis": { "datetimeFormat": "dd MMM" }
              }
            }
          ]
        },
        {
          "type": "TableView",
          "options": {
            "fetchUrl": "fixture:orders",
            "caption": "Orders",
            "columns": {
              "customer": {
                "name": "Customer",
                "type": "string",
                "sortable": true
              },
              "total": { "name": "Total", "type": "number", "sortable": true },
              "status": { "name": "Status", "type": "select" }
            }
          }
        },
        {
          "type": "sketch",
          "options": {
            "html": "<div class='map'>Delivery map</div>",
            "css": ".map{height:100%;display:grid;place-items:center}",
            "height": 240,
            "caption": "Live map of the drivers"
          }
        }
      ]
    }
  ]
}
```

- `pages`: the app's pages, as many as the spec's size allows (16 MiB of compact JSON). An empty `pages` is valid: it is how a mockup starts. `options` is optional: `theme` (`light` or `dark`), `locale`, `padding` (default `true`).
- `design` (optional): the design system the mockup draws with, `default` for the `design/` folder or the name of a folder of `design-systems/`, in the page `id` format. Left out, the mockup draws with the platform's design system.
- `spaces` (optional): the devices or audiences whose pages differ, such as a shop's counter, handheld and kiosk, in the order the Studio lists them, each `{ id, title }` with `id` in the page `id` format. One app is one mockup: its spaces sit above its sections, and each page belongs to one space. Make one space per device or audience, never one per role: a manager and a cashier on the same counter share its space. A page's `space` names one; a page without one is in the first space, and a form page a table generates is in the space of the page that opens it. An unknown or repeated id is an issue, and so is a page `space` in a spec with no `spaces`. With two spaces or more, the Studio's diagram shows a Space control that keeps one space's pages, arrows, search results and counts; with one or none, it shows no control.
- `flows` (optional): what each role does, step by step, over the pages, as _Flows_ says.
- `categories` (optional): the menu's sections, in menu order, at most 50, each `{ id, title, icon?, placement? }` with `id` in the page `id` format; `placement: "footer"` pins the section in the sidebar footer, above Modules. A page's `category` names one; a page without one is in the default section, where the dashboards stay. An unknown or repeated id is an issue. The sections follow **dms-page-design** _Group pages into sections_. The viewer's sidebar draws the app's own menu first, inert, then the spec's sections in order, each a label over its pages, the default section under the dashboard's _Pages_ header. The sidebar has no Settings group, as the dashboard's has none: the settings pages are in the settings navigation (_Settings pages_). A spec section never merges into an app section, even one with the same title. A section with no page is left out, except while the user edits in the viewer.
- `modules` (optional): the modules the app installs, as _Modules_ says.
- `entities` (optional): the app's data model, its tables by name, as _Entities_ says.
- `fixtures` (optional, top level): `{ tenants }`, the workspaces of SaaS mode, as _Tenants_ says. It takes no other key.
- `sidebar` (optional): the sidebar widgets, as _Sidebar widgets_ says.
- `topBar` (optional): the top bar's buttons, as _Top bar actions_ says.
- `dock` (optional): the dock's chips, as _Dock widgets_ says.
- `layouts` (optional): up to 10 custom layouts drawn from sketches, as _Layouts_ says.
- `space` (optional, per page): the space the page belongs to, as `spaces` says.
- `module` (optional, per page): the module the page is added to, as _Pages of a module_ says.
- `extends`, `before`, `after` and `order` (optional, per page): the page changes a page the app or a module already has, as _Extending a page_ says.
- `settings` (optional, per page): `"account"`, `"workspace"` or `true` puts the page in that section of the dashboard's Settings, `true` on the settings root, as _Settings pages_ says.
- `layout` (optional, per page): the layout the page is drawn and built in, as _Layouts_ says.
- `data` (optional): the connected database the app reads, `{ connection, access? }`, as _Connection access_ says.
- `states` (optional, per page): the page's other states, each what changes from the page or the window it opens, as _Page states_ says.
- `custom`, `html`, `css` and `height` (optional, per page): a custom page, as _Custom pages_ says.
- `icon`, `description` and `headerActions` (optional, per page): the page header the DMS draws above the blocks, with `title`. `icon` is an icon name (`i-ph-receipt`), `description` one line under the title, `headerActions` the header's buttons, each `{ label, icon?, color?, variant?, target?, confirm? }`, as _Header buttons_ says. Every page needs a description, one sentence saying what it is for: a page with none, or a blank one, is a warning at `/pages/<i>`, and the build writes the description into the page's `PageController`. Give every page an icon too, as **dms-page-design** _Name every page_ says. A page that `extends` another is exempt: the viewer draws the target's title, icon and description, as _Extending a page_ says.
- `fixtures` (per page): a key (`^[A-Za-z0-9_-]{1,64}$`) to any JSON value, the data the page's blocks read, to a `$generate` object that the server turns into rows ([Generated fixtures](#generated-fixtures)), or to the rows of an entity, `{ entity, rows }` ([Entity fixtures](#entity-fixtures)).
- `tree`: the page's blocks, top to bottom, in the `DmsBlockPreview` tree format below.
- `menu`, `parent` and `route` (optional, per page): a sub-page, such as a list's detail page, as _Links and sub-pages_ says.
- `livePage` and `liveRoutes` (optional, per page): set when the AI converts a live page into a mockup (`mockup_from_page`, with `into` for an existing mockup), which also fills `icon` and `description` from it, `livePage: { ref, version }` and `liveRoutes` a fixture key to the live route it stands for. A converted page's data blocks read samples shaped as each block reads them, and the viewer draws it on its fixtures only: the preview never reads live data. **dms-mockup-build** reads them.
- `source` (optional): what created the spec: `claude-code` or `codex` for the harness, or `chat` for the host's chat. The host can override the value the harness sets.
- `built` (optional): written by **dms-mockup-build** after a build, `{ at, pages }`: `at` an ISO date, `pages` one `{ path, title? }` per page built, `path` its dashboard path.

The envelope is strict: a key this page does not list is an issue.

## Modules

`modules` lists the modules the app installs. A mockup draws only the pages it adds or changes: an installed module's own pages are never drawn. The sidebar's **Modules** button, as on the dashboard, opens a store of them in the viewer, one card per module. An entry is one of:

- **A catalog module**: a string, its id in the module store catalog. `mockup_module_catalog` lists the catalog ids: never write one from memory. The spec never describes it. Once the project runs it, the viewer reads what it registers from the DMS runtime registries, the ones the real menu is built from: its root, its pages, its page extensions, its settings pages, its sidebar widgets, and whether it makes the app multi-tenant (`tenancy`, as `saas` does: _Tenants_). A catalog module the project does not run is a warning at `/modules/<index>` naming the command that adds it, and provides nothing until it is installed (_Installing the modules_).
- **A custom module**: `{ id, title, icon?, description? }`, a module of the app's own, built as the local module `modules/<id>` of the project, which registers its root (_Pages of a module_). `id` matches `^[a-z0-9][a-z0-9-]{0,63}$` and is no catalog id, and `icon` defaults to `i-ph-squares-four`. It takes no other key, and no list of pages: each page names its module.

```json
{
  "version": 1,
  "modules": [
    "saas",
    "mailing",
    { "id": "fleet", "title": "Fleet", "icon": "i-ph-truck" }
  ],
  "pages": [
    {
      "id": "vehicles",
      "title": "Vehicles",
      "description": "Every vehicle of the fleet and its driver.",
      "module": "fleet",
      "tree": []
    },
    {
      "id": "seat-quota",
      "title": "Members",
      "extends": "settings.workspace.members",
      "before": "table",
      "tree": [
        {
          "id": "seats",
          "type": "KpiCard",
          "options": { "title": "Seats", "staticValue": 8 }
        }
      ]
    }
  ]
}
```

### The module catalog

`mockup_module_catalog` (read-only, allowed in MCP mode) answers `{ modules }`, each `{ id, package, category, description?, installed, provides? }`. `description` is the package's npm description, absent when npm cannot say. `installed` says whether the project runs the module. An installed module's `provides` is read from the DMS runtime registries: `root` (its `RegisterModule`: `id`, `title`, `icon?`, `description?`), `pages` (each `{ id, title, icon?, description?, category?, blocks }`, `blocks` the keys of its blocks), `extensions` (each `{ name, target }`), `settings` (each `{ id, title, icon?, kind, category? }`, `kind` `category` or `page`) and `tenancy` when it owns a tenant access gate. A module that is not installed provides nothing yet. Titles stay as registered, an i18n key (`$saas.billing.title`) included. The tool reads the one catalog loader the spec's validation reads: the remote catalog of `store.catalogUrl` when the project configures one and it answers, else the catalog `@antelopejs/dms` ships at `data/module-store/catalog.json`. An id that catalog lacks is an issue. Without the tool, read that file: it gives each module only `{ id, package, icon, category }`.

### Installing the modules

Installing changes the project's `antelope.config.ts` and its dependencies, so it waits for the user's word. `mockup_install_modules` with `{ "mockup": "<name>", "approved": true }` installs each catalog module the spec lists that the project does not run. With `approved` false or absent it refuses and runs nothing: ask the user first, naming the modules and their packages, and pass `true` only after a yes. It answers `{ ok, modules: [{ id, package, outcome, command?, detail? }], next? }`, `outcome` being `installed`, `failed` (with the install's last output as `detail`), `skipped` (a module `antelope.config.ts` already declares but the backend does not run, whose warning says how to enable or start it) or `running`. It runs as the module store's one operation, so it is refused, with nothing installed, while the store is busy: call it again once the store is free. Do what its `next` says: the installed modules register their pages, settings and tenancy when they load, and the mockup reads them then, with no change to the spec. It needs Full access, so MCP mode refuses it: the user installs from the viewer instead. The viewer's module store has the same step: the card of a module the project does not run says **Not installed** and offers **Install**, which asks for a confirmation.

### Pages of a module

A page with `module: "<id>"` is added to that module, a catalog or a custom one, as long as `modules` lists it. It is built as a page under the category `modules.<id>`: at the module's root, `/modules/<id>`, which only the platform owner reaches. The spec page sets no `category`. A sub-page of such a page, by `parent`, sits in the same module. A page that roles other than the owner open goes in the app's sections instead.

A custom module is built as the local module `modules/<id>`: one `CreateLocalModule` step of `builder_configure_project` registers its root, and each page built under the category `modules.<id>` is written there.

```json
{
  "op": "CreateLocalModule",
  "id": "fleet",
  "path": "modules/fleet",
  "root": {
    "id": "fleet",
    "title": "Fleet",
    "icon": "i-ph-truck",
    "description": "Vehicles and the drivers who use them."
  }
}
```

### Extending a page

A page with `extends: "<page id>"` changes a page the app or an installed module already has, and is no page of its own. `<page id>` is the full dotted id of that page: `settings.workspace.members`, `saas.billing`, `orders.list`. Its blocks are the ones a `@RegisterPageExtension("<page id>")` class injects into that page; the mockup holds only them, never a copy of the target's own blocks.

- `before` or `after` (optional, not both): the anchor on the target page the blocks go before or after, as `.before(anchor)` or `.after(anchor)`: a static field name or a dotted path, such as `table` or `content.tasks`. With neither, the blocks are appended after the target's own.
- `order` (optional number): orders the extensions that land at the same spot, as `.order(n)`, the lower first; a missing `order` is `0`.

The viewer draws the **real** target, live: the page as the project serves it, its real blocks reading their own routes, with the mockup's blocks inserted as the runtime inserts extensions. Around each block the target declares, in its order, come the pages whose `before` names it, the block, then the pages whose `after` names it; a dotted anchor lands among that block's children; the pages with no anchor come after the target's last block. Within one place, the pages go by `order`, then page `id`, then spec order. An anchor names a block the target declares, never one another module's extension injects. A real block has no pointer: nothing edits or comments on it. A comment or an edit on a mockup block reaches the page that holds it.

Several pages may extend one target. The viewer draws the target once, as the first extending page in the spec: its `id` and header buttons are that page's, and its title, icon and description are the target's, as the project registers them. The extending page's own are the fallback when no running module registers the target, so give it the target's: read the target's `title`, `icon` and `description` from the project (`mockup_module_catalog` `provides.pages` or `provides.settings` for a page of a catalog module, `builder_list_pages` or `builder_page_structure` for a page of the app), never invent them. An `extends` page needs no description of its own.

Two warnings say what the viewer could not place, each with its fix:

| Problem                                                                                                                                                                               | Pointer                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| A `before` or `after` naming no block the target declares (the message lists the ones it does): the viewer draws the blocks at the end, and a dotted one is dropped by the built page | `/pages/<index>/before` or `/after` |
| An `extends` no running module registers: the viewer draws the page's blocks alone. Install the module that registers it, or name a page the project has                              | `/pages/<index>/extends`            |

A target in a catalog module the mockup lists and the project does not run gets no second warning: the module's own warning says so. The menu lists an extended page by its target: one starting with `settings.` in the settings navigation, in the place of the entry it extends, one starting with the id of a listed module in that module, any other in the app's menu under the first extending page's `category`. A sub-page of an extending page, by `parent`, sits in the same settings section or module.

### Module issues

| Problem                                                                   | Pointer                                                          |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| An id the catalog does not list (the message lists the known ones)        | `/modules/<index>`                                               |
| A module listed twice, catalog or custom                                  | `/modules/<index>`, or `/modules/<index>/id` for a custom module |
| A custom module whose `id` is a catalog id                                | `/modules/<index>/id`                                            |
| A `module` that no listed module has                                      | `/pages/<index>/module`                                          |
| A page with `module` and `extends`                                        | `/pages/<index>/extends`                                         |
| A page with `module` that sets `category`                                 | `/pages/<index>/category`                                        |
| A `before`, `after` or `order` on a page that extends nothing             | `/pages/<index>/before`, `/after` or `/order`                    |
| A page that sets `before` and `after`                                     | `/pages/<index>/after`                                           |
| An `extends` naming a page of the spec: a mockup changes its pages itself | `/pages/<index>/extends`                                         |

An `extends` names a page of the spec by its `id` or by the full id the build gives it, such as `modules.fleet.vehicles`, `ops.orders` or `settings.notifications`.

A catalog module the project does not run is a warning at `/modules/<index>`, not an issue: its message names the install and its `fix` names `mockup_install_modules` with the user's approval, or the module's removal from `modules`. A module `antelope.config.ts` disables, or declares while the backend does not run it, is a warning that says to enable it or to read the backend log. While `antelope.config.ts` does not load, the warning of a module that does not run holds the file's error and says to fix it, and `mockup_install_modules` installs nothing.

`mockup_read_spec` names the package of each catalog module when it reads the whole spec or `/modules`. `GET /api/mockup/<name>` gives each module as one of: `{ kind: "custom", id, title, icon, description? }`; `{ kind: "catalog", installed: false, id, package, icon, title, description?, command }` for a module the project does not run; `{ kind: "catalog", installed: true, id, package, icon, title, description?, tenancy?, root?, pages, extensions, settings }`, read from the DMS registries, for one it runs. **dms-mockup-build** installs each `package` the project lacks, with the user's approval.

## Entities

`entities` is the app's data model: its tables by name (`^[A-Za-z0-9_-]{1,64}$`, as are field names), each `{ fields, tenantScoped?, rows? }` and no other key. Declare an entity, then point fixtures at it, or give it `rows` of its own. **Database** in the viewer's top bar draws them as a diagram (an arrow per `ref`, labelled with the column) and lists their rows, 25 to 100 per page. Over a `data.connection` it draws that database's tables and columns, read through the DMS's database catalog, with no rows. The viewer draws both itself: a mockup needs no `@antelopejs/dms-database`.

```json
{
  "version": 1,
  "entities": {
    "customers": {
      "fields": { "name": { "type": "string" }, "email": { "type": "email" } },
      "rows": [
        { "id": "c1", "name": "Acme Corp", "email": "billing@acme.example" },
        { "id": "c2", "name": "Globex", "email": "ap@globex.example" }
      ]
    },
    "orders": {
      "tenantScoped": true,
      "fields": {
        "id": { "type": "number" },
        "customerId": { "type": "ref", "to": "customers" },
        "total": { "type": "price" },
        "status": {
          "type": "enum",
          "values": ["pending", "in_transit", "delivered"]
        },
        "placedAt": { "type": "date" }
      }
    }
  },
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "Every order with its customer and total.",
      "tree": [
        {
          "type": "TableView",
          "options": {
            "fetchUrl": "fixture:orders",
            "caption": "Orders",
            "columns": {
              "total": {
                "name": "Total",
                "type": "number",
                "display": { "kind": "price", "currency": "EUR", "unit": "minor" }
              },
              "status": { "name": "Status", "type": "select" }
            }
          }
        }
      ],
      "fixtures": {
        "orders": {
          "entity": "orders",
          "rows": [
            {
              "id": 1042,
              "customerId": "c1",
              "total": 12050,
              "status": "pending",
              "placedAt": "2026-11-13"
            }
          ]
        }
      }
    }
  ]
}
```

`id` is every row's key: left out, it is `{ "type": "string" }`; declare it for another type. `tenantScoped: true` gives each tenant its own rows: the entity gets a `tenantId` string field right after `id` unless it declares one. `rows` is the entity's own rows, checked as a fixture's are and listed first in the viewer's database: no block reads them, since a block reads its page's fixtures. Give them to an entity no page fixture points at, such as a `ref` target no page lists:

```json
{
  "customers": {
    "fields": { "name": { "type": "string" } },
    "rows": [
      { "id": "c1", "name": "Acme" },
      { "id": "c2", "name": "Nordic Tools" }
    ]
  }
}
```

A field is `{ type }` with exactly the keys its type takes; a missing or extra key is an issue. `null` is a valid value of every type.

| `type`    | Keys                         | A row value                                       |
| --------- | ---------------------------- | ------------------------------------------------- |
| `string`  |                              | a string                                          |
| `number`  |                              | a finite number                                   |
| `price`   |                              | a whole number of minor units: 12050 is €120.50   |
| `boolean` |                              | `true` or `false`                                 |
| `date`    |                              | a string `Date.parse` reads, such as `2026-11-13` |
| `email`   |                              | a string shaped like `name@host.tld`              |
| `url`     |                              | an absolute URL                                   |
| `enum`    | `values`, one string or more | one of `values`                                   |
| `ref`     | `to`, an entity name         | the `id` of a row of `to`, a string or a number   |

### Entity fixtures

A page fixture `{ "entity": "<name>", "rows": [...] }`, both keys and no other, holds rows of an entity. Every reader gets `rows`, as if the fixture were the array: a block's `fixture:<key>`, the fixture routes and a sub-page's route. An object with an `entity` field and no `rows` stays a plain record. Several fixtures, on one page or several, can point at one entity: the viewer joins their rows by `id`, the first row of an `id` winning.

Each check is an issue at its pointer, and the spec still draws:

- a `ref`'s `to`, or a fixture's `entity`, that names no entity;
- a row field the entity does not declare, or a value of the wrong type, in a fixture or in the entity's own `rows` (`/entities/<entity>/rows/<n>/<field>`);
- a `ref` value that is no `id` of the target's rows, checked once the target has rows (ids compare as text, so `7` and `"7"` match).

A `ref` without `to`, an `enum` without `values` or with an empty list, and an entity fixture without `rows` or with another key do not parse.

Two warnings, each with its `fix`, name data the mockup lacks:

| Problem                                                                                                                                               | Pointer              |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| An entity with no rows: it holds none and no page fixture points at it, so the viewer's database lists it empty                                       | `/entities/<entity>` |
| Once the spec has an entity, a block that writes rows (_Connection access_) whose `fetchUrl` names no entity fixture, on its page or an ancestor page | the block's node     |

A `ResourceForm` with no such `fetchUrl` writes to the entity of the `TableView` whose `formContainer.pages` opens its page.

## Tenants

A mockup whose `modules` list an installed module with `tenancy` (`saas`; `mockup_module_catalog` answers it in the module's `provides`) is in SaaS mode: there is no toggle, and the app is SaaS because it installs that module. A tenancy module the spec lists and the project does not run provides no tenancy yet: install it (_Installing the modules_). SaaS mode views the app as one tenant: a workspace switcher over the sidebar, in the look of the module's own, lists `fixtures.tenants`, the first one active until the user picks another, each fixture of a tenant-scoped entity shows only the rows whose `tenantId` is the active tenant's, and a banner counts the rows hidden. With no tenant listed, SaaS mode draws no switcher and changes no row. `&tenant=<id>` opens the viewer on that tenant. Removing the module from `modules` leaves SaaS mode.

`fixtures.tenants` lists the workspaces, each `{ id, name, plan? }`, `id` a non-empty string and the value the rows' `tenantId` holds.

```json
{
  "version": 1,
  "modules": ["saas"],
  "fixtures": {
    "tenants": [
      { "id": "acme", "name": "Acme Logistics", "plan": "Pro" },
      { "id": "nordic", "name": "Nordic Freight", "plan": "Starter" }
    ]
  },
  "entities": {
    "orders": {
      "tenantScoped": true,
      "fields": { "total": { "type": "price" } }
    }
  },
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "The orders of the active workspace.",
      "tree": [
        {
          "type": "TableView",
          "options": {
            "fetchUrl": "fixture:orders",
            "caption": "Orders",
            "columns": {
              "total": {
                "name": "Total",
                "type": "number",
                "display": { "kind": "price", "currency": "EUR", "unit": "minor" }
              }
            }
          }
        }
      ],
      "fixtures": {
        "orders": {
          "entity": "orders",
          "rows": [
            { "id": "o1", "tenantId": "acme", "total": 12000 },
            { "id": "o2", "tenantId": "nordic", "total": 8000 }
          ]
        }
      }
    }
  ]
}
```

A tenant id listed twice is an issue at `/fixtures/tenants/<n>/id`. When `fixtures.tenants` is there, a row of a tenant-scoped entity whose `tenantId` names no tenant is an issue at `/pages/<i>/fixtures/<key>/rows/<n>/tenantId`.

## Nodes

A node is `{ type, options?, children? }`; a child also takes `id`, `slot` (a `Tab` or `Card` slot) and `colSpan` (inside a `GridRow`). `type` is a block type of the catalog (it wins over a `componentName`) and `options` its factory options, with two exceptions:

- An option that holds a block, such as a `ChartCard`'s `chart`, is a child whose `id` is the option's name.
- A `Form` with `sections` keeps every field in `fields`, and each section lists its fields by id in `fieldIds`.

Name every child with an `id`: the builder and the roles editor key blocks by name. Vertical bars whose categories are dates or weeks (revenue per week) are a `ChartColumn` with `xaxisType: "datetime"`, `xAxis.datetimeFormat` (`dd MMM`) and its `x` values ISO timestamps: without the datetime axis and the timestamps, the week labels read as amounts. `valueFormat` and `currencyCode` go on the wrapping `ChartCard`, never on the chart, which ignores them. A `ChartBar` draws horizontal bars, forces a category axis and stays bare: no datetime option, and inside a card its labels read `NaN`. A block that only shows a figure can take its `static*` options (`staticValue`, `staticDelta`) in place of a fixture.

- **Fixture reference.** Any string option of the form `fixture:<key>`, at any depth, reads that key of the page's `fixtures`. Use it for every `fetchUrl`, so the block draws data with no route.
- **Page link.** Any string option of the form `page:<id>`, at any depth, links to that spec page, as _Links and sub-pages_ says.
- **`TableView`** takes the options of `TableView.fromSource`: `fetchUrl: "fixture:<key>"` naming an array of rows, a `caption`, and `columns` keyed by row field, each with its `name` and its `type`, a data type id (`string`, `number`, `date`, `boolean`, `select`, …). A data type that takes options gets them in the column's `typeOptions`: `company_number` needs `{ "country": "BE" }` (or `FR`), `code` takes `{ "language" }` (`text` by default), `array` lists the fields of each item, `{ "of": { "sku": "string", "quantity": { "type": "number", "label": "Qty" } } }`, and `relation` and `cascader_relation` pick their rows from a fixture, `{ "rows": "fixture:people", "keyMapping": { "label": "name" } }` (a cascader's `keyMapping` is `{ label, value, parent }`); the cells of a relation column hold the related row, an object holding the label key. A column whose type cannot be built is an issue that says what it lacks. Paging, search, sort, tabs, quick filters, views and the board work over the fixture. A table with no `caption`, or a blank one, is an issue and its write is refused, except on a page with `livePage`. A column takes a `display`, and the table its board, tabs and views, as _Tables_ says. On a page with a `route`, a table lists the rows that belong to the open row with `routeParamFilters`, as _Tables on a record page_ says. A table with tabs, `quickFilters`, `routeParamFilters` or `queryParamFilters` needs `capabilities.filter` when you write `capabilities` explicitly (the rule of `assertSourceFilters`, interface-dms `base/table-view/source.ts`); without `capabilities` the mockup compiler sets `filter: true` and validation passes.
- **`Matrix`** takes the options of `Matrix()` over a fixture, as `TableView` does: `fetchUrl: "fixture:<key>"` naming an array of rows, `columns` keyed by row field, each a table column with `editable: false` to shut it to edits, `rowIdKey`, `labelKey`, `capabilities`, `pageSize`, `tabs`, `defaultSort`, `realtimeTopic`, `saveMode`, `review`, `undoSeconds` and `conflicts`. `saveUrl: "fixture:<key>"` names the fixture the changed cells are sent to, which keeps nothing; without it the grid is read-only and a `saveMode` shows no save bar.
- **`ResourceForm`** takes its `mode`, its `fields` and `fetchUrl: "fixture:<key>"` naming the record object or an entity fixture, with no `submitUrl`. The spec check reads an entity fixture as the form's record: its first row, or an empty record while it holds none, so a `new` form needs no row. `mode` is `view` on a detail page, which shows the record read-only, `edit` on an edit page and `new` on a new page. A `new` form starts empty and has its save bar, which keeps nothing: `fetchUrl` names the fixture its save lands in, and the form reads no record from it. On a table's row pages (`formContainer.pages`), a details page whose form is not in `mode: "view"`, or an edit page whose form is, is an issue.
- **Sketch.** `{ "type": "sketch", "options": { "html", "css"?, "height"?, "caption"?, "states"? } }`, with no children, as _Sketches_ says.
- **`Composition`.** `{ "type": "Composition", "options": { "tree": <node> } }`, or `{ "type": "Composition", "options": { "uses": "<name>", "props"?: { … } } }` for a named composition, with no children, as _Compositions_ says.

## Compositions

A custom part composed from the project's component registry, which the design context of the first `mockup_*` answer of a session lists, generated from the same contract the validator checks. The project's theme applies to it by itself, light and dark.

```json
{
  "id": "loyalty",
  "type": "Composition",
  "options": {
    "tree": {
      "component": "DmsCardPanel",
      "props": { "variant": "elevated" },
      "children": [
        {
          "component": "DmsSectionHeader",
          "props": { "title": "Loyalty programme" }
        },
        {
          "component": "DmsMeterBar",
          "props": {
            "segments": [{ "value": 65, "tone": "primary", "label": "Bronze" }],
            "legend": true
          }
        }
      ]
    }
  }
}
```

- A node is `{ component, props?, children?, slots? }`: `component` a name of the registry, `props` only the props it lists, each with a value it allows, `children` nodes or plain strings for the `default` slot, and `slots` `{ "<slot>": [nodes] }` for its other slots.
- No HTML, CSS, colour value or CSS variable: a colour is an atom's `tone`, a gap an atom's `spacing` step from the registry (not the CSS length a stack block's `spacing` takes). A colour no tone gives (a gold tier, a brand illustration) stays out of the tree and goes in the list of what is missing, as SKILL.md step 2 says.
- A **named composition** of the project (`design/components/<name>.json`, listed in the design context with its props) is reused with `{ "type": "Composition", "options": { "uses": "<name>", "props": { … } } }`, only the props it declares: every block that uses it follows an edit of it. `mockup_convert_to_component` makes a `Composition` drawing its own tree into one, as SKILL.md step 2 says. `options` holds `tree` or `uses`, never both, and `props` only with `uses`.
- Every write checks the tree: an unknown component, prop, value or slot is an error at its path, and the preview draws a node out of its contract as an issue in its place.

## Tables

A `TableView` takes the features **dms-page-design** _Tables_ decides, in the names `TableView` gives them:

```json
{
  "id": "orders-table",
  "type": "TableView",
  "options": {
    "fetchUrl": "fixture:orders",
    "caption": "Orders",
    "columns": {
      "customer": { "name": "Customer", "type": "string", "sortable": true },
      "status": {
        "name": "Status",
        "type": "select",
        "filterable": true,
        "sortable": true,
        "display": {
          "kind": "badge",
          "items": [
            { "value": "pending", "label": "Pending", "tone": "warning" },
            { "value": "paid", "label": "Paid", "tone": "success" },
            { "value": "refunded", "label": "Refunded", "tone": "error" }
          ]
        }
      },
      "total": {
        "name": "Total",
        "type": "number",
        "sortable": true,
        "display": { "kind": "price", "currency": "EUR", "unit": "minor" }
      }
    },
    "tabsFrom": { "column": "status" },
    "grouped": { "groupByField": "status", "order": "items" },
    "defaultDisplay": "grouped",
    "views": {
      "items": [
        {
          "id": "large",
          "label": "Large orders",
          "count": true,
          "sort": [{ "field": "total", "desc": true }]
        }
      ],
      "layout": "strip"
    }
  }
}
```

- **Column `display`**, one of:
  - a badge, `{ "kind": "badge", "items": [{ "value", "label", "tone" }] }`, on a `string` or `select` column: a `select` column carries its values this way. `tone` is `neutral`, `primary`, `secondary`, `success`, `warning`, `error` or `info`;
  - a price, `{ "kind": "price", "currency": "EUR", "unit": "minor" }`, on a `number` column, with an ISO 4217 code and the unit its values are in: `minor` for whole minor units (12050 draws €120.50), `major` for decimal amounts. Write the unit on every price;
  - a rating (1 to 5) is a badge, with a tone per value (1 and 2 `error`, 3 `warning`, 4 and 5 `success`), never a cell display;
  - a cell display, `{ "type", "options"? }`, `type` one of `identity`, `pills`, `relative_date`, `indicator`, `status_pill`, `two_line`, `progress`, `sparkline`, `duration`, `bytes`, `string` and `mono`, such as `{ "type": "identity", "options": { "subtitleField": "email" } }`.
- **`tabsFrom`**, `{ "column" }`: "All", then one tab per badge item, in its tone. The column is `filterable` with a badge `display`, and the table has no `tabs`. Hand-written `tabs` colour a tab with `textColor` and `iconColor`; any other key, `color` included, is an issue.
- **`kanban`**, `{ "groupByField", "columnMaxHeight"? }`, on a badge, `boolean` or `status` column. Its cards do not move in a mockup.
- **`grouped`**, `{ "groupByField", "by"?, "order"?, "collapsible"?, "count"? }`, on a `sortable` column; `by` is `value`, `day` or `week`, and `day` and `week` need a `date` column. `order`, with `by: "value"` only, is `"items"`, the groups following the column's badge items, or a non-empty list of values in the order wanted.
- **`inlineEdit`**, `true` or `{ "inputs": "hover" | "always" }`: a click on a simple cell edits it in the grid, as a real `TableView` does; it needs the `edit` row action. The save keeps nothing.
- **`footer`**, `{ "countLabel"?, "hint"?, "legend"?, "summary"? }`: `legend` names a `select` column, whose items the footer lists with their colours; `summary` is a list of figures `{ "label", "op", "field"?, "format"? }`, `op` `sum` (with the `field` to add up) or `count`, computed over every row the table lists, filters and search included. A figure has no `where` rule in a mockup.
- **Cards**: `"displays": [{ "id": "table" }, { "id": "cards" }]` and `"card": { "fields": [...] }`.
- **`defaultDisplay`**, `mobileDisplay` and a view's `display` name a display the table offers: `table`, `cards`, `kanban` or `grouped`.
- **`views`**, `{ "items", "layout"?, "defaultView"?, "userViews"? }`, each view `{ "id", "label", "icon"?, "count"?, "filters"?, "sort"?, "display"?, "density"? }`: a filter `{ "accessorKey", "mode", "value" }` (`mode` `is`, `include`, `greater_than`, …) on a `filterable` column, a sort `{ "field", "desc"? }` on a `sortable` one.

The Builder's `builder_map_resources` holds the same settings under its own names; only `display` matches the proposal's shape as it is:

| Spec                                 | `builder_map_resources`                |
| ------------------------------------ | -------------------------------------- |
| the page's `title` and the `caption` | the resource's `title`                 |
| the page's `category`                | the resource's `category`: its ref     |
| `tabsFrom: { column }`               | the resource's `tabs: { column }`      |
| `kanban.groupByField`                | `tableOptions.kanban.groupBy`          |
| `grouped.groupByField`               | `tableOptions.grouped.groupBy`         |
| `grouped.order`                      | `tableOptions.grouped.order`           |
| `cards` in `displays`, `card.fields` | `tableOptions.cards.fields`            |
| `defaultDisplay`                     | `tableOptions.defaultDisplay`          |
| a view filter's `accessorKey`        | `tableOptions.views` filter's `column` |
| a view sort's `field`                | `tableOptions.views` sort's `column`   |

`mobileDisplay`, a cell display and a hand-written `tabs` have no counterpart there.

## Links and sub-pages

A string option `page:<id>`, at any depth of a block's options, links to the spec page of that id; an id no page has is an issue. It goes wherever a block takes a URL or a route:

- a row action's, a toolbar button's or a header button's `target`: `rowActions.custom[].target`, `customButtons[].target` and the page's `headerActions[].target`, `{ "type": "page", "url": "page:<id>" }`;
- a tab's `to`, a `NavCardGrid` or `TopListCard` item's `to`, a `StatGroup` cell's `to`, a card head action's `to`;
- a `Form`'s `backTo` and `redirectOnSuccess`;
- an `<a href="page:<id>">` in a sketch, as _Sketches_ says.

A sub-page is a page with a `parent`, the `id` of another page (no loop): a list's detail page, or a custom form page. `"menu": false` leaves it out of the sidebar, which lights its nearest listed parent while it is open. `"route": ":<name>"` (it needs a `parent`) makes it show one row: on it, `fixture:<key>` naming an ancestor's rows reads the row whose `_id`, else `id`, is the parameter, and the first row stands in when no link names one. A sub-page reads the fixtures of its ancestors it does not hold itself.

```json
{
  "version": 1,
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "Every order, with a link to its details.",
      "fixtures": {
        "orders": {
          "$generate": {
            "fields": {
              "_id": "id",
              "customer": "company",
              "total": { "money": [4000, 90000] }
            }
          }
        }
      },
      "tree": [
        {
          "id": "orders-table",
          "type": "TableView",
          "options": {
            "fetchUrl": "fixture:orders",
            "caption": "Orders",
            "columns": {
              "customer": { "name": "Customer", "type": "string" },
              "total": {
                "name": "Total",
                "type": "number",
                "display": { "kind": "price", "currency": "EUR", "unit": "minor" }
              }
            },
            "rowActions": {
              "custom": [
                {
                  "label": "Open",
                  "icon": "i-ph-arrow-right",
                  "isDefault": true,
                  "target": { "type": "page", "url": "page:order" }
                }
              ]
            },
            "customButtons": [
              {
                "label": "Report",
                "icon": "i-ph-chart-bar",
                "target": { "type": "page", "url": "page:report" }
              }
            ]
          }
        }
      ]
    },
    {
      "id": "order",
      "title": "Order",
      "description": "One order with its customer and total.",
      "menu": false,
      "parent": "orders",
      "route": ":id",
      "tree": [
        {
          "id": "order-form",
          "type": "ResourceForm",
          "options": {
            "mode": "view",
            "fetchUrl": "fixture:orders",
            "backTo": "page:orders",
            "fields": [
              { "id": "customer", "label": "Customer", "type": "string" },
              { "id": "total", "label": "Total", "type": "number" }
            ]
          }
        }
      ]
    },
    {
      "id": "report",
      "title": "Order report",
      "description": "A printable summary of one order.",
      "menu": false,
      "parent": "orders",
      "tree": []
    }
  ]
}
```

A row action's link passes the row's id, read at the table's `rowIdKey` (`_id` by default). A custom row action marked `isDefault: true` opens when the row is double-clicked. A link from a page with a route to its own sub-page with a route keeps the row; any other link opens the sample row.

### Tables on a record page

A table on a page with a `route` lists only the rows that belong to the open row with `routeParamFilters`, `{ "<param>": { "field", "mode"? } }`, as a real `TableView` does: the key is the page's route parameter without its colon, `field` the row field that holds the open row's id, `mode` `is` by default. On the `order` page above, the order's lines:

```json
{
  "id": "order-lines",
  "type": "TableView",
  "options": {
    "fetchUrl": "fixture:lines",
    "caption": "Lines",
    "columns": {
      "ref": { "name": "Reference", "type": "string" },
      "qty": { "name": "Quantity", "type": "number" }
    },
    "routeParamFilters": { "id": { "field": "orderId" } }
  }
}
```

`fixture:lines` names every line, of the page or of an ancestor, each with its `orderId`; the table, its tabs and its counts show those of the open row, the sample row until a link names one. Each of these is an issue:

- a `routeParamFilters` key on a page with no `route`, or a key other than its route parameter;
- `routeParamFilters` or `queryParamFilters` on a table whose `capabilities` set `filter: false`;
- a fixture key written with a query, such as `fixture:lines?orderId={{params.id}}`: a fixture key takes no query.

`queryParamFilters`, `{ "<param>": { "field", "mode"?, "visible"?, "label"? } }`, filters by a parameter of the page's URL query, which in the viewer is the viewer's own query, `?record=` (the row a link names) included. A key the viewer reads itself (`page`, `width`, `data`, `state`, `fixtures`, `mode`, `component`, `store`, `focus`) is an issue. To follow the open row, use `routeParamFilters`.

## Table forms

A mockup table is read-only: an action is on only when `rowActions` writes it, `add`, `edit` or `details`, each `true` or a row action config such as `{ "rule": { "field": "status", "equals": "draft" } }`. `formContainer` says where the forms open, as in the real `TableView`; **dms-page-design** _Records, forms and links_ picks it:

- `{ "type": "modal", "size"? }`, the default when `formContainer` is left out, `size` `sm` to `5xl` or `full` (default `xl`), or `{ "type": "drawer", "direction"? }`, from the `bottom` (the default) or the `right`: the add, edit and details forms are generated from the table's columns, the details form read-only, as the real `TableView`'s, and saving keeps nothing. `pages.new`, `pages.edit` and `pages.details` take their `displayName` and `description` only.
- `{ "type": "page", "pages": { ... } }`: each action on opens a spec page, `{ "urlSlug": "page:<id>", "customPage": true }`, which holds the custom form or the detail view, a `ResourceForm` in the page's `mode`. The edit and details pages need a `route`.

```json
{
  "version": 1,
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "Every order, with its add, edit and details forms.",
      "fixtures": {
        "orders": [{ "_id": "o1", "customer": "Acme", "total": 120 }]
      },
      "tree": [
        {
          "id": "orders-table",
          "type": "TableView",
          "options": {
            "fetchUrl": "fixture:orders",
            "caption": "Orders",
            "columns": {
              "customer": { "name": "Customer", "type": "string" },
              "total": { "name": "Total", "type": "number" }
            },
            "rowActions": { "add": true, "edit": true, "details": true },
            "formContainer": {
              "type": "page",
              "pages": {
                "new": { "urlSlug": "page:order-new", "customPage": true },
                "edit": { "urlSlug": "page:order-edit", "customPage": true },
                "details": { "urlSlug": "page:order", "customPage": true }
              }
            }
          }
        }
      ]
    },
    {
      "id": "order-new",
      "title": "New order",
      "description": "Create an order.",
      "menu": false,
      "parent": "orders",
      "tree": []
    },
    {
      "id": "order-edit",
      "title": "Edit order",
      "description": "Change an order's customer or total.",
      "menu": false,
      "parent": "orders",
      "route": ":id",
      "tree": []
    },
    {
      "id": "order",
      "title": "Order",
      "description": "One order, read-only.",
      "menu": false,
      "parent": "orders",
      "route": ":id",
      "tree": [
        {
          "id": "order-details",
          "type": "ResourceForm",
          "options": {
            "mode": "view",
            "fetchUrl": "fixture:orders",
            "fields": [
              { "id": "customer", "label": "Customer", "type": "string" },
              { "id": "total", "label": "Total", "type": "number" }
            ]
          }
        }
      ]
    }
  ]
}
```

### Field groups and sections

A column's `group` and the table's `columnGroups` group the generated forms' fields, as `@Column({ group })` and `@ColumnGroup(id, config)` do: each group `{ label, description?, orientation?, order? }`, keyed by its id, gathered where its first column stands. A generated form has no sections.

```json
{
  "id": "customers-table",
  "type": "TableView",
  "options": {
    "fetchUrl": "fixture:customers",
    "caption": "Customers",
    "columns": {
      "name": { "name": "Name", "type": "string", "order": 1 },
      "email": {
        "name": "Email",
        "type": "string",
        "order": 2,
        "group": "contact"
      },
      "phone": {
        "name": "Phone",
        "type": "string",
        "order": 3,
        "group": "contact"
      }
    },
    "columnGroups": {
      "contact": { "label": "Contact", "orientation": "horizontal" }
    },
    "rowActions": { "add": true, "edit": true, "details": true },
    "formContainer": { "type": "drawer", "direction": "right" }
  }
}
```

A `ResourceForm` or a `Form` lists its `fields` once, with field groups `{ id, label?, fields }` among them, and splits them into `sections`, each `{ id, label, description?, icon?, fieldIds }` naming the ids of the fields it holds, with `sectionNav` `side`, `jump` or `none`:

```json
{
  "id": "customer-details",
  "type": "ResourceForm",
  "options": {
    "mode": "view",
    "fetchUrl": "fixture:customers",
    "sectionNav": "jump",
    "fields": [
      { "id": "name", "label": "Name", "type": "string" },
      {
        "id": "contact",
        "label": "Contact",
        "fields": [
          { "id": "email", "label": "Email", "type": "string" },
          { "id": "phone", "label": "Phone", "type": "string" }
        ]
      }
    ],
    "sections": [
      {
        "id": "general",
        "label": "General",
        "icon": "i-ph-identification-card",
        "fieldIds": ["name", "contact"]
      }
    ]
  }
}
```

## Archive mode

`"archiveMode": true` draws the table as the real one in archive mode: a _Show archived_ toggle, Archive and Edit on the rows not archived, Restore on the archived ones. It draws no Duplicate or Delete. A row is archived when its `isArchived` is `true`; a fixture with no `isArchived` gets its last quarter archived. `archivedCountLabel` is the count while the archived rows show, `{count}` standing for their number. `rowActions.archive` or `rowActions.restore` at `false` turns one off. Either turned on without `archiveMode` is an issue.

```json
{
  "id": "invoices-table",
  "type": "TableView",
  "options": {
    "fetchUrl": "fixture:invoices",
    "caption": "Invoices",
    "columns": {
      "number": { "name": "Number", "type": "string" },
      "total": { "name": "Total", "type": "number" }
    },
    "archiveMode": true,
    "archivedCountLabel": "{count} archived invoices",
    "rowActions": { "edit": true, "details": true },
    "formContainer": { "type": "drawer", "direction": "right" }
  }
}
```

## Header buttons

A page's `headerActions` are the buttons right of its title, each a subset of the real `PageHeaderButton`, so the build copies it as written:

```json
"headerActions": [
  { "label": "New order", "icon": "i-ph-plus", "target": { "type": "page", "url": "page:order-new" } },
  {
    "label": "Close the day",
    "color": "warning",
    "variant": "outline",
    "target": { "type": "page", "url": "page:closing" },
    "confirm": {
      "title": "Close the day?",
      "description": "Open orders move to tomorrow.",
      "confirmLabel": "Close it",
      "cancelLabel": "Keep it open",
      "impact": [{ "icon": "i-ph-receipt", "label": "Open orders", "count": 4 }]
    }
  },
  { "label": "Export", "icon": "i-ph-download-simple" }
]
```

- `color` is a tone (`neutral`, `primary`, `secondary`, `success`, `warning`, `error`, `info`), `variant` one of `solid`, `outline`, `soft`, `ghost` and `link`.
- `target` is `{ "type": "page", "url": "page:<id>" }` or `{ "type": "state", "state": "<name>" }`. The first opens that page of the mockup, and an id no page has is an issue at its `url`. The second draws that state of the same page, such as the modal a _New order_ button opens, and a name the page's `states` lacks is an issue at its `state`. Every other target (an API call, a quick action, an external link) is code: leave `target` out and say what the button does in the conversation, so the build can wire it.
- `confirm` is the fixed dialog the button asks in first: `title`, and optionally `description`, `params`, `icon`, `color`, `confirmLabel`, `cancelLabel`, `impact` (`{ icon, label, count? }` per dependent the action affects), `blocked`, `confirmText` and `confirmTextCaseInsensitive`. Confirming opens the target, when the button has one. A dialog the server words (`{ from }`), its `fields` and its `component` are code.
- A button with neither draws and does nothing, as a look-only button.

## Page states

A page draws its base state; `states` names its others, each what a person sees or can do there that the base does not show: a step of a flow, a refusal, a result, an empty list, an open window. A state is what changes from the page, never a copy of it. A loading screen or a generic error is no state: the DMS draws those itself.

```json
{
  "id": "orders",
  "title": "Orders",
  "description": "Every order of the shop.",
  "headerActions": [
    { "label": "New order", "icon": "i-ph-plus", "target": { "type": "state", "state": "new-order" } }
  ],
  "fixtures": { "orders": [{ "customer": "Ada", "total": 42 }] },
  "tree": [
    {
      "id": "list",
      "type": "TableView",
      "options": {
        "fetchUrl": "fixture:orders",
        "caption": "Orders",
        "columns": { "customer": { "name": "Customer", "type": "string" }, "total": { "name": "Total", "type": "number" } }
      }
    }
  ],
  "states": {
    "empty": {
      "title": "No order yet",
      "description": "A new shop sees how to take its first order.",
      "changes": [{ "op": "replace", "path": "/fixtures/orders", "value": [] }]
    },
    "new-order": {
      "title": "New order",
      "window": {
        "type": "modal",
        "title": "New order",
        "tree": [{ "type": "Form", "options": { "fields": [{ "id": "customer", "label": "Customer", "type": "string" }] } }]
      }
    }
  }
}
```

- A name matches `^[a-z][a-z0-9-]{0,31}$` and is not `default`, which is the page itself. A page holds as many states as it needs, and no sketch of the page may hold a state of the same name: that is an issue at the state.
- `title` (up to 80 characters) names the state; `description` (up to 300) says in one sentence when a person sees it.
- `changes` is a JSON Patch (RFC 6902) applied to the page: `add`, `remove`, `replace`, `move`, `copy` or `test`, each `path` under the page's `tree`, `fixtures`, `headerActions`, `html`, `css` or `height`. A change elsewhere, or one that does not apply, is an issue at the change. The state draws the patched page under the rules of the page itself, so a block it adds is checked as one the page writes, at its pointer under `changes`. A state that changes `fixtures` reads its own copy of them; the page keeps its own.
- `window` opens a window over the page, the page patched by `changes` when the state has some: `type` is `modal` (centred over a dimmed page), `drawer` (along the page's end, over a dimmed page), `popover` (under the page header, the page left as it is) or `panel` (a side panel along the page's end, the page left as it is); `title` names it; `description` (optional) is one line under its title; `tree` holds its blocks, in the page's tree format and under its rules.
- A state needs `changes` or `window`: one with neither is an issue.
- On a custom page, `states` keeps the sketch's markup by name as _Sketches_ says, and a state written as an object is a page state as above.

The viewer draws each state: the page editor's _States of the page_ picker, the diagram's badge under the page, which unfolds its states below it, and the customer file's page. A comment pinned while a state is drawn keeps it as its `state`; a pin on a block the state adds or its window holds lands on the page. **dms-mockup-build** builds each state as the page's code that reaches it.

## Flows

`flows` holds what each role does, step by step: one flow per task a person carries out, such as a seller taking back an item. A step names a page and one of its states and copies nothing of them, so a changed page changes every flow that walks through it.

```json
{
  "flows": [
    {
      "id": "take-back",
      "role": "Seller",
      "chapter": "Sell",
      "title": "Take back an item",
      "description": "A seller takes back an item a customer returns and pays the customer back.",
      "rules": ["No refund without the invoice."],
      "steps": [
        { "page": "sales", "text": "Nora finds the sale of the item." },
        { "page": "sales", "state": "refund", "text": "Nora pays the customer back." }
      ],
      "branches": [
        {
          "after": 1,
          "when": "Invoice lost",
          "steps": [{ "page": "customers", "text": "Nora finds the sale from the customer's file." }]
        }
      ]
    }
  ]
}
```

- `id` is in the page `id` format, once per mockup: a repeated id is an issue.
- `role` (up to 60 characters) names who does it, as the people of the app name their job; `chapter` (up to 80) names the part of that role's work it belongs to. The Studio lists the flows by role, then by chapter, each in the order its first flow comes in `flows`.
- `title` (up to 80) says what the person does as a short phrase; `description` (up to 300) says in one sentence what the flow is for.
- `rules` (optional) lists the rules the person follows on the way, each one sentence up to 300 characters, which the Studio shows in full.
- `steps` holds at least one step. A step's `page` is the id of a page of the mockup, or the full id of a page the mockup draws without holding it (`settings.user.profile`), which is never reported gone; its `state` (optional) the name of one of that page's states, left out for the page itself, and its `text` one sentence up to 300 characters of what the person does there, naming them.
- `branches` (optional) holds the steps a person takes instead when something happens: `after` is the number of the main step it leaves from, 1 for the first and at most the number of steps, or it is an issue; `when` (up to 80) says what happens, which the Studio shows after _If_; `steps` holds at least one step.
- A step whose page or state the mockup no longer has stays in the flow and is a warning at its `page` or `state`; the Studio marks its flow To review. Propose the page or state that does the step now, and write it once the user agrees.

The viewer's Flows tab lists the flows by role and chapter and draws the steps of the chosen one side by side, each its page in its state, with each branch on a row of its own below.

## Connection access

A mockup over a connected database names the connection and its access at the top level, `access` being `read` (the default) or `read-write`, as `builder_mapping` answers it:

```json
{
  "version": 1,
  "title": "CRM desk",
  "data": { "connection": "crm", "access": "read" },
  "pages": []
}
```

With `read`, each option that writes rows is an issue at its pointer, and the save is refused: on a `TableView`, `rowActions` `add`, `edit`, `delete`, `archive`, `restore` or `duplicate` turned on, `archiveMode: true` and `kanban.draggable: true`; a `ResourceForm` in any `mode` but `view`. `rowActions.details` and an action at `false` stay allowed. With `read-write`, or no `data`, nothing is restricted, and the mockup proposes the write actions that **dms-page-design** _Records, forms and links_ decides from each relation's `writes`. **dms-external-database** _Connection access_ says when the access may change.

## Sketches

A sketch is the static HTML and CSS of one custom part, drawn hatched, outlined and labelled _Custom_. Keep it to the element alone; the blocks around it stay blocks. Cut sketches by block when the mockup is made: one `sketch` node per block the part stands for, never one sketch for several blocks for the build to cut.

- The frame is transparent, with no margin or padding on the document: the sketch draws its own card and its own padding.
- `html` is required; `height` is 80 to 3000 px (default 320); `caption` (up to 200 characters) says what the part does.
- It runs in a sandbox with no script: the spec refuses `<script>`, embedding elements, `on*` handlers, `<meta http-equiv>`, `@import`, `javascript:` and `vbscript:` URLs, any `url()` that is not a `data:image/` URL or an `#anchor`, any `src` that is not a `data:image/` URL, any `href` that is not an `#anchor` or a page link, and any `target` the sketch writes.
- **Page link.** `<a href="page:<id>">`, on an HTML `<a>`, links to that spec page; an id no page has is an issue at the sketch's `html`. The link is followed in the viewer's Preview only: while editing, a click on the sketch selects it.
- **States.** `states` maps a name to another markup of the same part, drawn in place of `html` with the same `css`, `height` and `caption`, such as its empty list or a result. A name matches `^[a-z][a-z0-9-]{0,31}$` and is not `default`, which is `html` itself. Each is checked as `html` is, page links included. A state of the whole page, such as an open window, is a page state (_Page states_). The viewer's _State_ picker draws one, and a comment pinned while a state is drawn keeps its `state`.

```json
{
  "version": 1,
  "pages": [
    {
      "id": "orders",
      "title": "Orders",
      "description": "Every order, with the delivery map.",
      "tree": [
        {
          "id": "delivery",
          "type": "sketch",
          "options": {
            "html": "<ol class=\"steps\"><li>Ordered</li><li>Packed</li></ol><a href=\"page:order\">Open the order</a>",
            "css": ".steps{display:flex;gap:.75rem}",
            "height": 160,
            "caption": "Delivery journey",
            "states": {
              "empty": "<p>No delivery yet.</p>",
              "error": "<p role=\"alert\">The carrier did not answer.</p>"
            }
          }
        }
      ]
    },
    {
      "id": "order",
      "title": "Order",
      "description": "One order and its delivery.",
      "menu": false,
      "parent": "orders",
      "tree": []
    }
  ]
}
```

## Custom pages

A page with `"custom": true` is one whole-page sketch, drawn inside the real layout. Do not write one: a mockup cuts a custom page by block as it is made (a `sketch` node in `tree` for each block a part stands for), and the build refuses a custom page. The format stays so an older mockup still opens: the sidebar and the page header stay the dashboard's own, fed by its `title`, `icon`, `description` and `headerActions`. It takes the sketch's `html` (required), `css`, `height` (80 to 3000 px, default 800) and markup `states` at the page's level, under the rules of _Sketches_, and its `tree` is absent or `[]`. An `html`, `css` or `height` on a page of blocks is an issue, and so is a state written as markup: a page of blocks writes its states as _Page states_ says. A comment on a custom page is a comment on the page.

```json
{
  "version": 1,
  "pages": [
    {
      "id": "board",
      "title": "Board",
      "description": "The cards to work on today.",
      "icon": "i-ph-kanban",
      "custom": true,
      "html": "<div class=\"lanes\"><section><h2>To do</h2><a href=\"page:card\">Fix the invoice</a></section></div>",
      "css": ".lanes{display:grid;grid-template-columns:repeat(3,1fr);gap:1rem}",
      "height": 1200,
      "states": { "empty": "<p>No card yet.</p>" }
    },
    {
      "id": "card",
      "title": "Card",
      "description": "One card of the board.",
      "menu": false,
      "parent": "board",
      "tree": []
    }
  ]
}
```

## Settings pages

A page with `settings` is a page of the dashboard's Settings, not of the app's menu. `settings` names the section it is filed in, and the build files it under a category of `@antelopejs/interface-dms/page`:

| `settings`    | Section                 | Built under                 | Full id                   | Path                       |
| ------------- | ----------------------- | --------------------------- | ------------------------- | -------------------------- |
| `"account"`   | Account, the user's own | `accountSettingsCategory`   | `settings.user.<id>`      | `/settings/user/<id>`      |
| `"workspace"` | Workspace, the team's   | `workspaceSettingsCategory` | `settings.workspace.<id>` | `/settings/workspace/<id>` |
| `true`        | The settings root       | `settingsCategory`          | `settings.<id>`           | `/settings/<id>`           |

Every Account page opens to every member with no role (`memberAccess`), so file there only a page of the user's own data; a Workspace page needs a role's grant, as the real ones do. Any other value is an issue. The page sets no `category`, `module` or `extends`; each is an issue at `/pages/<i>/settings`. A sub-page of it, by `parent`, sits in the same section. A technical setting the app adds beside the DMS's own (notifications, an integration, an API key) goes here. Business settings (the company's details, numbering, taxes, payment terms) are a section of `categories` instead, as **dms-page-design** _Group pages into sections_ says: its `id` is never `settings`, and it comes last in `categories`, with `placement: "footer"`. A block added to a settings page a module or the DMS already has is an `extends` page on that page's id (`settings.workspace.members`), never a settings page of its own.

```json
{
  "version": 1,
  "entities": {
    "notificationPrefs": {
      "fields": {
        "email": { "type": "boolean" },
        "digest": { "type": "string" }
      }
    }
  },
  "pages": [
    {
      "id": "notifications",
      "title": "Notifications",
      "icon": "i-ph-bell",
      "description": "Choose which alerts the team gets.",
      "settings": "workspace",
      "fixtures": {
        "prefs": {
          "entity": "notificationPrefs",
          "rows": [{ "id": "prefs", "email": true, "digest": "daily" }]
        }
      },
      "tree": [
        {
          "id": "prefs-form",
          "type": "ResourceForm",
          "options": {
            "mode": "edit",
            "fetchUrl": "fixture:prefs",
            "fields": [
              { "id": "email", "label": "Email alerts", "type": "boolean" },
              { "id": "digest", "label": "Digest", "type": "string" }
            ]
          }
        }
      ]
    }
  ]
}
```

A settings page that names no `layout` is drawn in the `settings` layout, beside the **real** settings navigation: a group per category the DMS runtime registers, such as Account and Workspace, with the pages modules file there (dms-saas's Billing under Workspace) and then the spec's pages of that section, then the group of the pages filed directly under the root with the spec's `true` pages. A section the real menu lacks gets its own group. A page that extends a real settings page takes that entry's place and is drawn in the layout the real page is served in. A real settings page the mockup does not change, and the Settings overview, draw as the dashboard serves them; they are no page of the spec, so nothing on them is edited or commented. The user menu's **Settings** entry opens the Settings overview. A `layout` the page names wins, as a real settings page that opts out of `SettingsLayout` does.

Before adding a settings page, read the real settings the project has (`list_pages`, the ids that start with `settings.`; `mockup_module_catalog` `provides.settings`; `builder_list_pages`): a setting that belongs on a page there is an `extends` page on it, with the target's title, icon and description, never a new settings page beside it. A field added to the user's profile is an `extends` page on `settings.user.profile`, the real Profile page of the Account section, never a second Profile page.

## Layouts

A page's `layout` is the layout the real page is built in, and the viewer draws the page in it. Without one, the page takes the dashboard frame (`default`), and a settings page the `settings` layout. It is one of:

| `layout`    | Factory of `@antelopejs/interface-dms/base/layouts` | Draws                                                                                            | `options`                               |
| ----------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------- |
| `default`   | `DefaultLayout()`                                   | The sidebar, the top bar and the page header, the blocks across the panel                        | `fullWidth`, `hideHeader`, `fillHeight` |
| `form-page` | `FormPageLayout()`                                  | The same frame, the blocks in a readable column                                                  | `hideHeader`, `fillHeight`              |
| `settings`  | `SettingsLayout()`                                  | The same frame, the settings navigation beside the page                                          | `hideHeader`, `fillHeight`              |
| `empty`     | `EmptyLayout()`                                     | No sidebar, top bar or page header: the app logo and theme toggle above the page, a footer below | `hideBrand`, `hideFooter`, `fillHeight` |

Write a name (`"layout": "form-page"`), or `{ "type": "<name>", "options": { ... } }` with the factory's boolean options. `hideHeader` leaves out the page header, its buttons with it. `fullWidth: false` keeps the blocks in a column. `fillHeight` makes the page fill the frame, its last block taking the height left. `hideBrand` leaves out the logo and the theme toggle, `hideFooter` the footer. An option the layout does not take is an issue, and so is `layout` inside the page's `options`. The page's `headerActions` stand for the factory's `headerActions`. The `empty` layout draws no page header and `EmptyLayout()` takes no `headerActions`, so leave them out of a page in it.

The logo, the theme toggle and the footer do not respond in the viewer. The settings navigation does: its entries open their pages, and the user menu's **Settings** entry opens the Settings overview. Leave a page in the `empty` layout through the viewer's **Pages** tab, its Overview or a `page:` link. A table's generated form pages take no layout from their table's page. `mockup_from_page` does not read a live page's layout: set `layout` on a converted page by hand when it has one.

A layout none of these draws (a kiosk frame, a page with a side panel) is a **custom layout**: declare it once in the top-level `layouts`, and each page that wants it names it with `"layout": { "type": "custom", "id": "<id>" }`, with no `options`. A custom layout is a deviation, proposed as **dms-best-practices** _Before any custom block_ says: only when no built-in layout and its options draw the frame.

- `id` matches `^[a-z0-9][a-z0-9-]{0,63}$` and is unique among the layouts; `title` names the layout, `description` is optional.
- `dashboard` (default `true`): `true` keeps the dashboard's sidebar, top bar and page header around the page; `false` leaves all three out, as `empty` does.
- `header`, `aside` and `footer`, at least one: each a sketch `{ html, css?, height? }` under the rules of _Sketches_, drawn above, beside and under the page. `height` is 32 to 1200 px, by default 64 for a header, 480 for an aside and 48 for a footer. The `aside` also takes `width`, 120 to 480 px (default 280), and `side`, `start` or `end` (the default).

```json
{
  "version": 1,
  "layouts": [
    {
      "id": "kiosk",
      "title": "Kiosk",
      "dashboard": false,
      "header": {
        "html": "<div class=\"bar\">Store 12 · Counter</div>",
        "css": ".bar{padding:1rem;font-weight:600}",
        "height": 64
      },
      "aside": {
        "html": "<div class=\"cart\">Cart: 3 items</div>",
        "width": 320,
        "side": "end"
      },
      "footer": { "html": "<div class=\"bar\">Need help? Call 555-0100</div>" }
    }
  ],
  "pages": [
    {
      "id": "new-order",
      "title": "New order",
      "description": "Create an order on a page of its own.",
      "layout": "form-page",
      "tree": []
    },
    {
      "id": "counter",
      "title": "Counter",
      "description": "The counter terminal staff take orders at.",
      "layout": { "type": "custom", "id": "kiosk" },
      "tree": []
    },
    {
      "id": "terminal",
      "title": "Terminal",
      "description": "The full-screen payment terminal.",
      "layout": {
        "type": "empty",
        "options": { "hideBrand": true, "fillHeight": true }
      },
      "tree": []
    }
  ]
}
```

| Problem                                                                    | Pointer                                    |
| -------------------------------------------------------------------------- | ------------------------------------------ |
| A layout whose `id` another layout has                                     | `/layouts/<index>/id`                      |
| A layout with none of `header`, `aside` and `footer`                       | `/layouts/<index>`                         |
| A region's markup or CSS the sketch check refuses (the region draws empty) | `/layouts/<index>/<region>/html` or `/css` |
| A page whose custom layout no layout has (the message lists the ids)       | `/pages/<index>/layout/id`                 |

## Sidebar widgets

`sidebar.widgets` sketches up to 10 widgets of the dashboard's sidebar that no module provides yet, such as a plan card or a help box, drawn in order below the dashboard's own widgets on every page. Each is `{ id, title?, html, css?, height? }`: `id` matches `^[a-z0-9][a-z0-9-]{0,63}$` and is unique among the widgets, `title` is its caption, `height` is 80 to 1200 px (default 120), and `html` and `css` follow the rules of _Sketches_. A widget cannot be selected or commented in the viewer: edit it in `spec.json`.

```json
{
  "version": 1,
  "sidebar": {
    "widgets": [
      {
        "id": "plan",
        "title": "Your plan",
        "html": "<div class=\"plan\"><strong>Pro</strong><span>3 of 10 seats left</span></div>",
        "css": ".plan{display:flex;flex-direction:column;gap:.25rem;padding:.625rem}",
        "height": 96
      }
    ]
  },
  "pages": []
}
```

## Top bar actions

`topBar.actions` sketches up to 6 buttons of the dashboard's top bar that no module provides yet, such as an inbox or a help button, drawn in order on every page after the dashboard's own header actions. Each is `{ id, icon, label, badge?, target?, popover? }`: `id` matches `^[a-z0-9][a-z0-9-]{0,63}$` and is unique among the actions, `icon` is an icon name and `label` the tooltip and the accessible name, both required. `badge` is `"dot"` or a count of 1 or more drawn on the icon. A click does one thing, so each action has exactly one of `target` and `popover`, and both or neither is an issue at the action:

- `target` is `{ "type": "page", "url": "page:<id>" }`, as _Header buttons_ says: the click opens that page in the viewer, and an id no page has is an issue at its `url`.
- `popover` is `{ html, css?, height? }`: the click opens that sketch under the button. `height` is 80 to 600 px (default 240), and `html` and `css` follow the rules of _Sketches_.

An action cannot be selected or commented in the viewer: edit it in `spec.json`.

```json
{
  "version": 1,
  "topBar": {
    "actions": [
      { "id": "inbox", "icon": "i-ph-tray", "label": "Inbox", "badge": 3, "target": { "type": "page", "url": "page:inbox" } },
      {
        "id": "help",
        "icon": "i-ph-question",
        "label": "Help",
        "popover": { "html": "<p class=\"tip\">Press ? for shortcuts</p>", "css": ".tip{margin:0;padding:.75rem}", "height": 96 }
      }
    ]
  },
  "pages": []
}
```

## Dock widgets

`dock.widgets` sketches up to 6 chips of the dashboard's dock that no module provides yet, such as a sync status, drawn in order on every page after the app widgets of the installed modules. Each is `{ id, icon, label, badge?, html, css?, height?, popover? }`: `id` matches `^[a-z0-9][a-z0-9-]{0,63}$` and is unique among the widgets, `icon` and `label` (the chip's tooltip and accessible name) are required, and `badge` is only `"dot"`. `html`, `css` and `height` are the card the chip unfolds on hover or focus: `height` is 80 to 600 px (default 120), and `html` and `css` follow the rules of _Sketches_. `popover` is `{ html, css?, height? }` too (`height` 80 to 600, default 240): a second sketch the click on the chip opens beside it. A widget cannot be selected or commented in the viewer: edit it in `spec.json`.

```json
{
  "version": 1,
  "dock": {
    "widgets": [
      {
        "id": "sync",
        "icon": "i-ph-arrows-clockwise",
        "label": "Sync status",
        "badge": "dot",
        "html": "<p class=\"sync\">Last sync 2 min ago</p>",
        "css": ".sync{margin:0;padding:.625rem}",
        "popover": { "html": "<p>3 files waiting</p>", "height": 96 }
      }
    ]
  },
  "pages": []
}
```

## Generated fixtures

A fixture value `{ "$generate": { "rows"?: number, "fields": { "<key>": <Kind> } } }` makes the server fill the rows, so you type the field list and not the data. `rows` is 1 to 200, default 8. The rows are the same on every read for one mockup, page and key.

`Kind` is one of:

- `"id"`, `"name"`, `"email"`, `"company"`, `"city"`, `"text"`, `"date"` (in the last 30 days, so a "This week" view has rows), `"boolean"`;
- `{ "number": [min, max] }`, or `{ "money": [min, max] }`, a whole number of minor units between bounds in minor units too (`[4000, 90000]` is €40 to €900);
- a non-empty array of strings: one value per row (use it for statuses and categories).

```json
"fixtures": {
  "orders": {
    "$generate": {
      "fields": {
        "_id": "id",
        "customer": "company",
        "total": { "money": [4000, 90000] },
        "status": ["paid", "pending", "refunded"]
      }
    }
  }
}
```

`fixture:orders` then reads 8 rows. A value that must read true (a KPI headline, a total another page repeats) is a plain JSON fixture, read through `fixture:<key>` like generated rows; keep series and item lists out of `static*` options, so each block's options stay flat. A hand-written date stays as written.

## Fixture shapes

A block reads the value of its `fixture:<key>` as written, so the value has the block's own shape. A `KpiCard` or `ChartCard` fixture's `delta` and `previousValue` show on the built page only when it has a `PeriodSelector`: give them only on a page that has one, and leave them out elsewhere. Only a `TableView` reads an array of rows (and so a `$generate` fixture); every other block below reads an object, and an array there draws no data. An amount is a whole number of minor units: a `KpiCard`, `ChartCard` or `TopListCard` figure with `valueFormat: "currency"` (4821000 reads €48,210), and a `KeyValueList` `money` value (58800 reads €588.00).

| Block                                                                           | Shape of the fixture                                                                                                                                                                                 | Example                                                                                                                    |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `KpiCard`                                                                       | `{ value, delta?, previousValue?, sparkline?, caption? }`                                                                                                                                            | `{ "value": 48210, "delta": 12.4, "previousValue": 42900, "sparkline": [5, 6, 8] }`                                        |
| `ChartCard` (its chart child reads it)                                          | `{ value?, delta?, previousValue?, series, comparisonSeries? }`, `series` a list of `{ name, data }`, never bare `{ x, y }` points; a donut or pie child draws the first series, `x` the slice label | `{ "value": 1512, "series": [{ "name": "Orders", "data": [{ "x": "Web", "y": 928 }, { "x": "Mobile app", "y": 354 }] }] }` |
| Chart blocks (`ChartArea`, `ChartDonut`, …) on their own, outside a `ChartCard` | `{ series }`: named series, or one `{ x, y }` point per group; a donut or pie reads one series, `x` the slice label                                                                                  | `{ "series": [{ "x": "Paid", "y": 62 }, { "x": "Pending", "y": 25 }, { "x": "Refunded", "y": 13 }] }`                      |
| `TopListCard`                                                                   | `{ items }`, each `{ id, title, value, description?, valueLabel?, delta?, sparkline?, icon?, avatar?, to? }`                                                                                         | `{ "items": [{ "id": "p1", "title": "Pro plan", "value": 320, "description": "Subscriptions" }] }`                         |
| `StatGroup`                                                                     | `{ items }`, each `{ eyebrow, value, detail?, detailTone?, icon?, tone?, to? }`                                                                                                                      | `{ "items": [{ "eyebrow": "Open orders", "value": 42, "detail": "+5 today", "icon": "i-ph-receipt" }] }`                   |
| `TableView`                                                                     | an array of rows keyed by the column fields, each with an `_id` (or `id`); `$generate` and an entity fixture fit                                                                                     | `[{ "_id": "o1", "customer": "Acme", "total": 120, "status": "paid" }]`                                                    |
| `ResourceForm`                                                                  | one record object keyed by the form's field ids, or an entity fixture, whose first row the spec check reads as the record                                                                            | `{ "customer": "Acme", "total": 120, "status": "paid" }`                                                                   |
| `ActivityFeed`                                                                  | `{ items, count? }`, each `{ title, date?, time?, meta?, detail?, icon?, tone?, unread?, to? }`                                                                                                      | `{ "items": [{ "title": "Order paid", "date": "2026-01-06T09:30:00Z", "icon": "i-ph-check" }] }`                           |
| `KeyValueList`                                                                  | `{ items }`, each `{ label, value, type?, detail?, tone?, to?, currency?, unit? }`                                                                                                                   | `{ "items": [{ "label": "Plan", "value": "Pro" }] }`                                                                       |
| `NavCardGrid`                                                                   | `{ items }`, each `{ title, icon, to, description?, state?, stateTone?, tag?, readout?, badge?, badgeTone? }`                                                                                                            | `{ "items": [{ "title": "Orders", "icon": "i-ph-receipt", "to": "page:orders" }] }`                                        |
| `Meter`                                                                         | `{ value, max?, segments?, hint?, valueLabel? }`                                                                                                                                                     | `{ "value": 7, "max": 10, "hint": "Seats used" }`                                                                          |

## Writing in steps

A mockup is written live, in saves small enough to show a change each. A save redraws the preview in under a second.

1. Create the mockup with its menu sections when it has them (a mockup starts from the current app: the viewer's one already holds its pages, each linked with `livePage`, and one written with `pages: []` gets them from `mockup_from_page`): `mockup_write_spec` with `{ "mockup": "<name>", "spec": { "version": 1, "title": "Order desk", "source": "claude-code", "categories": [{ "id": "sales", "title": "Sales", "icon": "i-ph-storefront" }], "pages": [] } }`. Each page added then names its `category`. An app whose pages serve several devices or audiences writes its `spaces` in the same call (`"spaces": [{ "id": "counter", "title": "Counter" }, { "id": "handheld", "title": "Handheld" }]`), and each page added names its `space` too.
2. To change an existing page, `mockup_from_page` with `{ "pageRef": "/orders", "into": "<name>" }` converts it into the mockup at its real section and order (`replace: true` converts again a page already in it); never copy it by hand, and refresh a linked page the same way or with the viewer's **Sync from build**. Otherwise add a page as a skeleton, its blocks titled and its data generated: `mockup_patch_spec` with `{ "mockup": "<name>", "patch": [{ "op": "add", "path": "/pages/-", "value": { "id": "orders", "title": "Orders", "description": "Every order with its customer and total.", "fixtures": { "orders": { "$generate": { "fields": { "customer": "company", "total": { "money": [4000, 90000] } } } } }, "tree": [{ "id": "orders-table", "type": "TableView", "options": { "fetchUrl": "fixture:orders", "caption": "Orders", "columns": { "customer": { "name": "Customer", "type": "string" }, "total": { "name": "Total", "type": "number", "display": { "kind": "price", "currency": "EUR", "unit": "minor" } } } } }] } }] }`.
3. Fill a section: one patch of 2 or 3 operations on the blocks that belong together, `replace` on a node's `options` or `add` at `/pages/<i>/tree/-`, `<i>` the page's index.

A patch applies whole or not at all: a failed one leaves the spec as it was, so fix it and send it again. An input refused as not parseable JSON never reached the mockup: split it into two smaller patches instead of sending it again. After an `add` or `remove` that shifts a node, re-read the pointers you still use with `mockup_read_spec` (`{ "mockup": "<name>", "path": "/pages/0/tree" }`), never with a `test` operation or a temporary key.

## Validation

`mockup_write_spec` with `{ "mockup": "<name>", "spec": { … } }`, or `mockup_patch_spec` with `{ "mockup": "<name>", "patch": [ RFC 6902 operations ] }`, validates the resulting spec, writes `spec.json` when it holds, and answers `{ ok, done, errors, warnings }`, each error `{ path, message }` and each warning `{ path, message, fix }`. A refused spec answers `ok: false`; a bad name, a failed patch operation or a missing target answers a tool error. Nothing is written in either case. A **warning** never refuses the save: it names what the spec likely does not show as meant, a page with no description, a fixture its block cannot draw (a series in the wrong shape, a list block's bare array, a `delta` on a page with no `PeriodSelector`), a `TableView` `quickFilters` field whose column has no values to pick (the toolbar leaves it out), a `ResourceForm` `mode` other than `new`, `edit` or `view` (the mockup draws the form editable), a key a block does not know, an extension anchor or target the project lacks, or a catalog module the project does not run. Its `fix` is the exact change that clears it, often a JSON Patch operation. `done` is `true` only when the write landed and no warning is left: the mockup is not done while it reads `false`, so apply each `fix` and patch again until `done: true`. Without that tool, `GET /api/mockup/<name>` answers the compiled state: `pages`, a `revision` that grows on each good read, `issues` (`{ path, message }`) and `warnings` (`{ path, message, fix }`), `path` a JSON pointer into `spec.json` (`/pages/0/tree/1/children/0/options/title`). The spec validates when `issues` and `warnings` are both empty; the viewer's issues badge turns green only then, and its warnings badge lists each warning with its fix and opens the block it is on. A node with bad options still draws what it can, so a page that looks right can still hold issues: read them. An issue that names a value outside an enum's allowed values lists them: use the closest one, say so in your reply (a badge tone `pink` becomes `warning`), and ask the user only when none is close.

## The preview

`/studio/<name>` on the running DMS (`ajs project dev`, dev only) draws the spec and redraws it on every save; `?page=<id>` opens one page and `&width=mobile` the phone width (`desktop` by default). The user clicks an element there to comment on it.

## PDF export

`mockup_export_pdf` prints the mockup to `mockups/<name>/export.pdf`, as the viewer's **Export PDF** button does: a cover with the title, the date, the counts of pages, modules and entities and the contents grouped by module; one sheet per page, the app's own pages first, then each module in the spec's order, an extended page once with the blocks of every page that extends it, each page drawn in the viewer with the dashboard's sidebar and header on its fixtures, with its menu path, mode and blocks; then the data model when asked. It takes:

- `name`: the mockup;
- `annotations` (required): `true` prints each page's open annotations under it;
- `includeSchema` (required): `true` ends with the diagram and the entity table, when the spec has `entities`;
- `pages` (optional): only those page ids;
- `saasTenant` (optional): a `fixtures.tenants` id, to draw every page in SaaS mode as that tenant. Without it, a SaaS app prints as its first tenant, as the viewer draws it. It needs a module that provides tenancy, such as `saas`, installed in the project: a mockup that only lists it prints single-tenant, and `saasTenant` is refused.

It answers `{ path, screens, undrawn, schema }`, `undrawn` the pages printed without a picture: the viewer did not draw them in time or, with `ai.analyst: "structure"`, they draw a registered page's real blocks. It drives the headless Chromium of `page_verify`, so its first call installs that browser and takes minutes. Without the tool, the HTTP API runs it as a job: `POST /api/mockup/<name>/export` with the same options but `name` as its body answers `{ ok, id }`; `GET /api/mockup/<name>/export/<id>` answers `{ status: "running", drawn, total }`, then `{ status: "done", screens, undrawn, schema }` once it wrote `export.pdf`, or `{ status: "failed", message }`; `GET /api/mockup/<name>/export/<id>/pdf` downloads the PDF.

## annotations.json

```json
{
  "version": 3,
  "annotations": [
    {
      "id": "k3f9",
      "anchor": { "page": "orders", "block": "orders-table", "steps": [] },
      "offset": { "x": 0.5, "y": 0.2 },
      "text": "Add the order date",
      "status": "open",
      "createdAt": "2026-11-11T10:00:00.000Z"
    }
  ]
}
```

`anchor` names what the note is on: a block, `{ block, steps, page? }`, the node whose `id` is `block`, then down through the child whose `id` is each of `steps`, with `page` when `block` is an id written on a root of that page; or a whole page, `{ page }`. `offset` places the pin as fractions of that box from its top left corner. A resolved annotation has `status: "resolved"` and a `resolvedAt` date. The DMS reads a version 2 file, which has no `offset`, as version 3. A file where a customer's comment holds `messages`, a `proposal` or a `fileSpace` is version 4, and stays 4, so a DMS from before conversations refuses it instead of dropping them.

An annotation whose `id` starts with `customer-` is a customer's comment, imported from the file they were sent. `importedText` is what the customer wrote, which `text` may reword, and `importedAt` when the team got a text the customer changed. `fileSpace` is the space of the customer's file it was written in, absent from a file of every space: a customer's file holds only the conversations written in a file exported as it was. It may hold `messages`, the rest of the conversation, oldest first, each `{ id, from, text, at, writtenAt?, outcome?, sentAt? }`: `from` is `customer` or `team`, `writtenAt` on an answer of the customer is when they wrote it on their clock, `outcome` (`fixed`, `refused`, `planned` or `question`) is on a reply of the team, and `sentAt` once that reply left in a customer file. `proposal`, `{ text, outcome, at }`, is the reply the AI proposed that the user has not sent yet. A reply with `fixed` or `refused` resolves the comment, `planned` and `question` keep it open, and an answer of the customer opens it again.

Read and resolve them, by the first way available:

1. The DMS MCP: `mockup_annotations` with `{ "mockup": "<name>", "status": "open" }` (and `page` to narrow) lists them; `mockup_resolve_annotation` with `{ "mockup": "<name>", "id": "<id>" }` resolves a note of the team, and `mockup_propose_reply` with `{ "mockup": "<name>", "id": "<id>", "text": "<reply>", "outcome": "fixed" }` proposes the reply to a customer's comment, which only the user sends. All work in MCP mode.
2. The HTTP API of the running DMS: `GET /api/mockup/<name>/annotations`, and `PATCH /api/mockup/<name>/annotations/<id>` with `{ "status": "resolved" }` for a note of the team. Never send it for a customer's comment: propose its reply with `mockup_propose_reply`, and the user sends it.
3. The file itself, when no server runs: set `status` and `resolvedAt` of a note of the team, keep the rest as it is. Leave a customer's comment to the user: never change its `status` or `text`, and put the reply you would propose in your report.

## questions/

`mockups/<name>/questions/` holds the questions the team must ask the customer, one file each, named after its `id`: `1767189600000.json`.

```json
{
  "id": 1767189600000,
  "number": "12",
  "text": "Who signs a refund over 500 euros?",
  "detail": "Today the page lets any agent refund any amount.",
  "addressee": "Lucas",
  "topic": "Refunds",
  "link": { "page": "refunds" },
  "status": "open",
  "by": "team",
  "createdAt": "2026-12-31T14:00:00.000Z"
}
```

`id` is the time the question was first written, in milliseconds, so two branches never write the same file. `number` is what the customer answers by: digits, or up to three letters then digits (`R4`). When two branches gave the same number, the older question keeps it and the younger shows the next free one, which the next write of a question writes down. `link` is `{ page }` or `{ flow }`. `status` is `draft` (the AI wrote it and the user has not agreed, so it never reaches the customer), `open` (to answer), `to_process` (an answer came that the spec does not follow yet) or `answered`. `by` is `team` or `ai`. `changedAt` is when the text or detail changed after the user agreed, `sentAt` when it last left in a customer file, `answeredAt` when it was marked answered. `answers`, oldest first, are `{ text, by, at, writtenAt?, question }`: `by` is `customer` or `team` (the user wrote it down), and `question` the text it answered. A file this DMS cannot read is listed as unreadable and never rewritten.

Read and write them, by the first way available:

1. The DMS MCP: `mockup_questions` with `{ "mockup": "<name>", "status": "to_process" }` (and `addressee` to narrow) lists them, `mockup_ask_question` with `{ "mockup": "<name>", "text": "<question>", "addressee": "<who>", "link": { "page": "<id>" } }` adds a draft, and with `id` changes a draft or relinks any question, and `mockup_question_answered` with `{ "mockup": "<name>", "id": <id> }` marks a `to_process` question answered.
2. The HTTP API of the running DMS: `GET /api/mockup/<name>/questions`. Only the user agrees to a draft, writes an answer down or asks a question again, in the Studio.
3. The files themselves, when no server runs: add a draft with `"by": "ai"`, the next free plain number and `createdAt`, and change only your drafts. Put any other change in your report.
