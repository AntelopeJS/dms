<img data-illustration src="./docs/media/readme/hero.svg" width="100%" alt="Postgres, MySQL/MariaDB or MongoDB databases connect into one back office, where pages for Dashboard, Customers, Orders, Products and Invoices appear. Caption: Your database. Your back office.">

<div align="center">

# AntelopeJS DMS

Open-source back office for your database. AI mocks up the admin pages, you comment, then it builds them as TypeScript in your repo.

[Quick start](#quick-start) · [Live demo](https://dms-demo.antelopejs.com) · [Docs](https://dms.antelopejs.com/docs) · [Discord](https://discord.gg/g4pFt6eXqu)

```bash
npx @antelopejs/core project init demo --template dms-connect-demo
```

Then `cd demo && docker compose up` starts AntelopeJS DMS and a sample coffee shop in PostgreSQL.

<img data-illustration alt="GitHub stars" src="https://img.shields.io/github/stars/AntelopeJS/dms?style=for-the-badge&labelColor=000000&color=000000&logo=github"> <a href="https://www.npmjs.com/package/@antelopejs/dms"><img data-illustration alt="npm" src="https://img.shields.io/npm/v/@antelopejs/dms?style=for-the-badge&labelColor=000000&color=000000"></a> <a href="./LICENSE"><img data-illustration alt="License" src="https://img.shields.io/npm/l/@antelopejs/dms?style=for-the-badge&labelColor=000000&color=000000"></a> <a href="https://discord.gg/g4pFt6eXqu"><img data-illustration alt="Discord" src="https://img.shields.io/badge/Discord-18181B?logo=discord&style=for-the-badge&color=000000"></a> <a href="https://dms.antelopejs.com/docs"><img data-illustration alt="Documentation" src="https://img.shields.io/badge/Docs-18181B?style=for-the-badge&color=000000"></a>

</div>

## Mock it up, then build it

<img src="./docs/media/mockup.gif" width="100%" data-illustration alt="The mockup fills up, a comment asks for Repeat customers and Customer lifetime value KPIs, and Resolve with AI adds them.">

The assistant drafts the back office as a mockup first, drawn with the real blocks on the `/mockup` page:

- A change redraws at once, with no typecheck and no reload.
- Blocks read sample data, so you settle the dashboard before wiring a table or a query.
- Pin a comment on any block and press **Resolve with AI**. Once you approve the mockup, **Build it** writes the real code once.

### One connection string, one agent run

<img src="./docs/media/hero-mockup-run.gif" width="100%" data-illustration alt="A connection string is pasted, the AI drafts a mockup, then the built Overview page shows next to it.">

We ran it on the connect demo, a sample coffee shop on PostgreSQL.

1. In the assistant's popup, choose **Start from an existing database**, paste the connection string and press **Connect and analyse**.
2. Choose **Generate a first mockup**. The assistant runs Claude Code or Codex on your own account, and the mockup fills up while it writes it.
3. Press **Build it**. We approved the mockup as written, and took the assistant's suggested answer to each of its three questions about the plan.

| What     | Result                                                                     |
| -------- | -------------------------------------------------------------------------- |
| Database | 12 tables, about 3,000 orders                                              |
| Mockup   | 12 pages, approved without changes                                         |
| Pages    | 1 dashboard and 11 table pages                                             |
| Code     | About 2,100 lines of TypeScript in 50 files, in one module                 |
| Result   | The project typechecks, and all 12 pages pass the check against the mockup |

That was one run with no follow-up prompt. [Run it yourself](#quick-start).

### A finished back office

<a href="https://dms-demo.antelopejs.com"><img src="./docs/media/helio-tour.gif" width="100%" data-illustration alt="A tour of Helio, a back office for a solar installer built with AntelopeJS DMS: a dashboard with cumulative revenue, product mix, installations and top sales reps, then the sales pipeline, quotes, customers, invoices and fleet monitoring pages."></a>

**Everything in this tour is built with AntelopeJS DMS.** Helio is a back office for a solar installer. [Click through it live](https://dms-demo.antelopejs.com), no install needed.

## Why

<img data-illustration src="./docs/media/readme/why.svg" width="100%" alt="A list of back office chores is crossed out line by line and each one is marked generated. Caption: Stop hand-building admin screens.">

We run a service company. Almost every client project came with a back office, no two alike, so we rebuilt it each time and carried every permission fix by hand. Admin generators gave us a list screen fast, then got stuck the day a client asked for something they hadn't planned.

AntelopeJS DMS is the base we built instead, and we start every client project from it. It covers the standard screens with no frontend code, and you replace any piece without forking it.

- **Existing product?** Connect its database. You get a page for every table you keep, plus dashboards.
- **New product?** Start from the template and build the tables and pages from nothing.

### Why not ask a coding agent for the whole thing?

On an empty repo, an agent has to invent sign-in, server-side roles, paginated lists, validated forms, charts and the layout in one go. The result looks finished. The gaps sit where a demo doesn't look:

- a route that skips the permission check,
- a list that loads every row,
- a form validated only in the browser.

With AntelopeJS DMS those pieces exist, and the agent picks blocks and fills in their options:

- The agent skills ship inside the npm packages and teach it the API of the version you run.
- Every block option has a type, so a wrong option fails the build.
- Through the builder tools, nothing is written unless the whole project still compiles.

## What you get

- **A page for every table.** Search, filters, saved views, totals and export, shown as a grid, cards, a kanban board or a grouped list.
- **14 API routes per table.** List, get, create, edit, delete, archive, counts and export, each checked against one of the table's permissions.
- **42 building blocks.** Tables, forms, KPI cards and 13 chart types. Standard screens need no frontend code.
- **TypeScript in your repo.** Every page is a class you read, review and change like the rest of your code.
- **Read-only by default.** A table gets create, edit and delete only when you switch it on.
- **Roles down to each action.** Hidden on the page and refused by the server.
- **Accounts from the first start.** Sign-in, members, invitations, roles, two-factor authentication, signed-in devices and multi-tenancy, with a SaaS mode.
- **Your coding agent, not ours.** Claude Code or Codex on your own account. AntelopeJS DMS ships no AI model.
- **Installable modules.** See [Modules](#modules).

The roles editor already lists a permission for every page, block and action, so a Support role takes a few clicks.

<img src="./docs/media/settings.gif" width="100%" data-illustration alt="The settings pages one by one, from Profile and Security to Members and Roles, then a new Support role and its permissions.">

## Quick start

<img data-illustration src="./docs/media/readme/quickstart.svg" width="100%" alt="A terminal types the two Quick start commands, then the DMS reports ready and points to the onboarding link. Caption: Two commands. One back office.">

You need Node.js, Git and Docker with Compose v2.

**Try it on sample data.** A coffee shop's orders in PostgreSQL, ready to connect.

```bash
npx @antelopejs/core project init demo --template dms-connect-demo
cd demo && docker compose up
```

**Start your own project.** Same DMS, no sample data. Connect your database from the assistant's popup, or build the tables from nothing.

```bash
npx @antelopejs/core project init my-app --template dms
cd my-app && docker compose up
```

Open the onboarding link the `dms` service prints and create the admin account. In the assistant's popup, connect Claude Code or Codex, choose **Start from an existing database** and press **Connect and analyse**.

<details>
<summary><b>Step by step, other databases, and existing AntelopeJS projects</b></summary>

- The sample stack starts the DMS, a MongoDB for the DMS's own data, and a PostgreSQL with 12 tables. For the same data in MongoDB or RethinkDB, run `docker compose --profile mongodb up` or `docker compose --profile rethinkdb up`.
- The `dms` service prints a line that starts with `[DMS] No owner exists yet`. Open the address in that line to create the administrator.
- Inside the `dms` container, `localhost` is the container itself. A database on your machine needs an address the container can reach.
- The demo uses placeholder secrets, so keep its ports on your own machine.
- The [demo README](https://github.com/AntelopeJS/template-dms-connect-demo#connect-a-sample-database) lists every step with the connection string for each database.

To add the DMS to an existing AntelopeJS project:

```bash
ajs project modules add @antelopejs/dms @antelopejs/event-store-database
pnpm add -D @antelopejs/dms-frontend
```

`@antelopejs/event-store-database` keeps the audit trail in the project's database. The DMS also needs an API module, a database module and an authentication module. The database module is `@antelopejs/mongodb`, or `@antelopejs/mysql` for MySQL and MariaDB, in a release built on the 0.4 line of `interface-database`. See [Installation](https://dms.antelopejs.com/docs/getting-started/installation). The DMS also runs [inside an AdonisJS backend](https://dms.antelopejs.com/docs/getting-started/adonisjs).

</details>

## Ways to build

Mix them on the same project. The assistant is a development tool and does not run in production.

### Mock it up first

A mockup is `mockups/<name>/spec.json` in your repo. See [Mock it up, then build it](#mock-it-up-then-build-it).

### Ask the assistant

Press <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd> in the dashboard and describe what you want. Chats start in MCP mode, which changes pages, tables and queries through the builder tools only, and writes nothing unless the whole project still compiles. Code mode can also edit any file and run commands.

### Use your own coding agent

Run Claude Code or Codex in the project folder. **Your agent needs the `antelopejs` plugin to get the DMS skills and tools.** Without it, the agent does not know how to build a DMS page. Install it once:

```bash
# Claude Code
claude plugin marketplace add AntelopeJS/agent-skills
claude plugin install antelopejs@antelopejs

# Codex
codex plugin marketplace add AntelopeJS/agent-skills
codex plugin add antelopejs@antelopejs
```

Then run `ajs project dev` once. It adds a `dms` server to `.mcp.json` and `.codex/config.toml`, so your agent gets the builder, database, page and mockup tools the dashboard assistant uses. See [Install the plugin](https://dms.antelopejs.com/docs/ai-and-claude-code/install).

<img src="./docs/media/harness.gif" width="100%" data-illustration alt="Claude Code in a terminal mocks up a support desk, and the mockup opens in the dashboard.">

## See it in action

**One field, one full screen.** From the [docs tutorial](https://dms.antelopejs.com/docs/getting-started/tutorial).

```ts fragment
@RegisterPage()
export class SuppliersPage extends PageController("suppliers", {
  displayName: "Suppliers",
  icon: "i-ph-factory",
  category: purchasing,
}) {
  static table = TableView(supplierDataAPI, {
    caption: "Suppliers",
    labelKey: "name",
    formContainer: { type: "drawer" },
    rowActions: { add: true, edit: true, delete: true, hasSelection: true },
  });
}
```

The columns come from the data controller. The field also brings 14 API routes with their permissions, updates when someone saves a row through the table, and a row lock while someone edits it.

<img data-illustration src="./docs/media/code.gif" width="100%" alt="dashboard/page.ts, a page class with a KpiCard, a ChartDonut and a TableView, next to the dashboard it produces. The TableView line grows into a full table with search, filters, a New project form and its GET, POST, PUT and DELETE routes.">

**Several ways to look at the same rows.** A grid, cards, a kanban board where dragging a card writes the value back, and a grouped list.

<img src="./docs/media/table-views-displays.gif" width="100%" data-illustration alt="Helio's installation projects: the Late view with totals in the footer, then the same rows grouped by week, then a kanban board by status.">

<img data-illustration src="./docs/media/readme/roles.svg" width="100%" alt="Admin and Support side by side. The same request, DELETE /orders/42, returns 200 OK for Admin and 403 Forbidden for Support. Caption: Down to each action.">

**Roles down to each block and action.** Preview the app as any role.

<img data-illustration src="./docs/media/roles-readonly.gif" width="100%" alt="The Support role's permission tree, with dashboard blocks and the Create, Edit and Delete actions switched one by one. The dashboard is previewed as Support, and the same request returns 200 for Admin and 403 for Support.">

## 42 blocks, ready to use

<img data-illustration src="./docs/media/readme/blocks.svg" width="100%" alt="44 DMS building blocks appear one by one on a grid while a counter climbs to 44. Caption: 44 blocks. One line of TypeScript each.">

Tables, forms, KPI cards, activity feeds and 13 chart types. Each one is a line of TypeScript.

<a href="https://dms.antelopejs.com/docs/components/overview"><img data-illustration src="./docs/media/blocks-mosaic.png" width="100%" alt="Eight DMS blocks in dark theme: a monthly revenue KPI card, an area chart, a projects table with status badges, a donut chart, a customer form, an hourly heatmap, a recent activity feed and a bar chart."></a>

[Browse every block with a live preview](https://dms.antelopejs.com/docs/components/overview)

## When the blocks aren't enough

This is the part we cared most about, because it's where the tools we used before let us down.

**Write your own block.** On the backend it's a field like any other, and on the frontend a Vue component registered under that name. It gets its own permission in the roles editor.

```ts fragment
static graph = CustomComponent("ApiRouteGraph")
  .options({ fetchUrl: "/api/routes/graph", periodScope: "api" })
  .meta({ name: "$api.routes.graph.name", icon: "i-ph-graph" });
```

**Replace a built-in component.** Register yours under the same name from a higher-priority module, and the DMS renders it everywhere.

```ts fragment
sdk.registerComponent("DmsFoo", MyFoo, { prefix: false });
```

**In between**, add a column type, a table display, content in a form slot, routes on a page class, whole pages written by hand, or lifecycle hooks. Services such as file storage sit behind AntelopeJS contracts, so changing provider means installing another module.

## Modules

The core keeps to pages, data, sign-in and roles. The rest installs into the same dashboard, behind the same login.

<!-- antelopejs-dms-modules:start -->

| Module                                                                   | What it adds                                                                                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`dms-assistant`](https://github.com/AntelopeJS/dms-assistant)           | An assistant chat in the dashboard and its onboarding, on your own coding agent (Claude Code, Codex, Gemini CLI, Copilot CLI or OpenCode) |
| [`dms-database`](https://github.com/AntelopeJS/dms-database)             | Schemas, relation diagrams, a data browser and a query console                                                                            |
| [`dms-api`](https://github.com/AntelopeJS/dms-api)                       | API health, request logs, per-route statistics and a request tester                                                                       |
| [`dms-automation`](https://github.com/AntelopeJS/dms-automation)         | Node-graph automations on schedules, webhooks and DMS events, with a trace for every run                                                  |
| [`dms-mailing`](https://github.com/AntelopeJS/dms-mailing)               | E-mail templates in a block editor, versions, a send log and delivery metrics                                                             |
| [`dms-lang`](https://github.com/AntelopeJS/dms-lang)                     | Translation coverage, a translation matrix and a translation queue                                                                        |
| [`dms-media`](https://github.com/AntelopeJS/dms-media)                   | A media library with folders, per-folder permissions, image sizes and light editing                                                       |
| [`dms-saas`](https://github.com/AntelopeJS/dms-saas)                     | Self-service sign-up, plans that gate features, and Stripe billing                                                                        |
| [`dms-marketing`](https://github.com/AntelopeJS/dms-marketing)           | Traffic, conversion funnels with A/B splits and click heatmaps, without cookies                                                           |
| [`dms-antelope-cloud`](https://github.com/AntelopeJS/dms-antelope-cloud) | Publishes a project to Antelope Cloud                                                                                                     |
| [`dms-frontend`](https://github.com/AntelopeJS/dms-frontend)             | The `ajs dms` CLI, the Vue renderer and the SDK every frontend module builds on                                                           |

<!-- antelopejs-dms-modules:end -->

<img src="./docs/media/helio-modules.png" width="100%" data-illustration alt="Helio's Modules page with 10 installed modules, each card showing its status, version and category.">

## Built for

- **Developers and CTOs** with a product on PostgreSQL, MySQL, MariaDB, MongoDB or RethinkDB who need a back office and dashboards without building them by hand.
- **Founders and ops people** who'd rather click than code. Once a developer has installed it, the assistant does the rest.

[How it compares to other admin tools](https://dms.antelopejs.com/compare)

## FAQ

<details>
<summary><b>Is it really free?</b></summary>

Yes. Apache-2.0, no per-seat price, nothing gated. Self-host it for as many users as you like. AntelopeJS Cloud, a hosted version, is on a waitlist.

</details>

<details>
<summary><b>Does my data go to an AI model?</b></summary>

Table pages need no AI. The assistant runs your own Claude Code or Codex. Its database tools read the schema and aggregates of a connected database, never individual rows.

</details>

<details>
<summary><b>Does the assistant run in production?</b></summary>

No. With `NODE_ENV=production` the assistant starts no agent, and the route your own coding agent would use serves nothing.

</details>

<details>
<summary><b>Can it change my data?</b></summary>

Generated pages are read-only until you ask the assistant to make a table editable. The connection can still do whatever its database account allows, so a SELECT-only account is a good start.

</details>

<details>
<summary><b>Which databases?</b></summary>

**Connect** reads PostgreSQL, MySQL, MariaDB, MongoDB and RethinkDB today. The DMS keeps its own accounts, roles and settings in the database module you load: MongoDB in the templates, or MySQL and MariaDB with [`@antelopejs/mysql`](https://github.com/AntelopeJS/mysql), whose README lists the server versions it supports. Need another database? Tell us on [Discord](https://discord.gg/g4pFt6eXqu).

</details>

<details>
<summary><b>Do I need to know Vue?</b></summary>

No. Standard screens are blocks drawn by the shared renderer. You write Vue only for a fully custom component.

</details>

## Star history

<img data-illustration src="./docs/media/readme/free.svg" width="100%" alt="Apache-2.0, No per-seat price, Code in your repo, Self-hosted and Nothing gated appear, then a glowing Star on GitHub button. Caption: Free. Self-hosted. Yours.">

<a href="https://star-history.com/#AntelopeJS/dms&Date"><img data-illustration alt="AntelopeJS DMS stars over time" src="https://api.star-history.com/svg?repos=AntelopeJS/dms&type=Date" width="100%"></a>

If the DMS saves you a back office, a ⭐ helps other developers find it.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request, and [AGENTS.md](./AGENTS.md) for the layout and conventions. Questions and ideas go to [#support on Discord](https://discord.gg/g4pFt6eXqu).

<details>
<summary><b>Development</b>: commands, the demo application, compatibility and maintenance scripts</summary>

One root install covers every package of the workspace, the shipped Vue layer and the playground. They share one lockfile, so they resolve the same dependencies. Use the root scripts below rather than recursive scripts, because each root script already runs the package scripts it needs.

```bash
pnpm install --frozen-lockfile
pnpm dev            # playground backend
pnpm frontend:dev   # dashboard, in a second terminal
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

### Windows

The scripts are POSIX shell, which `cmd.exe` cannot run. Before installing, point pnpm at Git Bash, as CI does:

```powershell
pnpm config set script-shell "C:\Program Files\Git\bin\bash.exe"
```

### Recover an outdated playground installation

Use the Node.js release in `.nvmrc` and run these commands from the repository root. The playground's dependency ranges are in `packages/dms/playground/package.json`, and the lockfile installs compatible releases together. Run the CLI with `pnpm exec ajs`, not with a separately installed global `ajs`. An older global CLI can bring its own copy of `interface-core`.

If startup reports `Incompatible interface package resolution`, stop the backend and the frontend, then reinstall the local dependencies from the current lockfile:

```bash
pnpm install --frozen-lockfile --force
pnpm --dir packages/dms/playground exec ajs project modules install
pnpm dev
# In a second terminal, from the repository root:
pnpm frontend:dev
```

Do not lower the modules' interface requirements or delete the lockfile. The reinstall keeps the MongoDB database and the playground's file storage.

Two scripts keep the documentation data in step with the code (the screenshots need the `/dms-preview` page, which [`docsPreview`](https://dms.antelopejs.com/docs/shipping/configuration#top-level-options) or development mode serves):

```bash
pnpm --dir packages/dms docs:catalog       # docs-data/blocks.json from ListBlockTypes(); CI runs docs:catalog:check, which also fails unless each block type has exactly one page holding its `::block-playground` and `::block-options`
pnpm --dir packages/dms docs:screenshots   # docs/images/blocks/<example>.dark.png from docs-data/examples.json
```

### Capture documentation screenshots

`docs:screenshots` renders each hand-authored example in `packages/dms/docs-data/examples.json`
through a running DMS's `/dms-preview` page. It captures the dark theme only, cropped
to the blocks, into `packages/dms/docs/images/blocks/<id>.dark.png`. The docs use
these images when no live preview answers.

Enable the preview with `docsPreview: true` or `DMS_DOCS_PREVIEW=1`, as the playground does.
The default frontend URL is `http://localhost:3001`, and `DMS_PREVIEW_URL` overrides it.

```bash
pnpm --dir packages/dms docs:screenshots [--base-url <url>] [--only <id,...>] [--concurrency <n>]
```

| Flag | Meaning | Default |
| --- | --- | --- |
| `--base-url` | DMS frontend URL | `DMS_PREVIEW_URL`, then `http://localhost:3001` |
| `--only` | Comma-separated example IDs | All examples |
| `--concurrency` | Captures in flight on the one browser, each in its own context | `DMS_SCREENSHOT_CONCURRENCY`, then 4 |

The `realtime:tabs-check` script, which counts a browser's long-lived streams across tabs, is described in [TESTING.md](packages/dms/TESTING.md#check-realtime-connections-across-tabs).

### Run the demo application

To click through Helio without installing anything, open the [live demo](https://dms-demo.antelopejs.com).

To run it yourself, create a project from the `template-dms-demo` template, which loads the DMS, its companion modules and Helio, a demo back office for a solar installer. It needs the Node.js and pnpm releases the template pins, and a MongoDB on `localhost:27017`.

```bash
npx @antelopejs/core project init dms-demo --template dms-demo
cd dms-demo
pnpm dev            # backend on http://localhost:5010
```

When the backend answers, start the dashboard in a second terminal, from the same folder:

```bash
pnpm frontend:dev   # dashboard on http://localhost:3001
```

Open the address that the backend logs after `No owner exists yet`, and create the first administrator. [Quickstart](https://dms.antelopejs.com/docs/getting-started/quickstart#create-your-administrator) walks through the onboarding.

### Compatibility

The `@antelopejs/*` ranges `@antelopejs/dms` supports are in the compatibility block of the [`dms` README](packages/dms/README.md#compatibility). Each DMS release declares the renderer releases it runs on in `engines["@antelopejs/dms-frontend"]` of its frontend module. The frontend's [compatibility table](https://dms.antelopejs.com/docs/frontend/introduction#compatibility) lists the renderer release line of each DMS release it covers. To embed the DMS in an AdonisJS application, see [Run the DMS inside AdonisJS](https://dms.antelopejs.com/docs/getting-started/adonisjs).

</details>

<details>
<summary><b>Packages</b></summary>

- [`@antelopejs/dms`](https://www.npmjs.com/package/@antelopejs/dms) in [`packages/dms`](./packages/dms) is the runtime module: pages, components, auth and tenancy, files, notifications and realtime.
- [`@antelopejs/interface-dms`](https://www.npmjs.com/package/@antelopejs/interface-dms) in [`packages/interface-dms`](./packages/interface-dms) holds the public contracts a module imports to extend the dashboard.
- [`@antelopejs/interface-dms-builder`](https://www.npmjs.com/package/@antelopejs/interface-dms-builder) in [`packages/interface-dms-builder`](./packages/interface-dms-builder) is the contract another module calls to edit a DMS project's pages, blocks, resources and queries.
- [`@antelopejs/dms-design`](https://www.npmjs.com/package/@antelopejs/dms-design) in [`packages/dms-design`](./packages/dms-design) reads a design system (DTCG tokens in a `theme.json` envelope) and compiles it to CSS variables, Nuxt UI colors, resolved values and agent context.
- [`@antelopejs/dms-eslint-plugin`](https://www.npmjs.com/package/@antelopejs/dms-eslint-plugin) in [`packages/dms-eslint-plugin`](./packages/dms-eslint-plugin) is the design-system lint a frontend layer appends to its ESLint config.
- The frontend loader and Vue renderer live in [`AntelopeJS/dms-frontend`](https://github.com/AntelopeJS/dms-frontend).

</details>

## License

[Apache-2.0](./LICENSE)

## Requirements

<!-- antelopejs-docs-node:start -->

This package requires Node.js `>=24`.
<!-- antelopejs-docs-node:end -->
