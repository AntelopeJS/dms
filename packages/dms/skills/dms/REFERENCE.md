# dms — reference

Deep material for [SKILL.md](SKILL.md): the map of the DMS's own documentation and the commands to
look up exact interface surfaces.

## The DMS's own documentation

An address is a page of the site. A `docs/` folder is in the DMS repository, under `packages/dms`, and does not ship on npm: list it there to see its files. `packages/interface-dms/docs/` ships with `@antelopejs/interface-dms`, as its `docs` folder.

| Doc | Covers |
| --- | --- |
| `https://dms.antelopejs.com/docs/getting-started/<page>` | `introduction`, `installation`, `quickstart`, `existing-database`, `tutorial`, `architecture`, `built-in-dashboard`, `adonisjs` |
| `https://dms.antelopejs.com/docs/building/<page>` | `project-setup` (**the common case**), `pages-and-components`, `page-layouts`, `navigation`, `layout-banners`, `settings-pages`, `actions-and-reactivity`, `live-pages`, `period-filtering`, `localization`, `configuration` (every key), `distributable-module`, `deployment`, `troubleshooting` |
| `https://dms.antelopejs.com/docs/auth-and-tenancy/<page>` | `authentication`, `login-providers`, `sessions`, `protect-routes` (the guards), `auth-and-permissions` (pages, roles, gates), `users`, `multi-tenant`, `invites`, `tenant-lifecycle` (creation, export and deletion of a workspace), `audit-trail`, `store-events-in-clickhouse` |
| `https://dms.antelopejs.com/docs/components/<page>` | `overview` (find a block, nesting, data, composed texts, tones, permissions), `layout-and-containers`, `composition`, `dashboard-cards`, `charts` (the 13 types), `display-blocks`, `lists-and-settings`, `forms` (+ `forms/fields`, `forms/saving`, `forms/validation-and-watches`), `tables` (+ `tables/columns-and-displays`, `tables/cards-and-groups`, `tables/filters-and-views`, `tables/row-actions`, `tables/row-drawers`, `tables/editing`, `tables/source-tables`), `matrix`, `calendar`, `calendar-routes` |
| `https://dms.antelopejs.com/docs/data/<page>` | `data-controller` (routes, field decorators, a derived controller), `data-types`, `custom-data-types`, `file-storage`, `money`, `exports` (export, import and export jobs) |
| `https://dms.antelopejs.com/docs/backend-services/<page>` | `hooks`, `realtime`, `notifications`, `emails`, `request-helpers` (current user, language, links, client address), `automation-nodes` |
| `https://dms.antelopejs.com/docs/design-system/<page>` | `overview` (changing it), `theme-settings` (the settings of `theme.json`), `logo-and-footer`, `atoms-and-classes` (what a custom component draws with) |
| `https://dms.antelopejs.com/docs/extending-the-dashboard/<page>` | Custom Vue: `custom-component`, `dashboard-chrome`, `widgets-and-overlays`, `table-view-displays`, `component-events`, and the composables: `authenticated-requests`, `realtime-and-notifications`, `page-context`, `ui-toolkit`, `utilities` |
| `https://dms.antelopejs.com/docs/frontend/frontend-modules`, `https://dms.antelopejs.com/docs/frontend/cli` | Frontend modules (the Vue layer a project or a module ships) and the `ajs dms` CLI, from `@antelopejs/dms-frontend` |
| `packages/interface-dms/docs/` | The contract reference for `@antelopejs/interface-dms`, one folder per domain: `core`, `auth`, `base`, `notifications`, `html-render` |
| `https://dms.antelopejs.com/docs/ai-and-claude-code/<page>` | Coding agents and the assistant: `overview`, `install` (the plugin), `skill-catalog` (+ shipping a module skill), `best-practices`, `mcp-server` (its tools, MCP mode, `page_verify`), `connect-your-own-agent` (as a member), `ai-capabilities` (what an agent may read and do), `dashboard-actions`, `hide-fields-from-ai`, `mockups` (+ `mockups/new-mockup`, `mockups/viewer`, `mockups/comments` (and the build), `mockups/live-pages`, `mockups/spec`, `mockups/nodes`, `mockups/controller-blocks` (tables and forms), `mockups/modules`) |

## Exact interface surfaces: don't memorize, look them up

Everything the DMS exposes to a consumer ships in **one** package, `@antelopejs/interface-dms`,
split into subpaths: `/page`, `/component`, `/permissions`, `/guards`, `/db`, `/hooks`, `/realtime`,
`/quick-actions`, `/layout-banners`, `/auth` (+ `/auth/db`), `/base` (+ `/base/form`, `/base/table-view`,
`/base/data-types`, `/base/block-types`, `/base/types`, …), `/notifications`, `/html-render`.
Nothing is imported through the runtime package `@antelopejs/dms`. Modules that publish their
own interface follow the same shape; a UI module does not necessarily have an interface package.

Three ways to read a contract:

1. **The resolver** — `npx -y github:AntelopeJS/agent-skills interface` (`/antelopejs:interface`
   when the **antelopejs** plugin is installed), which fetches a published interface package from
   npm (honouring `.npmrc`) or reads a local checkout:

   ```bash
   npx -y github:AntelopeJS/agent-skills interface show @antelopejs/interface-dms
   npx -y github:AntelopeJS/agent-skills interface show <scope>/interface-<name>
   ```

2. **The prose reference** — `packages/interface-dms/docs/` in this repository, or `docs/` in the
   installed `@antelopejs/interface-dms` package, with the whole subpath map in `index.md`.

3. **The sources** — in this workspace, `packages/interface-dms/src/<subpath>`; in an installed
   package, `dist/<subpath>/*.d.ts`. The block catalog (`ListBlockTypes()`) lists every block with
   its options schema.
