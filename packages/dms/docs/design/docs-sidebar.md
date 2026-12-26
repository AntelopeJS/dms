# DMS docs sidebar plan

The DMS docs go from 409 pages to 186, and from 475,146 words to at most 272,650. Each subject gets one page that owns it, and no folder shows more than 12 entries. This plan moves no page. The rewrite waits for Antony's yes.

The docs grew for two reasons. The docs check fails a page over 3,000 words with the message "split the page at 3000", so long subjects became several flat pages. Pull request #1807 split two mockup pages that sat at the cap. #1044 put the component check on a page of its own when "Frontend layer" reached 3,085 words. Each package also documents its own contract, so one subject has a guide page and an interface page that say the same things.

The rest of this page gives the decisions to take, the counts, the target sidebar, the order of the rewrite, and the verdict on each of today's pages.

## Four decisions for Antony

I recommend a yes to each.

1. **The Interfaces section goes.** Its 54 pages merge into the guide, or move there when the guide has no page on their subject. TSDoc, the comments an editor shows, becomes the only reference for types. A no keeps two pages on tables, forms, permissions, tenancy and most other subjects.
2. **Blocks no longer have a page each.** Pull request #277 gave each block its own page in October, on purpose. This plan groups them: one page for the 13 chart types, one for the containers, one for the display blocks. Each block keeps its live preview and its generated option table. A no adds 31 pages back and puts 14 pages in the Charts folder.
3. **The lint keeps one page.** The DMS module template runs this lint, so module authors need a page that explains it. The six lint pages and the component check become `shipping/lint-and-checks`. The detail of each rule moves to the docs of `@antelopejs/dms-eslint-plugin` on GitHub, and the link in each lint message follows it.
4. **The builder interface goes from 13 pages to one.** Two modules call it, `dms-assistant` and `dms-database`, and both are ours.

## Page and word counts

The counts of today come from the `main` branch of each repo on 2026-12-24. They follow the audit's rule, which leaves out front matter and code blocks. The audit found the same 409 pages and 475,352 words, 206 more than this count. The words after are limits for the rewrite, not measurements. Each module's row includes its interface pages.

| Section | Pages today | Pages after | Words today | Words after |
| --- | ---: | ---: | ---: | ---: |
| Getting started | 7 | 8 | 7,540 | 7,950 |
| Building | 26 | 10 | 39,550 | 15,300 |
| Components | 81 | 22 | 69,713 | 37,100 |
| Data | 0 | 6 | 0 | 8,200 |
| Auth and tenancy | 9 | 11 | 13,420 | 17,800 |
| Backend services | 0 | 6 | 0 | 9,200 |
| Design system | 0 | 4 | 0 | 6,250 |
| Extending the dashboard | 17 | 10 | 22,300 | 16,700 |
| Frontend composables | 7 | 0 | 12,703 | 0 |
| AI and coding agents | 37 | 18 | 50,472 | 29,100 |
| Configure and ship | 0 | 8 | 0 | 14,200 |
| Interfaces, builder | 13 | 0 | 22,164 | 0 |
| Interfaces, `interface-dms` | 41 | 0 | 68,829 | 0 |
| Frontend server | 32 | 11 | 24,782 | 16,750 |
| Module: AI assistant | 14 | 8 | 19,639 | 12,200 |
| Module: AntelopeJS Cloud | 14 | 5 | 7,126 | 5,500 |
| Module: Database | 11 | 5 | 7,512 | 5,500 |
| Module: API | 9 | 5 | 6,112 | 4,800 |
| Module: Automation | 11 | 7 | 11,004 | 8,450 |
| Module: SaaS | 20 | 12 | 23,659 | 18,100 |
| Module: Translation | 10 | 5 | 7,615 | 5,700 |
| Module: Mailing | 14 | 8 | 15,174 | 9,700 |
| Module: Marketing | 23 | 11 | 35,910 | 16,900 |
| Module: Media | 13 | 6 | 9,922 | 7,250 |
| **Total** | **409** | **186** | **475,146** | **272,650** |

Both totals leave out the Modules index page that `antelope-web` owns. The 186 pages after include "Start from an existing database". `antelope-web` owns that page today, so it is not among the 409. The `dms` repo takes it over.

## Target sidebar

The number after each page is its word limit. The name after each section is the repo that holds its pages.

```text
Getting started  (8 pages, dms)
  Introduction  500
  Installation  600
  Quickstart  900
  Start from an existing database  1,700
  Tutorial  1,200
  Architecture  550
  Built-in dashboard  1,900
  Run the DMS inside AdonisJS  600

Building  (10 pages, dms)
  Project setup  800
  Pages and components  2,300
  Page layouts  1,400
  Navigation  1,900
  Layout banners  700
  Settings pages  900
  Actions and reactivity  2,200
  Live pages  1,800
  Periods  2,200
  Localization  1,100

Components  (22 pages, dms)
  Overview  1,600
  Layout and containers  1,700
  Composition  800
  KPI, chart and ranking cards  1,300
  Charts  2,000
  Display blocks  1,400
  Lists and settings  1,000
  Matrix  1,200
  Calendar  2,300
  Calendar routes  2,200
  Forms/
    Overview  1,900
    Fields  1,800
    Sections and saving  1,700
    Validation and watches  1,000
  Tables/
    Overview  2,300
    Columns and cells  2,300
    Cards, boards and groups  1,700
    Filters and views  2,100
    Row and bulk actions  2,400
    Row drawers  1,800
    Add, edit and reorder rows  1,500
    Tables over your own route  1,100

Data  (6 pages, dms)
  Data controllers  1,450
  Data types  2,200
  Custom data types  1,200
  File storage  1,050
  Money  1,000
  Exports and jobs  1,300

Auth and tenancy  (11 pages, dms)
  Sign-in  2,300
  Login providers  900
  Sessions and tokens  1,000
  Protect a route  1,200
  Roles and permissions  2,400
  Users  1,100
  Workspaces  2,000
  Invites  1,400
  Workspace creation, export and deletion  1,800
  Audit trail  2,400
  Store events in ClickHouse  1,300

Backend services  (6 pages, dms)
  Hooks  1,800
  Realtime  1,000
  Notifications  1,900
  E-mails  2,200
  Request helpers  900
  Automation nodes  1,400

Design system  (4 pages, dms)
  Change the design  2,200
  Sidebar, charts, surfaces and glass  1,900
  Logo and footer  650
  Atoms and classes  1,500

Extending the dashboard  (10 pages, dms)
  Write a component  1,200
  Dashboard chrome  2,300
  Widgets and overlays  1,400
  Table displays  1,400
  Component events  900
  Requests, session and permissions  1,900
  Realtime in Vue  1,900
  Page context  2,200
  UI toolkit  2,500
  Utilities  1,000

AI and coding agents  (18 pages, dms)
  Overview  700
  Install the plugin  700
  Skills  1,800
  Best practices  1,000
  MCP server  2,400
  Connect your own agent  2,000
  What an agent may read and do  2,000
  Dashboard actions  1,200
  Hide values from AI  1,400
  Mockups/
    Overview  1,000
    Create a mockup  1,200
    Viewer  2,300
    Review and build  2,200
    Mockups of live pages  1,500
    Spec file  2,300
    Nodes and sketches  2,200
    Tables and forms in a mockup  1,500
    Modules in a mockup  1,700

Configure and ship  (8 pages, dms)
  Configuration  2,500
  Distributable module  1,600
  End-to-end tests  1,900
  Lint and checks  1,800
  Deployment  2,300
  Troubleshooting  1,200
  The interface package  900
  The builder interface  2,000

Frontend server  (11 pages, dms-frontend)
  Introduction  800
  The ajs dms CLI  2,400
  Configuration  1,100
  Frontend modules  2,500
  Test and type-check a module  1,600
  Server routes  1,200
  Sessions and sign-in  1,400
  Rendering  1,200
  Data loading  1,800
  Routing and the backend proxy  1,800
  Security  950

Modules / AI assistant  (8 pages, dms-assistant)
  Introduction and install  1,500
  Connect the assistant  1,000
  Chat and changes  1,700
  Settings and activity  1,900
  Configuration and production  2,400
  Second-tier agents  1,100
  Extending  1,800
  Troubleshooting  800

Modules / AntelopeJS Cloud  (5 pages, dms-antelope-cloud)
  Introduction and install  900
  First-run setup  1,100
  Publishing and environments  1,600
  Resources, variables and logs  1,000
  Development environment  900

Modules / Database  (5 pages, dms-database)
  Introduction and install  800
  Schemas and diagram  900
  Data browser  1,200
  Query console  800
  Extending  1,800

Modules / API  (5 pages, dms-api)
  Introduction and install  700
  Health and request logs  1,000
  Routes and Tester  600
  Configuration and settings  800
  Extending  1,700

Modules / Automation  (7 pages, dms-automation)
  Introduction and install  800
  Configuration  1,000
  Procedures and library  1,500
  Builder  1,200
  Runs  950
  Extending  2,300
  Troubleshooting  700

Modules / SaaS  (12 pages, dms-saas)
  Introduction and install  1,400
  Configuration  2,400
  Public screens  800
  Workspaces and users  1,500
  Plans and features  1,100
  Invoices and billing rules  700
  Stripe  1,900
  Operations  1,600
  Automation nodes  1,400
  Extending  2,300
  Lifecycle and usage billing  2,100
  Troubleshooting  900

Modules / Translation  (5 pages, dms-lang)
  Introduction and install  800
  Configuration  800
  Translate  1,500
  Workspaces  700
  Extending  1,900

Modules / Mailing  (8 pages, dms-mailing)
  Introduction and install  1,000
  Configuration and settings  1,000
  Templates and editor  1,200
  Sends and suppression list  1,400
  Send from code  2,500
  Webhooks  600
  Automation nodes  1,200
  Troubleshooting  800

Modules / Marketing  (11 pages, dms-marketing)
  Introduction  600
  Installation  2,000
  Configuration and settings  1,900
  Traffic and acquisition  1,900
  Heatmaps  2,300
  Funnels  1,300
  A/B tests  1,500
  Websites  1,100
  Tracker and custom events  1,400
  Extending and HTTP API  2,400
  Troubleshooting  500

Modules / Media  (6 pages, dms-media)
  Introduction and install  800
  Configuration and image sizes  850
  Library  1,700
  Asset fields  1,500
  Extending  1,900
  Troubleshooting  500
```

The Modules folder also shows its index page. The top level has 12 entries.

## One owner per subject

These subjects have several pages today. Each one gets a single owner, and the other pages link to it.

| Subject | Today | Owner after |
| --- | --- | --- |
| Connect an external database | 7 pages: 2 for MCP, 2 for the builder, 1 each for the assistant, the Database module and the site | `getting-started/existing-database`. What the AI sees of the values goes to `ai-and-claude-code/hide-fields-from-ai`. |
| Options of a block | The generated tables of Components, and hand-written tables in `interface-dms/docs/3.base` | The generated table on the block's page in `components` |
| Row actions | 4 pages: row actions, bulk actions, confirmations and the interface page | `components/tables/row-actions` |
| Periods | The selector, the period guide and the request helpers | `building/period-filtering` |
| Live pages | The guide, the toggle, the toolbar and the table page | `building/live-pages` |
| Permissions | The guide page and the interface page | `auth-and-tenancy/auth-and-permissions` |
| E-mails | 5 pages in 3 sections | `backend-services/emails` |
| Design system | 10 pages in Extending the dashboard, 1 for the builder and 1 for the mockup routes | The `design-system` section |
| Frontend module contract | `building/frontend-layer` and 5 pages of `dms-frontend` | `frontend/frontend-modules` |
| Deployment | `building/deployment` and `frontend/deployment/production` | `shipping/deployment` |
| Automation nodes | One page in the middle of the lint pages | Each repo documents the nodes it registers |

## What leaves the site

23 pages go with no page to replace them. The verdict tables give the reason for each one.

- Seven describe how the Marketing module works inside. The files move to its `docs/design/` folder, which the site already skips.
- Six describe how our mockup viewer, our assistant and our backend talk to each other.
- Four hold lint internals, which move to the plugin's docs on GitHub.
- Three are lists of links or pointers that repeat the sidebar.
- The last three are the page that draws our own docs previews, a walkthrough of calls that only our assistant makes, and an assistant page whose facts are all on other pages.

## Rules that keep the sidebar small

- A folder shows at most 12 entries, pages and subfolders together.
- A page that passes its word limit gets shorter. It splits only when it covers two subjects.
- A new option goes in the source comment. A new page needs a subject that no page owns.
- Each block type keeps exactly one page that holds its preview and its option table. `docs:catalog:check` already enforces this rule, and several types may share a page.
- Notes about how we build the DMS go in `docs/design/` or in the repo's contributor files.

The docs check of `tooling-configs` can enforce the first two rules. Its message has to change from "split the page" to "shorten the page", and it has to count the entries of a folder.

## Order of the rewrite

1. **Move the descriptions into the source first.** The interface tables describe options that the source does not describe yet. In `interface-dms`, 825 of the 1,702 members of the public interfaces have a TSDoc comment. In the block catalog, 217 of the 627 top-level options have a description. Deleting the tables before this step loses those descriptions.
2. **Rewrite the `dms` repo one section at a time.** One pull request covers one section and stays within its word limits.
3. **Rewrite `dms-frontend` and the ten modules.** These repos do not depend on each other, so the work can run in parallel.
4. **Update the site in `antelope-web`.** It stops reading the interface folders as sections of their own, and it redirects each old address to its new page. The site reads the `main` branch of each repo, so the redirects for a section merge on the same day as that section.

Three things break if the rewrite forgets them:

- Of the 1,569 links between docs pages, 1,067 point to a page that changes address or goes.
- The skills in `packages/dms/skills` send agents to `node_modules/@antelopejs/interface-dms/docs`. That folder ships on npm, and the `docs` folder of `@antelopejs/dms` does not. The skills have to point to the type declarations or to the site.
- The lint messages, the dashboard's empty home page, the README files and `docs-skills.mjs` hold docs addresses in code.

## Verdict on each page

92 pages keep their address, 93 move, 201 merge into another page and 23 go. A page that is kept or moved is still rewritten to its word limit. A merge into two pages splits the content by subject.

### Getting started

Paths are under `/docs/getting-started`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 530 | Keep |  |
| `installation` | 622 | Keep | Takes the frontend install steps from dms-frontend. |
| `quickstart` | 928 | Keep |  |
| `tutorial` | 1,364 | Keep |  |
| `architecture` | 554 | Keep |  |
| `built-in-dashboard` | 2,880 | Keep |  |
| `adonisjs` | 662 | Keep |  |

### Building

Paths are under `/docs/building`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 410 | Delete | A list of links that repeats the sidebar. |
| `project-setup` | 815 | Keep |  |
| `configuration` | 3,100 | Move to `shipping/configuration` | Every module option in one place. |
| `pages-and-components` | 3,153 | Keep | Owns pages; takes the interface page on the same subject. |
| `navigation` | 2,037 | Keep | Takes quick actions and dynamic menu entries. |
| `actions-and-reactivity` | 2,163 | Keep | Takes action targets and watch types from the interface pages. |
| `backend-services` | 2,804 | Merge into `backend-services/hooks`, `backend-services/notifications`, `backend-services/realtime`, `backend-services/emails`, `data/exports`, `auth-and-tenancy/tenant-lifecycle` | Six subjects on one page, each with its own interface page today. |
| `localization` | 1,184 | Keep |  |
| `frontend-layer` | 2,798 | Merge into `frontend/frontend-modules` | dms-frontend documents the same `dms.frontend.ts` entry; the loader owns it. |
| `frontend-cli` | 315 | Delete | A pointer to the CLI pages of dms-frontend, which hold every command. |
| `distributable-module` | 1,241 | Move to `shipping/distributable-module` |  |
| `deployment` | 1,693 | Move to `shipping/deployment` | Owns the whole deployment, both processes. |
| `troubleshooting` | 623 | Move to `shipping/troubleshooting` |  |
| `component-check` | 495 | Merge into `shipping/lint-and-checks` | One check among those a module runs. |
| `settings-pages` | 924 | Keep |  |
| `end-to-end-tests` | 883 | Move to `shipping/end-to-end-tests` |  |
| `e2e-kit` | 2,296 | Merge into `shipping/end-to-end-tests` | The export and option lists move to TSDoc. |
| `live-pages` | 1,523 | Keep | Owns Live and Pause, with the toggle, the toolbar and live tables. |
| `design-system-lint` | 1,608 | Move to `shipping/lint-and-checks` | One lint page for module authors. The debt and commit hook sections go. |
| `automation-nodes` | 2,393 | Move to `backend-services/automation-nodes` | Each repo documents the nodes it registers. |
| `e-mail-lint` | 465 | Delete | Lint internals. The text moves to the plugin's own docs on GitHub. |
| `design-system-lint-rules` | 3,233 | Merge into `shipping/lint-and-checks` | The page keeps one line per rule. The detail and its anchors move to the plugin's docs on GitHub. |
| `design-system-lint-class-positions` | 651 | Delete | Lint internals. The text moves to the plugin's own docs on GitHub. |
| `design-system-lint-surface-shadows` | 469 | Delete | Detail of one rule. It moves to the plugin's own docs on GitHub. |
| `design-system-lint-card-frames` | 615 | Delete | Detail of one rule. It moves to the plugin's own docs on GitHub. |
| `store-events-in-clickhouse` | 1,659 | Move to `auth-and-tenancy/store-events-in-clickhouse` | Next to the audit trail it moves. |

### Components

Paths are under `/docs/components`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 612 | Keep |  |
| `block-fundamentals` | 2,034 | Merge into `components/overview` | What every block shares belongs on the first page. |
| `layout-and-containers` | 399 | Keep | Becomes one page for all the containers. |
| `layout-and-containers/grid` | 527 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/stacks` | 265 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/spacer` | 255 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/card` | 275 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/tabs` | 476 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/guard` | 335 | Merge into `components/layout-and-containers` |  |
| `layout-and-containers/placeholder` | 106 | Merge into `components/layout-and-containers` | 87 words. |
| `layout-and-containers/page-toolbar` | 808 | Merge into `building/live-pages` | The toolbar exists for live data and periods. |
| `layout-and-containers/composition` | 1,051 | Move to `components/composition` |  |
| `charts-and-widgets` | 513 | Merge into `components/dashboard-cards` |  |
| `charts-and-widgets/kpi-card` | 809 | Move to `components/dashboard-cards` |  |
| `charts-and-widgets/chart-card` | 566 | Merge into `components/dashboard-cards` |  |
| `charts-and-widgets/top-list-card` | 438 | Merge into `components/dashboard-cards` |  |
| `charts-and-widgets/period-selector` | 995 | Merge into `building/period-filtering` | One page for periods, from the selector to the route. |
| `charts-and-widgets/live-toggle` | 313 | Merge into `building/live-pages` |  |
| `charts-and-widgets/charts` | 864 | Move to `components/charts` | One page: shared options, then one short section per chart. |
| `charts-and-widgets/charts/line` | 205 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/donut` | 195 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/pie` | 155 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/radial-bar` | 168 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/heatmap` | 369 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/area` | 178 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/range-area` | 187 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/bar` | 165 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/column` | 266 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/scatter` | 192 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/mixed` | 177 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/radar` | 213 | Merge into `components/charts` |  |
| `charts-and-widgets/charts/candlestick` | 190 | Merge into `components/charts` |  |
| `display-blocks` | 289 | Keep | Becomes one page for six blocks. |
| `display-blocks/stat-group` | 352 | Merge into `components/display-blocks` |  |
| `display-blocks/key-value-list` | 363 | Merge into `components/display-blocks` |  |
| `display-blocks/nav-card-grid` | 344 | Merge into `components/display-blocks` |  |
| `display-blocks/empty-state` | 282 | Merge into `components/display-blocks` |  |
| `display-blocks/banner` | 386 | Merge into `components/display-blocks` |  |
| `display-blocks/code-block` | 216 | Merge into `components/display-blocks` |  |
| `lists-and-settings` | 213 | Keep | Becomes one page for three subjects. |
| `lists-and-settings/activity-feed` | 432 | Merge into `components/lists-and-settings` |  |
| `lists-and-settings/meter` | 261 | Merge into `components/lists-and-settings` |  |
| `lists-and-settings/section` | 603 | Merge into `components/lists-and-settings` |  |
| `forms` | 2,810 | Keep |  |
| `forms/sections` | 1,099 | Merge into `components/forms/saving` | A form's sections decide how it saves. |
| `forms/saving` | 1,562 | Keep |  |
| `forms/field-notes` | 611 | Merge into `components/forms/fields` |  |
| `forms/field-types` | 1,485 | Move to `components/forms/fields` |  |
| `forms/resource-form` | 606 | Merge into `components/forms` |  |
| `forms/custom-inputs` | 647 | Merge into `components/forms/fields` |  |
| `forms/validation-and-watches` | 905 | Keep |  |
| `tables` | 3,009 | Keep | Takes the pager, the footer and the empty states. |
| `tables/views` | 2,104 | Move to `components/tables/filters-and-views` |  |
| `tables/empty-states` | 581 | Merge into `components/tables` |  |
| `tables/reorder` | 712 | Merge into `components/tables/editing` |  |
| `tables/confirmations` | 1,448 | Merge into `components/tables/row-actions` | A confirmation is part of an action. |
| `tables/columns-and-displays` | 1,763 | Keep |  |
| `tables/filters-and-tabs` | 1,181 | Merge into `components/tables/filters-and-views` | A view is a saved set of filters. |
| `tables/row-actions` | 2,226 | Keep |  |
| `tables/add-and-edit-forms` | 737 | Merge into `components/tables/editing` |  |
| `tables/live-pages` | 1,609 | Merge into `building/live-pages`, `data/exports` | Two subjects, each with an owner. |
| `tables/inline-edit` | 757 | Move to `components/tables/editing` |  |
| `tables/grouped-display` | 935 | Merge into `components/tables/cards-and-groups` |  |
| `tables/cell-displays` | 1,749 | Merge into `components/tables/columns-and-displays` |  |
| `tables/cards` | 1,022 | Move to `components/tables/cards-and-groups` |  |
| `tables/pagination` | 436 | Merge into `components/tables` |  |
| `tables/source-tables` | 1,315 | Keep |  |
| `tables/bulk-actions` | 952 | Merge into `components/tables/row-actions` |  |
| `tables/row-drawers` | 2,972 | Keep |  |
| `tables/footer-summaries` | 668 | Merge into `components/tables` |  |
| `custom-component` | 804 | Move to `extending-the-dashboard/custom-component` |  |
| `data-types` | 2,757 | Move to `data/data-types` |  |
| `data-controller` | 954 | Move to `data/data-controller` |  |
| `derived-controller` | 526 | Merge into `data/data-controller` |  |
| `file-storage` | 1,090 | Move to `data/file-storage` |  |
| `matrix` | 1,371 | Keep |  |
| `money` | 1,045 | Move to `data/money` |  |
| `calendar` | 3,096 | Keep |  |
| `calendar-save-route` | 1,204 | Merge into `components/calendar-routes` |  |
| `calendar-booking` | 659 | Merge into `components/calendar-routes` |  |
| `calendar-routes` | 2,264 | Keep |  |

### Auth and tenancy

Paths are under `/docs/auth-and-tenancy`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 294 | Merge into `auth-and-tenancy/authentication` | 248 words that introduce the section. |
| `authentication` | 2,742 | Keep |  |
| `auth-and-permissions` | 2,937 | Keep | Owns roles, permissions and guards. |
| `multi-tenant` | 1,172 | Keep | Owns tenant scope and membership. |
| `saas-mode` | 1,117 | Merge into `modules/saas/introduction` | It documents `dms-saas`, whose own pages cover sign-up, plans and suspension. |
| `login-providers` | 766 | Keep |  |
| `sessions` | 623 | Keep |  |
| `audit-trail` | 3,010 | Keep |  |
| `audit-trail-values` | 759 | Merge into `auth-and-tenancy/audit-trail` | Split off for length only. |

### Extending the dashboard

Paths are under `/docs/extending-the-dashboard`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 522 | Merge into `extending-the-dashboard/custom-component` | The table of extension points opens the section. |
| `dashboard-chrome` | 3,090 | Keep |  |
| `widgets-and-overlays` | 1,836 | Keep |  |
| `theming-and-branding` | 3,102 | Move to `design-system/overview` |  |
| `custom-data-types` | 1,283 | Move to `data/custom-data-types` |  |
| `table-view-displays` | 1,754 | Keep |  |
| `component-events` | 1,034 | Keep |  |
| `period-filtering` | 3,049 | Move to `building/period-filtering` |  |
| `logo-and-footer` | 783 | Move to `design-system/logo-and-footer` |  |
| `atom-markers` | 271 | Merge into `design-system/atoms-and-classes` |  |
| `raw-control-atoms` | 1,082 | Merge into `design-system/atoms-and-classes` |  |
| `design-classes` | 1,017 | Move to `design-system/atoms-and-classes` |  |
| `sidebar-and-menu` | 553 | Merge into `design-system/theme-settings` |  |
| `chart-style` | 568 | Merge into `design-system/theme-settings` |  |
| `icon-wells-and-surfaces` | 733 | Move to `design-system/theme-settings` | One page for the settings of `theme.json`. |
| `color-modes` | 341 | Merge into `design-system/overview` |  |
| `glass-and-gradients` | 1,282 | Merge into `design-system/theme-settings` |  |

### Frontend composables

Paths are under `/docs/frontend-composables`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 259 | Delete | A list of links that repeats the sidebar. |
| `authenticated-requests` | 2,299 | Move to `extending-the-dashboard/authenticated-requests` |  |
| `realtime-and-notifications` | 2,509 | Move to `extending-the-dashboard/realtime-and-notifications` |  |
| `page-context` | 3,075 | Move to `extending-the-dashboard/page-context` |  |
| `ui-toolkit` | 2,931 | Move to `extending-the-dashboard/ui-toolkit` |  |
| `utilities` | 1,231 | Move to `extending-the-dashboard/utilities` |  |
| `error-feedback` | 399 | Merge into `extending-the-dashboard/ui-toolkit`, `shipping/lint-and-checks` | The composable goes to the toolkit, the catch check to the checks. |

### AI and coding agents

Paths are under `/docs/ai-and-claude-code`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `overview` | 726 | Keep |  |
| `dms-assistant` | 412 | Delete | Its facts are in AI capabilities and in the assistant's Extending and Production pages. |
| `mockups` | 1,143 | Keep |  |
| `mockups/viewer` | 2,254 | Keep |  |
| `mockups/modules` | 3,059 | Keep |  |
| `mockups/settings-and-layouts` | 1,164 | Merge into `ai-and-claude-code/mockups/spec` |  |
| `mockups/browser-events` | 236 | Delete | Messages between our viewer and our assistant. |
| `mockups/events` | 1,134 | Delete | The event stream of our own viewer. |
| `mockups/new-mockup` | 1,404 | Keep |  |
| `mockups/viewer-modes` | 1,226 | Merge into `ai-and-claude-code/mockups/viewer` |  |
| `mockups/spec-entities` | 1,004 | Merge into `ai-and-claude-code/mockups/spec` | Split off for length only. |
| `mockups/compiled-state` | 776 | Delete | A compiler output, and how we regenerate our own schema file. |
| `mockups/verify` | 625 | Merge into `ai-and-claude-code/mcp-server` | One MCP tool among the others. |
| `mockups/design-routes` | 601 | Delete | The routes of our own editor. |
| `mockups/comments` | 2,610 | Keep |  |
| `mockups/annotations` | 961 | Delete | The storage format of comments. Readers use the viewer. |
| `mockups/live-pages` | 1,857 | Keep |  |
| `mockups/spec` | 1,668 | Keep |  |
| `mockups/nodes` | 2,636 | Keep |  |
| `mockups/controller-blocks` | 1,938 | Keep |  |
| `mockups/sketch-check` | 700 | Merge into `ai-and-claude-code/mockups/nodes` | The rules belong with sketches. TSDoc documents `checkSketch`. |
| `mockups/http-api` | 3,274 | Delete | Development routes for the platform owner. No other DMS repo calls them. |
| `coding-agent/install` | 705 | Move to `ai-and-claude-code/install` |  |
| `coding-agent/skill-catalog` | 2,114 | Move to `ai-and-claude-code/skill-catalog` | Stays generated by `docs-skills.mjs`. |
| `coding-agent/best-practices` | 778 | Move to `ai-and-claude-code/best-practices` |  |
| `coding-agent/design-fidelity` | 562 | Merge into `ai-and-claude-code/best-practices` | The same comparison, told twice. |
| `coding-agent/module-skills` | 306 | Merge into `ai-and-claude-code/skill-catalog` |  |
| `mcp-and-tools/mcp-server` | 3,070 | Move to `ai-and-claude-code/mcp-server` |  |
| `mcp-and-tools/ai-capabilities` | 775 | Move to `ai-and-claude-code/ai-capabilities` |  |
| `mcp-and-tools/external-databases` | 934 | Merge into `getting-started/existing-database`, `ai-and-claude-code/mcp-server` | The access rule goes to the guide, the mapping tool to the server page. |
| `mcp-and-tools/connected-database-values` | 702 | Merge into `ai-and-claude-code/hide-fields-from-ai` | One page for what the AI never sees. |
| `mcp-and-tools/block-preview-page` | 991 | Delete | It draws the previews of these docs. The `docsPreview` option stays in Configuration. |
| `mcp-and-tools/block-requests` | 499 | Merge into `ai-and-claude-code/mcp-server` |  |
| `mcp-and-tools/data-tools-and-member-tokens` | 2,231 | Merge into `ai-and-claude-code/ai-capabilities` |  |
| `mcp-and-tools/dashboard-actions` | 1,469 | Move to `ai-and-claude-code/dashboard-actions` |  |
| `mcp-and-tools/connect-your-own-agent` | 2,805 | Move to `ai-and-claude-code/connect-your-own-agent` |  |
| `mcp-and-tools/hide-fields-from-ai` | 1,123 | Move to `ai-and-claude-code/hide-fields-from-ai` |  |

### Interfaces, builder

Paths are under `/docs/interfaces/builder`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 593 | Move to `shipping/builder-interface` | Two packages of ours call it. One page says what it does, and TSDoc holds the operations. |
| `a-chart-without-code` | 885 | Delete | It walks through the calls that our assistant makes. |
| `design-system` | 2,731 | Merge into `design-system/overview` | The same design files, read through functions. |
| `external-databases` | 3,014 | Merge into `shipping/builder-interface`, `getting-started/existing-database` | The guide keeps what a connection writes. |
| `connect-a-database` | 1,678 | Merge into `shipping/builder-interface`, `getting-started/existing-database` |  |
| `addressing-and-structure` | 1,353 | Merge into `shipping/builder-interface` |  |
| `catalog` | 1,510 | Merge into `shipping/builder-interface` |  |
| `page-operations` | 2,176 | Merge into `shipping/builder-interface` |  |
| `resources` | 1,703 | Merge into `shipping/builder-interface` |  |
| `queries` | 2,803 | Merge into `shipping/builder-interface` |  |
| `values` | 743 | Merge into `shipping/builder-interface` |  |
| `results-and-errors` | 1,421 | Merge into `shipping/builder-interface` |  |
| `drafts-and-preview` | 1,554 | Merge into `shipping/builder-interface` |  |

### Interfaces, `interface-dms`

Paths are under `/docs/interfaces`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `core/introduction` | 1,486 | Merge into `shipping/interface-package` | It repeats the subpath map. |
| `core/layout-banners` | 1,250 | Move to `building/layout-banners` |  |
| `core/modules-and-dynamic-menus` | 1,550 | Merge into `building/navigation`, `shipping/distributable-module` |  |
| `core/frontend-modules-and-request-helpers` | 1,688 | Move to `backend-services/request-helpers` | `AddFrontendModule` goes to Frontend modules, upload tokens to File storage, the period of a request to Periods. |
| `core/tenant-data-export` | 1,467 | Move to `auth-and-tenancy/tenant-lifecycle` |  |
| `core/ai-agents` | 473 | Merge into `ai-and-claude-code/ai-capabilities` |  |
| `core/pages-and-modules` | 3,125 | Merge into `building/pages-and-components` | Same subject as the guide page. |
| `core/components` | 2,362 | Merge into `building/actions-and-reactivity`, `components/overview` |  |
| `core/permissions` | 1,858 | Merge into `auth-and-tenancy/auth-and-permissions` | Same subject as the guide page. |
| `core/tenancy` | 3,101 | Merge into `auth-and-tenancy/multi-tenant`, `auth-and-tenancy/tenant-lifecycle` |  |
| `core/invites` | 2,109 | Move to `auth-and-tenancy/invites` |  |
| `core/hooks` | 2,440 | Move to `backend-services/hooks` |  |
| `core/realtime` | 1,141 | Move to `backend-services/realtime` |  |
| `core/quick-actions` | 678 | Merge into `building/navigation` |  |
| `auth/introduction` | 702 | Merge into `auth-and-tenancy/protect-routes` |  |
| `auth/authentication` | 1,433 | Move to `auth-and-tenancy/protect-routes` |  |
| `auth/tokens-and-sessions` | 1,559 | Merge into `auth-and-tenancy/sessions` |  |
| `auth/users` | 1,666 | Move to `auth-and-tenancy/users` |  |
| `auth/external-identities` | 572 | Merge into `auth-and-tenancy/login-providers` |  |
| `base/introduction` | 1,556 | Merge into `shipping/interface-package` |  |
| `base/display-blocks` | 1,744 | Merge into `components/display-blocks` | Hand-written copy of the block options. |
| `base/page-layouts` | 2,554 | Move to `building/page-layouts` |  |
| `base/table-row-actions` | 1,501 | Merge into `components/tables/row-actions` | Same subject as the guide page. |
| `base/table-filters-and-forms` | 1,452 | Merge into `components/tables/filters-and-views`, `components/tables/editing` |  |
| `base/table-events-and-helpers` | 1,128 | Merge into `components/tables`, `data/exports` |  |
| `base/table-sources-and-gates` | 663 | Merge into `components/tables/source-tables` |  |
| `base/identifier-types` | 432 | Merge into `data/data-types` |  |
| `base/types` | 3,121 | Merge into `components/overview`, `building/actions-and-reactivity` | Shared types. TSDoc holds the shapes. |
| `base/forms` | 2,416 | Merge into `components/forms`, `components/forms/validation-and-watches` |  |
| `base/tables` | 3,078 | Merge into `components/tables`, `components/tables/columns-and-displays` |  |
| `base/charts-and-widgets` | 2,876 | Merge into `components/charts`, `components/dashboard-cards` | Hand-written copy of the block options. |
| `base/layout` | 1,225 | Merge into `components/layout-and-containers` | Hand-written copy of the block options. |
| `base/data-types` | 3,064 | Merge into `data/data-types`, `data/custom-data-types` |  |
| `base/helpers` | 2,277 | Move to `data/exports` | `@Searchable` goes to Data controllers. |
| `notifications/introduction` | 610 | Merge into `backend-services/notifications` |  |
| `notifications/categories-and-subjects` | 1,282 | Merge into `backend-services/notifications` |  |
| `notifications/sending` | 1,924 | Move to `backend-services/notifications` |  |
| `notifications/email` | 487 | Merge into `backend-services/emails` |  |
| `html-render/introduction` | 1,799 | Move to `backend-services/emails` |  |
| `html-render/built-in-emails` | 1,529 | Merge into `backend-services/emails` |  |
| `index` | 1,451 | Move to `shipping/interface-package` | One page: the single installed copy and the subpath map. |

### Frontend server

Paths are under `/docs/frontend`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 918 | Keep |  |
| `installation` | 478 | Merge into `getting-started/installation` | One install page for the DMS. |
| `cli/overview` | 617 | Move to `frontend/cli` | Six commands on one page, one section each. |
| `cli/dev` | 1,124 | Merge into `frontend/cli` |  |
| `cli/build` | 1,107 | Merge into `frontend/cli` |  |
| `cli/start` | 635 | Merge into `frontend/cli` |  |
| `cli/prepare` | 239 | Merge into `frontend/cli` |  |
| `cli/workspaces` | 190 | Merge into `frontend/cli` |  |
| `cli/clean` | 173 | Merge into `frontend/cli` |  |
| `cli/verify-source` | 871 | Merge into `frontend/test-a-module` |  |
| `cli/prepare-types` | 1,453 | Move to `frontend/test-a-module` |  |
| `configuration` | 1,067 | Keep |  |
| `frontend-modules/anatomy` | 1,100 | Move to `frontend/frontend-modules` | Owns the `dms.frontend.ts` contract. |
| `frontend-modules/testing` | 286 | Merge into `frontend/test-a-module` |  |
| `frontend-modules/app-config` | 420 | Merge into `frontend/frontend-modules` |  |
| `frontend-modules/components` | 383 | Merge into `frontend/frontend-modules` |  |
| `frontend-modules/auto-imports` | 776 | Merge into `frontend/frontend-modules` |  |
| `frontend-modules/server-routes` | 1,212 | Move to `frontend/server-routes` |  |
| `frontend-modules/sessions-and-sign-in` | 1,509 | Move to `frontend/sessions-and-sign-in` |  |
| `frontend-modules/route-rules` | 330 | Merge into `frontend/server-routes` |  |
| `frontend-modules/supported-releases` | 376 | Merge into `frontend/frontend-modules` |  |
| `frontend-modules/emails` | 555 | Merge into `backend-services/emails` | One page for e-mails, from the template to the send. |
| `rendering/model` | 834 | Move to `frontend/rendering` |  |
| `rendering/navigation` | 386 | Merge into `frontend/rendering` |  |
| `rendering/data-loading` | 1,892 | Move to `frontend/data-loading` |  |
| `rendering/icons` | 393 | Merge into `frontend/rendering` |  |
| `deployment/production` | 949 | Merge into `shipping/deployment` | One deployment page for both processes. |
| `deployment/workspaces-and-cache` | 722 | Merge into `frontend/cli` |  |
| `deployment/routing-and-proxy` | 1,739 | Move to `frontend/routing-and-proxy` |  |
| `deployment/public-endpoints` | 319 | Merge into `frontend/routing-and-proxy` |  |
| `deployment/security` | 955 | Move to `frontend/security` |  |
| `troubleshooting` | 774 | Merge into `shipping/troubleshooting` | One symptom index for the DMS. |

### Module: AI assistant

Paths are under `/docs/modules/assistant`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 1,945 | Keep |  |
| `faq` | 847 | Keep |  |
| `production` | 511 | Merge into `modules/assistant/configuration` |  |
| `installation` | 580 | Merge into `modules/assistant/introduction` |  |
| `onboarding` | 1,086 | Keep |  |
| `mockups` | 889 | Merge into `ai-and-claude-code/mockups`, `ai-and-claude-code/mockups/new-mockup` | The mockups guide owns the subject. |
| `usage/chat` | 1,650 | Move to `modules/assistant/chat` |  |
| `usage/settings` | 1,710 | Move to `modules/assistant/settings` |  |
| `usage/changes` | 383 | Merge into `modules/assistant/chat` |  |
| `usage/activity` | 584 | Merge into `modules/assistant/settings` |  |
| `configuration` | 3,054 | Keep |  |
| `database-connection` | 2,946 | Merge into `getting-started/existing-database` | It repeats the builder page and lists our own routes. |
| `extending` | 2,132 | Keep |  |
| `second-tier-agents` | 1,322 | Keep |  |

### Module: AntelopeJS Cloud

Paths are under `/docs/modules/antelope-cloud`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 663 | Keep |  |
| `installation` | 319 | Merge into `modules/antelope-cloud/introduction` |  |
| `configuration` | 294 | Merge into `modules/antelope-cloud/introduction` |  |
| `usage/overview` | 200 | Merge into `modules/antelope-cloud/introduction` |  |
| `usage/connection` | 358 | Merge into `modules/antelope-cloud/first-run-setup` |  |
| `usage/first-run-setup` | 684 | Move to `modules/antelope-cloud/first-run-setup` |  |
| `usage/publishing` | 1,222 | Move to `modules/antelope-cloud/publishing` |  |
| `usage/environments` | 809 | Merge into `modules/antelope-cloud/publishing` |  |
| `usage/dashboard` | 362 | Merge into `modules/antelope-cloud/first-run-setup` |  |
| `usage/resources` | 249 | Merge into `modules/antelope-cloud/resources-and-variables` |  |
| `usage/variables` | 573 | Move to `modules/antelope-cloud/resources-and-variables` |  |
| `usage/deployments-and-logs` | 296 | Merge into `modules/antelope-cloud/resources-and-variables` |  |
| `development-environment` | 1,042 | Keep |  |
| `extending` | 55 | Merge into `modules/antelope-cloud/resources-and-variables` | One widget, beside the logs it shows. |

### Module: Database

Paths are under `/docs/modules/database`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 420 | Keep |  |
| `installation` | 206 | Merge into `modules/database/introduction` |  |
| `configuration` | 391 | Merge into `modules/database/introduction` |  |
| `usage/overview` | 203 | Merge into `modules/database/schemas` |  |
| `usage/schemas` | 371 | Move to `modules/database/schemas` |  |
| `usage/diagram` | 715 | Merge into `modules/database/schemas` |  |
| `usage/data-browser` | 539 | Move to `modules/database/data-browser` |  |
| `usage/query-console` | 851 | Move to `modules/database/query-console` |  |
| `usage/external-databases` | 1,139 | Merge into `modules/database/data-browser`, `getting-started/existing-database` | The console part stays. How to connect goes to the guide. |
| `extending` | 2,340 | Keep |  |
| `faq` | 337 | Merge into `modules/database/introduction`, `modules/database/data-browser` | Eight answers, each beside its subject. |

### Module: API

Paths are under `/docs/modules/api`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 507 | Keep |  |
| `installation` | 223 | Merge into `modules/api/introduction` |  |
| `configuration` | 568 | Keep |  |
| `usage/overview` | 786 | Move to `modules/api/monitoring` |  |
| `usage/request-logs` | 395 | Merge into `modules/api/monitoring` |  |
| `usage/routes` | 639 | Move to `modules/api/routes` |  |
| `usage/settings` | 362 | Merge into `modules/api/configuration` |  |
| `extending` | 2,082 | Keep |  |
| `faq` | 550 | Merge into `modules/api/monitoring`, `modules/api/configuration` | The notes for old upgrades go. |

### Module: Automation

Paths are under `/docs/modules/automation`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 581 | Keep |  |
| `installation` | 342 | Merge into `modules/automation/introduction` |  |
| `configuration` | 1,047 | Keep |  |
| `usage/overview` | 1,024 | Merge into `modules/automation/procedures` |  |
| `usage/procedures` | 681 | Move to `modules/automation/procedures` |  |
| `usage/builder` | 1,260 | Move to `modules/automation/builder` |  |
| `usage/runs` | 993 | Move to `modules/automation/runs` |  |
| `usage/library` | 408 | Merge into `modules/automation/procedures` |  |
| `extending` | 1,253 | Keep |  |
| `faq` | 850 | Keep | Loses the answers that repeat Configuration. |
| `reference` | 2,565 | Merge into `modules/automation/extending` | Same subject. TSDoc holds the types. |

### Module: SaaS

Paths are under `/docs/modules/saas`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 507 | Keep |  |
| `installation` | 866 | Merge into `modules/saas/introduction` |  |
| `configuration` | 3,012 | Keep |  |
| `usage/public-screens` | 858 | Move to `modules/saas/public-screens` |  |
| `usage/workspace-settings` | 865 | Merge into `modules/saas/workspaces` |  |
| `usage/dashboard` | 446 | Merge into `modules/saas/workspaces` |  |
| `usage/workspaces` | 489 | Move to `modules/saas/workspaces` |  |
| `usage/users-and-segments` | 347 | Merge into `modules/saas/workspaces` |  |
| `usage/plans` | 1,217 | Move to `modules/saas/plans` |  |
| `usage/invoices` | 381 | Merge into `modules/saas/billing` |  |
| `usage/billing-rules` | 340 | Move to `modules/saas/billing` |  |
| `usage/automation` | 1,711 | Move to `modules/saas/automation-nodes` |  |
| `extending` | 2,444 | Keep |  |
| `faq` | 1,216 | Keep |  |
| `stripe` | 2,240 | Keep |  |
| `operations` | 2,049 | Keep |  |
| `reference` | 477 | Merge into `modules/saas/extending` |  |
| `reference/billing` | 920 | Merge into `modules/saas/lifecycle-and-billing` |  |
| `reference/lifecycle-and-usage` | 2,279 | Move to `modules/saas/lifecycle-and-billing` |  |
| `reference/pages-plans-data` | 995 | Merge into `modules/saas/extending` |  |

### Module: Translation

Paths are under `/docs/modules/lang`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 614 | Keep |  |
| `installation` | 457 | Merge into `modules/lang/introduction` |  |
| `configuration` | 755 | Keep |  |
| `usage/overview` | 390 | Merge into `modules/lang/translate` |  |
| `usage/translation-matrix` | 1,284 | Move to `modules/lang/translate` |  |
| `usage/translation-queue` | 423 | Merge into `modules/lang/translate` |  |
| `usage/workspaces` | 367 | Move to `modules/lang/workspaces` |  |
| `usage/workspace-settings` | 426 | Merge into `modules/lang/workspaces` |  |
| `extending` | 2,387 | Keep |  |
| `faq` | 512 | Merge into `modules/lang/configuration`, `modules/lang/workspaces` | Ten answers, each beside its subject. |

### Module: Mailing

Paths are under `/docs/modules/mailing`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 721 | Keep |  |
| `installation` | 520 | Merge into `modules/mailing/introduction` |  |
| `configuration` | 612 | Keep |  |
| `usage/overview` | 678 | Merge into `modules/mailing/sends` |  |
| `usage/templates` | 578 | Move to `modules/mailing/templates` |  |
| `usage/editor` | 761 | Merge into `modules/mailing/templates` |  |
| `usage/sends` | 779 | Move to `modules/mailing/sends` |  |
| `usage/settings` | 632 | Merge into `modules/mailing/configuration` |  |
| `usage/suppression-list` | 373 | Merge into `modules/mailing/sends` |  |
| `extending` | 3,026 | Keep |  |
| `webhooks` | 656 | Keep |  |
| `automation` | 1,472 | Keep |  |
| `faq` | 1,569 | Keep | Loses the five "I upgraded to" answers. |
| `reference` | 2,797 | Merge into `modules/mailing/extending` | Same subject. TSDoc holds the types. |

### Module: Marketing

Paths are under `/docs/modules/marketing`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 751 | Keep |  |
| `installation` | 2,943 | Keep |  |
| `configuration` | 1,577 | Keep | Takes what a workspace deletion removes and how long data stays. |
| `usage/overview` | 1,494 | Move to `modules/marketing/traffic` |  |
| `usage/acquisition` | 1,045 | Merge into `modules/marketing/traffic` |  |
| `usage/pages-and-heatmaps` | 2,381 | Move to `modules/marketing/heatmaps` |  |
| `usage/page-snapshots` | 1,887 | Merge into `modules/marketing/heatmaps` |  |
| `usage/funnels` | 1,655 | Move to `modules/marketing/funnels` |  |
| `usage/ab-tests` | 1,866 | Move to `modules/marketing/ab-tests` |  |
| `usage/websites` | 1,338 | Move to `modules/marketing/websites` |  |
| `usage/settings` | 891 | Merge into `modules/marketing/configuration` |  |
| `usage/tracking` | 1,699 | Move to `modules/marketing/tracking` |  |
| `extending` | 899 | Keep |  |
| `faq` | 707 | Keep |  |
| `architecture` | 2,294 | Delete | Internal design. The file moves to `docs/design/`, which the site skips. |
| `architecture/tenancy-and-access` | 951 | Delete | Internal design, to `docs/design/`. Configuration keeps deletion and retention. |
| `architecture/http-api` | 2,673 | Merge into `modules/marketing/extending` | The public routes and the collect contract stay. The rest goes to `docs/design/`. |
| `architecture/context-and-period` | 1,114 | Delete | Internal design, to `docs/design/`. |
| `architecture/snapshots-and-heatmaps` | 2,750 | Delete | Internal design, to `docs/design/`. |
| `architecture/ab-assignment` | 753 | Delete | Internal design, to `docs/design/`. |
| `architecture/interface` | 731 | Delete | Internal design, to `docs/design/`. |
| `architecture/frontend` | 751 | Delete | Internal design, to `docs/design/`. |
| `reference` | 2,760 | Merge into `modules/marketing/extending` | Same subject. TSDoc holds the types. |

### Module: Media

Paths are under `/docs/modules/media`.

| Page today | Words | Verdict | Reason or note |
| --- | ---: | --- | --- |
| `introduction` | 564 | Keep |  |
| `installation` | 409 | Merge into `modules/media/introduction` |  |
| `configuration` | 659 | Keep |  |
| `usage/overview` | 631 | Merge into `modules/media/library` |  |
| `usage/library` | 751 | Move to `modules/media/library` |  |
| `usage/uploads` | 266 | Merge into `modules/media/library` |  |
| `usage/file` | 255 | Merge into `modules/media/library` |  |
| `usage/image-editor` | 231 | Merge into `modules/media/library` |  |
| `usage/data-export` | 208 | Merge into `modules/media/library` |  |
| `usage/image-sizes` | 245 | Merge into `modules/media/configuration` |  |
| `extending` | 3,208 | Keep |  |
| `faq` | 667 | Keep |  |
| `reference` | 1,828 | Move to `modules/media/asset-fields` | How to declare an asset field, bind it and set its rights. |
