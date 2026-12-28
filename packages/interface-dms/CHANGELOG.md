# Changelog

## v0.24.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.23.0...interface-v0.24.0)

### 🚀 Enhancements

- **dms:** Let AI agents read a page's figures, charts and custom blocks ([#2012](https://github.com/AntelopeJS/dms/pull/2012))
- Serve interface-database 0.5, with the corrections of the review ([#2220](https://github.com/AntelopeJS/dms/pull/2220))

### 🔥 Performance

- **table-view:** List again once when rows are archived or restored ([#2132](https://github.com/AntelopeJS/dms/pull/2132))
- **dms:** Keep a member's access between requests, when asked to ([#2125](https://github.com/AntelopeJS/dms/pull/2125))

### 🩹 Fixes

- **dms-ui:** Fix the defects a review of the layer found ([#2081](https://github.com/AntelopeJS/dms/pull/2081))
- **layout:** Fix the defects a review of the layout, core and sign-in layers found ([#2101](https://github.com/AntelopeJS/dms/pull/2101))
- **interface-dms:** Fix the defects a review of the interface packages found ([#2103](https://github.com/AntelopeJS/dms/pull/2103))
- **interface-dms:** Keep the values an edit does not mean to change ([#2104](https://github.com/AntelopeJS/dms/pull/2104))
- **page:** Keep the record and buttons of an open page when its layout is asked again ([#2109](https://github.com/AntelopeJS/dms/pull/2109))
- **table-view:** Renumber on the server the reorder rows that share a position ([#2110](https://github.com/AntelopeJS/dms/pull/2110))
- **dms:** Fix the sign-in, onboarding, member and erasure defects a review of the backend found ([#2111](https://github.com/AntelopeJS/dms/pull/2111))
- **table-view:** Answer an added row whose key is not its primary key, and refuse an archive with no ids ([#2146](https://github.com/AntelopeJS/dms/pull/2146))
- **invites:** Let a relation field of an invite extension follow the extension's own field ([#2158](https://github.com/AntelopeJS/dms/pull/2158))
- **blocks:** Describe the options of a block as its schema reads them ([#2163](https://github.com/AntelopeJS/dms/pull/2163))
- **data-types:** Find a stored text that spells a number, a boolean, a date or null ([#2160](https://github.com/AntelopeJS/dms/pull/2160))
- **interface-dms:** Read period, calendar and table keys as documented ([#2167](https://github.com/AntelopeJS/dms/pull/2167))
- **data-types:** Apply the bounds, fallback and checks a type declares ([#2169](https://github.com/AntelopeJS/dms/pull/2169))
- **permissions:** Keep every page under /modules/ for platform owners ([#2170](https://github.com/AntelopeJS/dms/pull/2170))
- **auth:** Admit a member whose route lists a tenant guard before a user ([#2171](https://github.com/AntelopeJS/dms/pull/2171))
- **interface-dms:** Gate a link tab, and announce a member added twice once ([#2173](https://github.com/AntelopeJS/dms/pull/2173))
- **permissions:** Keep a shared component's permissions when one of its pages goes ([#2153](https://github.com/AntelopeJS/dms/pull/2153))
- **invites:** Settle two invitations sent at the same moment on a SQL database ([#2152](https://github.com/AntelopeJS/dms/pull/2152))
- **calendar:** Save an occurrence at the hour New Zealand's clock change repeats or skips where the calendar draws it ([#2148](https://github.com/AntelopeJS/dms/pull/2148))
- **calendar:** Keep the length of an occurrence that starts in the hour a clock change skips ([#2149](https://github.com/AntelopeJS/dms/pull/2149))
- **table-view:** Clear a field hidden because the same write hid the field its condition reads ([#2150](https://github.com/AntelopeJS/dms/pull/2150))
- **dms:** Keep an export whose download was cut ([#2122](https://github.com/AntelopeJS/dms/pull/2122))
- **table-view:** Give the card of a board its actions' permissions when only the kanban option declares it ([#2159](https://github.com/AntelopeJS/dms/pull/2159))
- **table-view:** List a table grouped by a long select, and refuse a filter value it cannot use ([#2195](https://github.com/AntelopeJS/dms/pull/2195))

### 🏡 Chore

- **interface-dms:** Delete the lint directives that suppress nothing ([#2129](https://github.com/AntelopeJS/dms/pull/2129))

### ✅ Tests

- Delete tests that cannot fail and stop slow checkouts ([#2219](https://github.com/AntelopeJS/dms/pull/2219))

#### ⚠️ Breaking Changes

- Serve interface-database 0.5, with the corrections of the review ([#2220](https://github.com/AntelopeJS/dms/pull/2220))

  - **`formSchema` leaves out read-only fields.** The schema no longer
  holds a field declared `readonly` or `disabled`, or a `StringType({
  copyable: true })`, so `parsed.data` never holds its value. A route that
  stored such a value must compute it, or add it back with its own rule:
  `formSchema(form).extend({ total: z.number().min(0) })`. Remove
  `.strict()` from such a schema, or drop those keys first. A field that
  `disabledWhen` or a watch locks keeps its value: the route must still
  check it.
  - **MySQL and MariaDB go through `@antelopejs/sql`.**
  `@antelopejs/mysql` has no release for `@antelopejs/interface-database`
  0.5. Replace the package and keep the configuration, as its [migration
  page](https://github.com/AntelopeJS/mysql/blob/main/docs/migration.md)
  shows. No data moves.
  - **Connect installs the drivers built for
  `@antelopejs/interface-database` 0.5**: `@antelopejs/postgres` `>=0.5.0
  <0.6.0`, `@antelopejs/sql` `>=0.3.0 <0.4.0`, `@antelopejs/mongodb`
  `>=1.11.0 <1.12.0` and `@antelopejs/rethinkdb` `>=1.11.0 <1.12.0`. A
  project on another line is offered no driver.
  - **`builder_configure_project` writes no server and no account into an
  `@antelopejs/sql` module.** It refuses a literal `dialect`, and the
  members of the PostgreSQL, MySQL, MariaDB and SQL Server pools that name
  a server, an account or a key. Set them through the connection's
  variable.
  - **Set a sender for the mail server.** `@antelopejs/nodemailer` 0.2
  refuses a message with no sender, and the DMS sends its invitations and
  password resets without one. Set `defaults: { from:
  "no-reply@your-domain" }` in its configuration. With `ethereal: true`
  the test account is the sender.
  - **Update `@antelopejs/dms` and every DMS module together**, with
  `@antelopejs/core` 1.27.2 first.

### ❤️ Contributors

- Antony Rizzitelli

## v0.23.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.22.0...interface-v0.23.0)

### 🚀 Enhancements

- **interface-dms:** Share AutomationRegistrationLifecycle with the modules ([ea49de4](https://github.com/AntelopeJS/dms/commit/ea49de40acca882121a98083fb1a92c9117e2f1b))
- **interface-dms:** Add dataTypeFilter to filter a field without a column ([#2014](https://github.com/AntelopeJS/dms/pull/2014))
- **interface-dms:** Retire the admissions a killed server left on an open workspace ([#2009](https://github.com/AntelopeJS/dms/pull/2009))
- **interface-dms:** Combine and compare in a FieldCondition ([#2021](https://github.com/AntelopeJS/dms/pull/2021))
- **dms:** Let a refresh name the blocks it reloads ([#2018](https://github.com/AntelopeJS/dms/pull/2018))
- **dms:** Warn when two children of a block share a slot ([#2047](https://github.com/AntelopeJS/dms/pull/2047))
- **dms:** Warn when a board groups on an unfilterable column ([#2048](https://github.com/AntelopeJS/dms/pull/2048))
- **interface-dms:** Offer autoYRange and the series stroke on the charts that draw them ([#2049](https://github.com/AntelopeJS/dms/pull/2049))
- **dms:** Login provider management, invitation acceptance and account limits ([#2075](https://github.com/AntelopeJS/dms/pull/2075))

### 🔥 Performance

- **dms:** Check the credential once per request ([#2001](https://github.com/AntelopeJS/dms/pull/2001))
- **dms:** Read invites, role holders and notification facets in a fixed number of queries ([#2013](https://github.com/AntelopeJS/dms/pull/2013))

### 🩹 Fixes

- **dms:** Delete the export files of a stopped server ([#2008](https://github.com/AntelopeJS/dms/pull/2008))
- **dms:** Fail the export job of a stopped server after the next start ([#2027](https://github.com/AntelopeJS/dms/pull/2027))
- **dms:** Fail a stopped server's export job while another server runs ([#2037](https://github.com/AntelopeJS/dms/pull/2037))
- **dms:** Keep a notification registration when an ignored one unloads ([#2039](https://github.com/AntelopeJS/dms/pull/2039))
- **interface-dms:** The builder can set the series types of ChartMixed ([#2054](https://github.com/AntelopeJS/dms/pull/2054))
- **dms:** Clearer rules for sign-up, second factor, page access and builder inputs ([#2071](https://github.com/AntelopeJS/dms/pull/2071))
- **dms:** Keep sessions, sign-in limits and account writes consistent ([#2072](https://github.com/AntelopeJS/dms/pull/2072))
- **dms:** Tie realtime sessions to their user and make agent sign-in clearer ([#2073](https://github.com/AntelopeJS/dms/pull/2073))
- **dms:** Align the builder, files, exports and saved data with the rules of their page ([#2074](https://github.com/AntelopeJS/dms/pull/2074))
- **dms:** Bound inputs and tighten checks on roles, invitations and sessions ([#2077](https://github.com/AntelopeJS/dms/pull/2077))
- **dms:** Check stored values, addresses and sessions in the dashboard ([#2078](https://github.com/AntelopeJS/dms/pull/2078))

### 💅 Refactors

- **interface-dms:** Remove the chart options width and rawCss, and CreateResourceInput.displayName ([#2043](https://github.com/AntelopeJS/dms/pull/2043))

### 📖 Documentation

- **interface-dms:** Describe every public option in the source ([#2022](https://github.com/AntelopeJS/dms/pull/2022))
- **dms:** Rewrite Getting started and Building on 18 pages ([#2028](https://github.com/AntelopeJS/dms/pull/2028))
- **dms:** Give the design system its own section ([#2025](https://github.com/AntelopeJS/dms/pull/2025))
- **dms:** Rewrite Components on 22 pages ([#2031](https://github.com/AntelopeJS/dms/pull/2031))
- **dms:** Merge the pages on AI and agents into 18 ([#2032](https://github.com/AntelopeJS/dms/pull/2032))
- **dms:** Rewrite Data and Backend services on 12 pages ([#2035](https://github.com/AntelopeJS/dms/pull/2035))
- **dms:** Rewrite Auth and tenancy on 11 pages ([#2038](https://github.com/AntelopeJS/dms/pull/2038))
- **dms:** Write Configure and ship on 8 pages and remove the Interfaces section ([#2051](https://github.com/AntelopeJS/dms/pull/2051))

### 📦 Build

- **deps:** Require core 1.27 and dms-frontend 0.15 ([#2024](https://github.com/AntelopeJS/dms/pull/2024))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#2044](https://github.com/AntelopeJS/dms/pull/2044))

#### ⚠️ Breaking Changes

- **interface-dms:** Combine and compare in a FieldCondition ([#2021](https://github.com/AntelopeJS/dms/pull/2021))
- **interface-dms:** Remove the chart options width and rawCss, and CreateResourceInput.displayName ([#2043](https://github.com/AntelopeJS/dms/pull/2043))
- **deps:** Require core 1.27 and dms-frontend 0.15 ([#2024](https://github.com/AntelopeJS/dms/pull/2024))

### ❤️ Contributors

- Antony Rizzitelli

## v0.22.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.7...interface-v0.22.0)

### 🚀 Enhancements

- Event store, Studio diagram by domain, and deletions that leave no name ([#1993](https://github.com/AntelopeJS/dms/pull/1993))

### 🔥 Performance

- **dms:** Draw canvases, tables and pages with less work ([#1950](https://github.com/AntelopeJS/dms/pull/1950))

### 🩹 Fixes

- **interface-dms:** Name the order of the invitation and member reads ([#1967](https://github.com/AntelopeJS/dms/pull/1967))

### 🏡 Chore

- **deps:** Make lint and docs pass under tooling-configs 0.12.0 ([#1952](https://github.com/AntelopeJS/dms/pull/1952))
- **deps:** Update dependency @antelopejs/tooling-configs to ~0.12.0 ([#1951](https://github.com/AntelopeJS/dms/pull/1951))

#### ⚠️ Breaking Changes

- Event store, Studio diagram by domain, and deletions that leave no name ([#1993](https://github.com/AntelopeJS/dms/pull/1993))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.7

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.6...interface-v0.21.7)

### 🔥 Performance

- **dms:** Read the caller's member row once per page request ([#1939](https://github.com/AntelopeJS/dms/pull/1939))

### 🩹 Fixes

- **dms:** A held controller table keeps its rows through search and sort ([#1934](https://github.com/AntelopeJS/dms/pull/1934))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.5...interface-v0.21.6)

### 🩹 Fixes

- Get the nightly CI green on Windows (ANT-4348) ([#1927](https://github.com/AntelopeJS/dms/pull/1927))
- **deps:** Declare dms-design as workspace:^ (Wd1076079-20) ([#1928](https://github.com/AntelopeJS/dms/pull/1928))

### 📦 Build

- **deps:** Take tooling-configs 0.11.12 so agent shells use the .nvmrc Node ([#1923](https://github.com/AntelopeJS/dms/pull/1923))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.4...interface-v0.21.5)

### 🚀 Enhancements

- **interface-dms:** Scan for the member's name in assertUserDataContract ([#1913](https://github.com/AntelopeJS/dms/pull/1913))

### 🏡 Chore

- **deps:** Update pnpm to v10.34.10 ([#1914](https://github.com/AntelopeJS/dms/pull/1914))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.3...interface-v0.21.4)

### 🚀 Enhancements

- Add the Calendar block with a grouped public contract ([#1908](https://github.com/AntelopeJS/dms/pull/1908))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.2...interface-v0.21.3)

### 🚀 Enhancements

- Design systems that restyle shape, type, shell and charts, with… ([#1895](https://github.com/AntelopeJS/dms/pull/1895))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#1873](https://github.com/AntelopeJS/dms/pull/1873))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.1...interface-v0.21.2)

### 🚀 Enhancements

- **dms-ui:** Draw every block on the Components canvas on its fullest sample, one tab per mode ([#1855](https://github.com/AntelopeJS/dms/pull/1855))
- **dms:** Draw a module's custom component on its own sample on the Components canvas ([#1858](https://github.com/AntelopeJS/dms/pull/1858))

### 🩹 Fixes

- **mockup:** Draw what a block's options say on a mockup page and the Components canvas ([#1853](https://github.com/AntelopeJS/dms/pull/1853))
- **dms-ui:** Plain text countLabel and no Geist preload on preview frames ([#1865](https://github.com/AntelopeJS/dms/pull/1865))

### 📦 Build

- **deps:** Require @antelopejs/tooling-configs 0.11.9 and run dependency:ranges with --registry ([#1846](https://github.com/AntelopeJS/dms/pull/1846))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.21.0...interface-v0.21.1)

### 🚀 Enhancements

- Matrix block and TableView inline edit on a shared save core ([#1663](https://github.com/AntelopeJS/dms/pull/1663))

### 🩹 Fixes

- **deps:** Update antelopejs packages ([#1839](https://github.com/AntelopeJS/dms/pull/1839))

### ❤️ Contributors

- Antony Rizzitelli

## v0.21.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.20.0...interface-v0.21.0)

### 🚀 Enhancements

- Mockup UX rework in dms: side panels with a rail that stays, no… ([#1823](https://github.com/AntelopeJS/dms/pull/1823))

### 🏡 Chore

- **deps:** Update node.js types ([#1803](https://github.com/AntelopeJS/dms/pull/1803))

#### ⚠️ Breaking Changes

- Mockup UX rework in dms: side panels with a rail that stays, no… ([#1823](https://github.com/AntelopeJS/dms/pull/1823))

### ❤️ Contributors

- Antony Rizzitelli

## v0.20.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.19.1...interface-v0.20.0)

### 🩹 Fixes

- Dms, dms-frontend and api ready to release together on… ([#1790](https://github.com/AntelopeJS/dms/pull/1790))
- **deps:** Dms, dms-frontend and api ready to release together on… ([#1794](https://github.com/AntelopeJS/dms/pull/1794))

### ❤️ Contributors

- Antony Rizzitelli

## v0.19.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.19.0...interface-v0.19.1)

### 🚀 Enhancements

- **interface-dms:** Scan the files a module declares in assertUserDataContract ([#1782](https://github.com/AntelopeJS/dms/pull/1782))

### ❤️ Contributors

- Antony Rizzitelli

## v0.19.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.18.1...interface-v0.19.0)

### 🚀 Enhancements

- **interface-dms:** Add assertUserDataContract, a contract test for USER_DELETED erasure and the tenant export ([#1745](https://github.com/AntelopeJS/dms/pull/1745))
- Promote work/2026-12-11-the-mockup-viewer-answers-the-partner-s-2dd5f0ae to main ([#1771](https://github.com/AntelopeJS/dms/pull/1771))

### 🏡 Chore

- **deps:** Move tooling-configs to stable ~0.11.1 and unblock the bot PRs ([#1718](https://github.com/AntelopeJS/dms/pull/1718))
- **knip:** Check the Vue layer and the playground, and fail on findings ([#1731](https://github.com/AntelopeJS/dms/pull/1731))

### ✅ Tests

- **e2e:** Read the e2e performance limits from guardrails.budgets.json ([#1715](https://github.com/AntelopeJS/dms/pull/1715))

#### ⚠️ Breaking Changes

- Promote work/2026-12-11-the-mockup-viewer-answers-the-partner-s-2dd5f0ae to main ([#1771](https://github.com/AntelopeJS/dms/pull/1771))

### ❤️ Contributors

- Antony Rizzitelli

## v0.18.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.18.0...interface-v0.18.1)

### 🚀 Enhancements

- **dms-ui:** Draw the Composants tab from the block registry and module components ([#1675](https://github.com/AntelopeJS/dms/pull/1675))
- **dms-ui:** Draw each Composants card with its real block on sample data ([#1692](https://github.com/AntelopeJS/dms/pull/1692))

### 📖 Documentation

- Use the dms template in the quickstart ([#1702](https://github.com/AntelopeJS/dms/pull/1702))

### ❤️ Contributors

- Antony Rizzitelli

## v0.18.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.7...interface-v0.18.0)

### 🚀 Enhancements

- **period-selector:** Offer a custom range and compare with the previous period by default ([#1515](https://github.com/AntelopeJS/dms/pull/1515))
- **table-view:** Open phones on the cards display when a table offers it ([#1519](https://github.com/AntelopeJS/dms/pull/1519))
- **dms:** Set the dashboard's default currency in the project config ([#1518](https://github.com/AntelopeJS/dms/pull/1518))
- **dms:** Refuse untoned status badges and warn on undescribed pages ([#1517](https://github.com/AntelopeJS/dms/pull/1517))
- **table-view:** Show the details, edit and download row actions as icons by default ([#1524](https://github.com/AntelopeJS/dms/pull/1524))
- **table-view:** Caption a page's only TableView with the page title and count archived rows after it ([#1523](https://github.com/AntelopeJS/dms/pull/1523))
- **table-view:** Open a TableView's forms in a modal by default ([#1516](https://github.com/AntelopeJS/dms/pull/1516))
- **builder:** Accept grouped.order in the table view tools and list grouped in the TableView catalog ([#1535](https://github.com/AntelopeJS/dms/pull/1535))
- **mcp:** Serve the data tools on /dms/mcp to scoped member tokens ([#1358](https://github.com/AntelopeJS/dms/pull/1358))
- **audit:** Record-level audit trail for table-view writes and agent writes ([#1392](https://github.com/AntelopeJS/dms/pull/1392))
- Promote work/2026-12-04-dms-mockup-ux-problems-in-panel-toggles-caaffeec to main ([#1533](https://github.com/AntelopeJS/dms/pull/1533))
- **mcp:** Dashboard actions for agents through /dms/mcp ([#1441](https://github.com/AntelopeJS/dms/pull/1441))
- **dms:** Hide fields from AI on the MCP data tools, in code and per workspace ([#1553](https://github.com/AntelopeJS/dms/pull/1553))
- **mcp:** Proxy /dms/mcp and the OAuth discovery documents through the dashboard with the agent's bearer ([#1565](https://github.com/AntelopeJS/dms/pull/1565))
- Promote work/2026-12-06-fix-the-bugs-and-gaps-found-in-the-2026-93556d1c to main ([#1612](https://github.com/AntelopeJS/dms/pull/1612))
- Promote work/2026-12-04-design-system-rollout-land-alessaloisio-63196624 to main ([#1531](https://github.com/AntelopeJS/dms/pull/1531))
- Promote work/2026-12-07-ai-agents-and-mockup-entry to main ([#1654](https://github.com/AntelopeJS/dms/pull/1654))

### 🩹 Fixes

- **audit:** Make the audit log readable and its events complete ([#1556](https://github.com/AntelopeJS/dms/pull/1556))
- **mcp:** Read @Localized fields in every language in the data tools ([#1562](https://github.com/AntelopeJS/dms/pull/1562))
- **dms:** Serve a table view's select route to who can reach the table or a picker over it ([#1627](https://github.com/AntelopeJS/dms/pull/1627))
- **dms:** Name the procedure in the audit actor of an automation write ([#1634](https://github.com/AntelopeJS/dms/pull/1634))
- **deps:** Depend on the stable @antelopejs/interface-api, @antelopejs/interface-data-api, @antelopejs/interface-database and @antelopejs/interface-database-decorators

### 📦 Build

- **deps:** Update antelopejs tooling configs to 0.10.20 ([#1485](https://github.com/AntelopeJS/dms/pull/1485))
- **deps:** Update antelopejs tooling configs to 0.10.21 ([#1509](https://github.com/AntelopeJS/dms/pull/1509))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#1521](https://github.com/AntelopeJS/dms/pull/1521))

#### ⚠️ Breaking Changes

- **period-selector:** Offer a custom range and compare with the previous period by default ([#1515](https://github.com/AntelopeJS/dms/pull/1515))
- **table-view:** Open phones on the cards display when a table offers it ([#1519](https://github.com/AntelopeJS/dms/pull/1519))
- **table-view:** Show the details, edit and download row actions as icons by default ([#1524](https://github.com/AntelopeJS/dms/pull/1524))
- **table-view:** Caption a page's only TableView with the page title and count archived rows after it ([#1523](https://github.com/AntelopeJS/dms/pull/1523))
- **table-view:** Open a TableView's forms in a modal by default ([#1516](https://github.com/AntelopeJS/dms/pull/1516))

### ❤️ Contributors

- Antony Rizzitelli
- Thomas

## v0.17.7

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.6...interface-v0.17.7)

### 🩹 Fixes

- **auth:** Accept any non-control character in passwords ([#1455](https://github.com/AntelopeJS/dms/pull/1455))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.5...interface-v0.17.6)

### 🚀 Enhancements

- Promote work/2026-11-29-mockups-register-modules-catalog-custom-3449c325 to main ([#1354](https://github.com/AntelopeJS/dms/pull/1354))

### 🩹 Fixes

- **dms:** Send translation keys from the refusals the lint cannot read ([#1405](https://github.com/AntelopeJS/dms/pull/1405))
- **lint:** Satisfy antelopejs(no-inherited-key-lookup) ([#1430](https://github.com/AntelopeJS/dms/pull/1430))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.4...interface-v0.17.5)

### 🩹 Fixes

- **deps:** Land the non-major dependency updates of #1353 ([#1360](https://github.com/AntelopeJS/dms/pull/1360))

### 🏡 Chore

- **deps:** Update node.js types ([#1352](https://github.com/AntelopeJS/dms/pull/1352))
- **deps:** Update dependency release-it to v21 ([#1381](https://github.com/AntelopeJS/dms/pull/1381))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.3...interface-v0.17.4)

### 🚀 Enhancements

- **interface-dms:** Add a createdAtThenId index to the tenant table ([#1317](https://github.com/AntelopeJS/dms/pull/1317))
- **dms:** Warn of the mockup keys a block does not know, and return every compiler warning ([#1327](https://github.com/AntelopeJS/dms/pull/1327))
- **interface-dms:** Let EmptyLayout hide its logo and footer and fill the window ([#1323](https://github.com/AntelopeJS/dms/pull/1323))
- **dms:** Order the groups of the grouped table display ([#1332](https://github.com/AntelopeJS/dms/pull/1332))
- **interface-dms:** Read a PeriodSelector's period in a route with @Period() ([#1328](https://github.com/AntelopeJS/dms/pull/1328))
- **interface-dms:** Export a public bind for a verified credential without a user ([#1319](https://github.com/AntelopeJS/dms/pull/1319))
- **interface-dms:** Add IBAN, BIC, VAT number and company number data types ([#1324](https://github.com/AntelopeJS/dms/pull/1324))
- **dms:** Show expanded row fields in full and hide the empty ones ([#1256](https://github.com/AntelopeJS/dms/pull/1256))
- **dms:** Pin rows in the grouped table display ([#1335](https://github.com/AntelopeJS/dms/pull/1335))

### 🩹 Fixes

- **dms:** Point mockup issues at the faulty key and list the allowed values ([#1336](https://github.com/AntelopeJS/dms/pull/1336))
- **dms:** Send the built-in emails with a plain-text part beside the HTML ([#1320](https://github.com/AntelopeJS/dms/pull/1320))
- **dms:** Draw the all tab of tabsFrom in the dashboard's locale ([#1337](https://github.com/AntelopeJS/dms/pull/1337))

### 📦 Build

- **deps:** Bump tooling-configs to 0.10.15 and run sync ([#1312](https://github.com/AntelopeJS/dms/pull/1312))
- **deps:** Update the AntelopeJS module locks ([#1297](https://github.com/AntelopeJS/dms/pull/1297))

### 🏡 Chore

- **deps:** Update @antelopejs/tooling-configs to 0.10.14 and sync ([#1305](https://github.com/AntelopeJS/dms/pull/1305))

### ❤️ Contributors

- Antony Rizzitelli
- Maxime Westhoven
- dada-sudo

## v0.17.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.2...interface-v0.17.3)

### 🩹 Fixes

- **ci:** Run every job on Blacksmith, gate the hand-written jobs and sync tooling-configs 0.10.12 ([#1289](https://github.com/AntelopeJS/dms/pull/1289))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.1...interface-v0.17.2)

### 🩹 Fixes

- **interface-dms:** Send locale keys from the table view refusals an aliased assert sends ([#1282](https://github.com/AntelopeJS/dms/pull/1282))

### 📦 Build

- **deps:** Require @antelopejs/tooling-configs 0.10.4 and fix its new lint reports ([#1276](https://github.com/AntelopeJS/dms/pull/1276))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.17.0...interface-v0.17.1)

### 🩹 Fixes

- **interface-dms:** Compare live-hold fixture path separator-safely ([#1267](https://github.com/AntelopeJS/dms/pull/1267))

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.16.0...interface-v0.17.0)

### 🚀 Enhancements

- **table-view:** Require liveHold.whileOnScreen and drop the boolean shorthand ([#1257](https://github.com/AntelopeJS/dms/pull/1257))
- **interface-dms:** Read the * wildcard only through GrantsEveryPermission, and lint every other read ([#1261](https://github.com/AntelopeJS/dms/pull/1261))

### 💅 Refactors

- **dms:** Lint the last pending Vue layer files with the anti-slop preset ([#1242](https://github.com/AntelopeJS/dms/pull/1242))

### 📖 Documentation

- **dms:** Put the backend's and interfaces' TSDoc where tooling-configs 0.10 reads it ([#1246](https://github.com/AntelopeJS/dms/pull/1246))

### 📦 Build

- **dms:** Move to tooling-configs 0.10.1 and lint the Vue layer with antelopeNuxtConfig ([#1250](https://github.com/AntelopeJS/dms/pull/1250))

#### ⚠️ Breaking Changes

- **table-view:** Require liveHold.whileOnScreen and drop the boolean shorthand ([#1257](https://github.com/AntelopeJS/dms/pull/1257))

### ❤️ Contributors

- Antony Rizzitelli

## v0.16.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.15.0...interface-v0.16.0)

### 🚀 Enhancements

- **interface-dms:** Run the DataType contract and dms on zod 4 ([#1236](https://github.com/AntelopeJS/dms/pull/1236))

### 🤖 CI

- Re-sync the AntelopeJS pack for the release app ([#1232](https://github.com/AntelopeJS/dms/pull/1232))
- Adopt the shared module lock refresh and checks ([#1234](https://github.com/AntelopeJS/dms/pull/1234))
- Stop forwarding the retired RELEASE_GITHUB_TOKEN ([#1235](https://github.com/AntelopeJS/dms/pull/1235))

#### ⚠️ Breaking Changes

- **interface-dms:** Run the DataType contract and dms on zod 4 ([#1236](https://github.com/AntelopeJS/dms/pull/1236))

### ❤️ Contributors

- Antony Rizzitelli

## v0.15.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.6...interface-v0.15.0)

### 🚀 Enhancements

- **dms:** Add a ratio query template and compare for scalar queries ([#1201](https://github.com/AntelopeJS/dms/pull/1201))
- **dms:** Tone a status pill by its select item when tones has no entry ([#1222](https://github.com/AntelopeJS/dms/pull/1222))
- **dms:** Open a dashboard page after an api action target succeeds with redirect ([#1210](https://github.com/AntelopeJS/dms/pull/1210))
- **dms:** Draw an identity cell's avatar as a square logo with avatarFrame ([#1209](https://github.com/AntelopeJS/dms/pull/1209))
- **dms:** Pass the written row to a guard's AfterWrite ([#1219](https://github.com/AntelopeJS/dms/pull/1219))
- **interface-dms:** Add a fixed filter to RelationType pickers ([#1223](https://github.com/AntelopeJS/dms/pull/1223))
- **dms:** Pin a first-level menu entry to the sidebar footer ([#1125](https://github.com/AntelopeJS/dms/pull/1125))
- **dms:** Let a subject offer e-mail and a mail module deliver it ([#1126](https://github.com/AntelopeJS/dms/pull/1126))
- **dms:** Give repeater columns a new-row value and fill rows up to min ([#1127](https://github.com/AntelopeJS/dms/pull/1127))
- **dms:** Store phone numbers in E.164 and pick their country in the input ([#1212](https://github.com/AntelopeJS/dms/pull/1212))
- **dms:** Hand a header button's modal, drawer or side panel the page's record and route params ([#1226](https://github.com/AntelopeJS/dms/pull/1226))

### 🩹 Fixes

- Repair the main checks broken by the #1158 dependency bumps ([#1161](https://github.com/AntelopeJS/dms/pull/1161))
- **dms:** Hold a live table and say why while a drawer has its row open ([#1181](https://github.com/AntelopeJS/dms/pull/1181))
- **dms:** Accept xAxis options on a mockup ChartBar ([#1208](https://github.com/AntelopeJS/dms/pull/1208))
- **period-selector:** Keep the other bound while a date is typed ([#1150](https://github.com/AntelopeJS/dms/pull/1150))
- **dms:** Rotate the refresh token on every refresh and revoke a replayed session ([#1215](https://github.com/AntelopeJS/dms/pull/1215))
- **dms:** Fix the Altab QA defects in counts, dates, addresses, KPI titles, row actions and page links ([#1224](https://github.com/AntelopeJS/dms/pull/1224))
- **dms:** Store invitation tokens as digests and mint a new one to copy a link ([#1218](https://github.com/AntelopeJS/dms/pull/1218))
- **interface-dms:** Refuse a table action no table view declares to everyone but a platform owner ([#1220](https://github.com/AntelopeJS/dms/pull/1220))

### 💅 Refactors

- **interface-dms:** Remove TenantMemberModel.listAll() ([#1228](https://github.com/AntelopeJS/dms/pull/1228))

### 📦 Build

- Move pnpm to 10.34.9 ([#1179](https://github.com/AntelopeJS/dms/pull/1179))

#### ⚠️ Breaking Changes

- **dms:** Store invitation tokens as digests and mint a new one to copy a link ([#1218](https://github.com/AntelopeJS/dms/pull/1218))
- **interface-dms:** Refuse a table action no table view declares to everyone but a platform owner ([#1220](https://github.com/AntelopeJS/dms/pull/1220))
- **dms:** Store phone numbers in E.164 and pick their country in the input ([#1212](https://github.com/AntelopeJS/dms/pull/1212))
- **interface-dms:** Remove TenantMemberModel.listAll() ([#1228](https://github.com/AntelopeJS/dms/pull/1228))

### ❤️ Contributors

- Antony Rizzitelli
- Maxime Westhoven

## v0.14.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.5...interface-v0.14.6)

### 🚀 Enhancements

- **dms:** Mockup workbench, builder sections and column presentation, Safe-mode MCP access ([#1156](https://github.com/AntelopeJS/dms/pull/1156))

### 🩹 Fixes

- **deps:** Require the latest @antelopejs dependencies ([#1157](https://github.com/AntelopeJS/dms/pull/1157))

### ❤️ Contributors

- Antony Rizzitelli

## v0.14.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.4...interface-v0.14.5)

### 🩹 Fixes

- **interface-dms:** Load into a dms that does not implement distinctWithSearch ([#1137](https://github.com/AntelopeJS/dms/pull/1137))

### ❤️ Contributors

- Antony Rizzitelli

## v0.14.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.3...interface-v0.14.4)

### 🩹 Fixes

- **dms:** Draw no request-sending input from a fetched confirm dialog ([#1091](https://github.com/AntelopeJS/dms/pull/1091))
- **dms:** Write column references instead of row values in mapped modules ([#1104](https://github.com/AntelopeJS/dms/pull/1104))

### 📦 Build

- Build and typecheck with TypeScript 7 through antelopejs-tsc ([#1132](https://github.com/AntelopeJS/dms/pull/1132))

### ❤️ Contributors

- Antony Rizzitelli

## v0.14.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.2...interface-v0.14.3)

### 🩹 Fixes

- **dms:** Post e-mail renders to the dashboard's own origin ([#1060](https://github.com/AntelopeJS/dms/pull/1060))
- **release:** Leave a workspace specifier alone when the interface version is raised ([#1111](https://github.com/AntelopeJS/dms/pull/1111))

### 💅 Refactors

- **dms:** Check a database connection with the probe its driver exports ([#1055](https://github.com/AntelopeJS/dms/pull/1055))
- **dms:** Remove the checks marked Drop in the tooling review ([#1077](https://github.com/AntelopeJS/dms/pull/1077))

### ❤️ Contributors

- Antony Rizzitelli

## v0.14.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.1...v0.14.2)

### 🚀 Enhancements

- **dms:** Fail a layer's lint on a Dms component nothing installed registers ([#1033](https://github.com/AntelopeJS/dms/pull/1033))

### 🩹 Fixes

- **dms:** Offer the MySQL driver on interface-database 0.4 ([#1029](https://github.com/AntelopeJS/dms/pull/1029))
- **dms:** Capture the auth middleware's toast before its first await ([#1031](https://github.com/AntelopeJS/dms/pull/1031))
- **dms:** Finish a dms-control watch restart of the playground ([#1035](https://github.com/AntelopeJS/dms/pull/1035))
- **dms:** Keep a logo the app config names in a query, a fragment or a literal-only join ([#1036](https://github.com/AntelopeJS/dms/pull/1036))
- **interface-dms:** Let a resend through a withdrawn fresh invite left by a failed delete, and name the invite that blocks it ([#1037](https://github.com/AntelopeJS/dms/pull/1037))
- **deps:** Require zod 3.25 in interface-dms and dms so a reused lock drops zod 3.24 ([#1039](https://github.com/AntelopeJS/dms/pull/1039))
- **interface-dms:** Hand a fresh invite whose rival retires during its withdrawal a pending invitation ([#1038](https://github.com/AntelopeJS/dms/pull/1038))
- **dms:** Refuse access and refresh tokens that carry no session ([#1042](https://github.com/AntelopeJS/dms/pull/1042))
- **dms:** Keep a logo the app config names in a percent-encoded optimizer URL ([#1041](https://github.com/AntelopeJS/dms/pull/1041))
- **interface-dms:** Keep a new invitation's re-read when its stray-removal retry finds the read invite cancelled ([#1045](https://github.com/AntelopeJS/dms/pull/1045))
- **dms:** Run the DMS component check without @antelopejs/dms-frontend, and name what a layer must install ([#1044](https://github.com/AntelopeJS/dms/pull/1044))
- **interface-dms:** Settle a fresh invite once as kept or withdrawn, so no caller yields to one that then withdraws ([#1046](https://github.com/AntelopeJS/dms/pull/1046))
- **dms:** Report a connection variable the starting environment shadows instead of writing it to .env ([#1049](https://github.com/AntelopeJS/dms/pull/1049))
- **dms:** Let a restart load a .env value after a builder call loaded the configuration ([#1050](https://github.com/AntelopeJS/dms/pull/1050))
- **deps:** Cap every @antelopejs range below the next minor ([#1051](https://github.com/AntelopeJS/dms/pull/1051))

### 📖 Documentation

- **dms:** Replace dms-ai and dms-builder with dms-assistant ([#894](https://github.com/AntelopeJS/dms/pull/894))
- Name the assistant dms-assistant where dms-ai was left ([#1048](https://github.com/AntelopeJS/dms/pull/1048))

### ✅ Tests

- **dms:** Restore the mail renderer and sender after each suite that captures emails ([#1030](https://github.com/AntelopeJS/dms/pull/1030))
- **dms:** Give the menu-access-events setup hook a timeout sized to its sign-ups ([#1032](https://github.com/AntelopeJS/dms/pull/1032))
- **dms:** Size the sketch rebuild test's timeout to its seventeen checks ([#1040](https://github.com/AntelopeJS/dms/pull/1040))
- **dms:** Keep the integration file storage off the test mongod's disk ([#1028](https://github.com/AntelopeJS/dms/pull/1028))
- **dms:** Move cold module and Intl setup out of two frontend-vue test bodies ([#1047](https://github.com/AntelopeJS/dms/pull/1047))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.14.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.14.0...v0.14.1)

### 🩹 Fixes

- **dms:** Restrict credential files to their owner on Windows ([#1008](https://github.com/AntelopeJS/dms/pull/1008))
- **dms:** Keep a logo file the app config builds with +, concat or join ([#1024](https://github.com/AntelopeJS/dms/pull/1024))
- **interface-dms:** Keep one pending invite when a cancel, accept or expiry lands during a fresh invite's withdrawal ([#1021](https://github.com/AntelopeJS/dms/pull/1021))
- **dms:** Install a scaffolded module outside the project's pnpm workspace ([#1022](https://github.com/AntelopeJS/dms/pull/1022))
- **dms:** Check preview_blocks sketches with the mockup compiler's sanitizer and publish it as @antelopejs/dms/sketch ([#1009](https://github.com/AntelopeJS/dms/pull/1009))

### 📖 Documentation

- **interface-dms-builder:** Say when a second catalog provider needs exportPriority or a pin ([#1026](https://github.com/AntelopeJS/dms/pull/1026))

### 🏡 Chore

- **release:** @antelopejs/interface-dms-builder v0.5.1 ([77d48d67](https://github.com/AntelopeJS/dms/commit/77d48d67))
- **release:** @antelopejs/dms v0.20.0 ([b540c6be](https://github.com/AntelopeJS/dms/commit/b540c6be))

### ✅ Tests

- **dms:** Let the invite host take any zod 3.x and spawn npm through its Windows shim ([#1023](https://github.com/AntelopeJS/dms/pull/1023))
- **dms:** Load TableView in the table runtime setup, not the first test ([#1025](https://github.com/AntelopeJS/dms/pull/1025))
- **dms:** Acknowledge test MongoDB writes on apply so Windows integration runs stop stalling ([#1027](https://github.com/AntelopeJS/dms/pull/1027))

### 🤖 CI

- Run the CI on Windows in parallel with Linux ([#906](https://github.com/AntelopeJS/dms/pull/906))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.14.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.13.3...v0.14.0)

### 🚀 Enhancements

- **dms:** Serve the builder engine and its MCP tools to coding agents in development ([#857](https://github.com/AntelopeJS/dms/pull/857))
- **mcp:** Mockup tools to write and patch a spec and read and resolve its annotations ([#859](https://github.com/AntelopeJS/dms/pull/859))
- **mcp:** Add page_verify, which tests a real page in a headless browser ([#861](https://github.com/AntelopeJS/dms/pull/861))
- **branding:** Edit the platform theme from a dev-only Branding editor ([#870](https://github.com/AntelopeJS/dms/pull/870))
- **widgets:** Let an app widget take a click action and an attention dot ([#871](https://github.com/AntelopeJS/dms/pull/871))
- **interface:** OwnerOnly page option for platform-owner-only pages ([#880](https://github.com/AntelopeJS/dms/pull/880))
- **verify:** Dms-control can start development backends ([#881](https://github.com/AntelopeJS/dms/pull/881))
- **mockup:** Edit mode in /mockup ([#866](https://github.com/AntelopeJS/dms/pull/866))
- **sidebar:** Let a module lock its sidebar entries with a reason ([#868](https://github.com/AntelopeJS/dms/pull/868))
- **mockup:** Turn a live page into a mockup with Edit as mockup ([#873](https://github.com/AntelopeJS/dms/pull/873))
- **dms:** Read a template literal of constants as the string it builds ([#879](https://github.com/AntelopeJS/dms/pull/879))
- **mockup:** Add a dev-only Mockups page opened from a header icon ([#872](https://github.com/AntelopeJS/dms/pull/872))
- **dms:** Refuse builder write paths on a read-only external connection ([#883](https://github.com/AntelopeJS/dms/pull/883))
- **mcp:** Mark a held tool's failure after confirmation with confirmation_consumed ([#900](https://github.com/AntelopeJS/dms/pull/900))
- **dms:** Let the database MCP tools read every declared catalog connection ([#917](https://github.com/AntelopeJS/dms/pull/917))
- **dms:** Add the dms MCP server to the project's .codex/config.toml in development ([#943](https://github.com/AntelopeJS/dms/pull/943))
- **dms-control:** Let a journey declare standby: false ([#946](https://github.com/AntelopeJS/dms/pull/946))
- **mockup:** Build a converted mockup back into its live page with mockup_apply_to_page ([#916](https://github.com/AntelopeJS/dms/pull/916))
- **dms:** Move the leader dashboard tab on navigate_to_page ([#996](https://github.com/AntelopeJS/dms/pull/996))
- **dms:** Serve the external-database connect flow through interface-dms-builder ([#891](https://github.com/AntelopeJS/dms/pull/891))
- **mockup:** Mark a built mockup out of sync when its pages change after the build ([#995](https://github.com/AntelopeJS/dms/pull/995))
- **interface-dms-builder:** List the database connections a module entry declares ([#905](https://github.com/AntelopeJS/dms/pull/905))
- **interface-dms-builder:** Accept mongodb+srv URLs in the database connect flow ([#1006](https://github.com/AntelopeJS/dms/pull/1006))
- **dms:** ⚠️  Move to interface-database 0.4.0 ([#907](https://github.com/AntelopeJS/dms/pull/907))
- **dms:** Record source chat for a mockup spec the chat's MCP session writes ([#1011](https://github.com/AntelopeJS/dms/pull/1011))

### 🩹 Fixes

- **auth:** Answer one 401 for every token refused before its signature checks out ([#882](https://github.com/AntelopeJS/dms/pull/882))
- **test:** Split long unit test callbacks and resync the dms README ([#889](https://github.com/AntelopeJS/dms/pull/889))
- **mockup:** Make the mockup API and the Branding and mockup pages owner-only ([#887](https://github.com/AntelopeJS/dms/pull/887))
- **auth:** Verify a token naming no user against a dummy key and read its session after ([#885](https://github.com/AntelopeJS/dms/pull/885))
- **mockup:** Keep a note on its block after any insert, move, remove or page rename ([#886](https://github.com/AntelopeJS/dms/pull/886))
- **test:** Reconcile the mockup routes tests with the owner-only route setup ([#893](https://github.com/AntelopeJS/dms/pull/893))
- **mcp:** Hold a refused builder call for the MCP session that made it ([#895](https://github.com/AntelopeJS/dms/pull/895))
- **dms:** Run the queries interface-database 0.4.0 no longer runs when awaited ([#903](https://github.com/AntelopeJS/dms/pull/903))
- **interface-dms:** ⚠️  Type the published contracts as the runtime implements them and break the table-view/data-types cycle ([#904](https://github.com/AntelopeJS/dms/pull/904))
- **frontend-vue:** Narrow the backend answers and request bodies the auth routes read ([#909](https://github.com/AntelopeJS/dms/pull/909))
- **dms:** ⚠️  Grant only held permissions in the roles API and read platform ownership from user.owner ([#913](https://github.com/AntelopeJS/dms/pull/913))
- ⚠️  Grant * only to the platform owner, never through a stored role ([#949](https://github.com/AntelopeJS/dms/pull/949))
- **builder:** List a stored * role as reaching no page in the page access panel ([#970](https://github.com/AntelopeJS/dms/pull/970))
- **dms:** Refuse agent config writes a template reads, and keys written twice or computed along a path ([#914](https://github.com/AntelopeJS/dms/pull/914))
- **dms:** Keep a partial export summary with incomplete failures and a failed SSR permission load off the error page ([#918](https://github.com/AntelopeJS/dms/pull/918))
- **dms:** Move the shortcuts-aggregated declaration out of the auto-imported types folder ([#919](https://github.com/AntelopeJS/dms/pull/919))
- **dms:** Derive the status tints and lines from the theme's status palettes ([#920](https://github.com/AntelopeJS/dms/pull/920))
- **interface-dms:** ⚠️  Close the dms#904 contract leftovers (RelationType fallback, field props, export SAFETY) ([#921](https://github.com/AntelopeJS/dms/pull/921), [#904](https://github.com/AntelopeJS/dms/issues/904))
- **dms:** Indent a block ConfigureModule adds as the configuration's own literals ([#922](https://github.com/AntelopeJS/dms/pull/922))
- **dms:** Build a scaffolded module to CommonJS in dist whatever the project's tsconfig emits ([#923](https://github.com/AntelopeJS/dms/pull/923))
- **dms:** Name a block by its type in the mockup breadcrumb when its only id is stamped ([#925](https://github.com/AntelopeJS/dms/pull/925))
- **dms:** Keep the constants a page option was written with through a page draft save ([#927](https://github.com/AntelopeJS/dms/pull/927))
- **dms:** Replace a shorthand page option on patch instead of adding a second one ([#964](https://github.com/AntelopeJS/dms/pull/964))
- **dms:** Read an enum member in a block option as its value ([#928](https://github.com/AntelopeJS/dms/pull/928))
- **dms:** Stop reporting an unreadable mockup spec as a failed save ([#930](https://github.com/AntelopeJS/dms/pull/930))
- **dms:** Delete the email logo file SetTheme no longer references ([#931](https://github.com/AntelopeJS/dms/pull/931))
- **dms:** Indent builder edits like the project's sources when no config sets it ([#932](https://github.com/AntelopeJS/dms/pull/932))
- **mockup:** Draw a Form whose sections hold their own fields ([#933](https://github.com/AntelopeJS/dms/pull/933))
- **dms:** Carry the dms-builder QueryValue route and TypeScript 6 checker fixes into the engine ([#934](https://github.com/AntelopeJS/dms/pull/934))
- **dms:** Typecheck builder saves with TypeScript 6 so a writable mapping passes the lib check ([#935](https://github.com/AntelopeJS/dms/pull/935))
- **dms:** Name a table view's list URL and read dropdown openers in page_verify ([#936](https://github.com/AntelopeJS/dms/pull/936))
- **dms-control:** Give the run's API forwarder a port outside the ephemeral range ([#961](https://github.com/AntelopeJS/dms/pull/961))
- **mcp:** Find page blocks on a production dashboard in page_verify ([#944](https://github.com/AntelopeJS/dms/pull/944))
- **dms:** ⚠️  Hold built page paths and live routes to one route pattern ([#950](https://github.com/AntelopeJS/dms/pull/950))
- **dms:** Stop the module-root search at the playground's checkout ([#952](https://github.com/AntelopeJS/dms/pull/952))
- **dms:** Derive the assistant tint, line and halo from the theme's secondary palette ([#953](https://github.com/AntelopeJS/dms/pull/953))
- **frontend:** Build the theming fixture again ([#955](https://github.com/AntelopeJS/dms/pull/955))
- **frontend:** Generate the layout theme's utility classes from its own stylesheet ([#968](https://github.com/AntelopeJS/dms/pull/968))
- **dms:** Keep the build-key tests independent of installs above TMPDIR ([#956](https://github.com/AntelopeJS/dms/pull/956))
- **dms:** Ship @types/jsonwebtoken for the published declarations ([#958](https://github.com/AntelopeJS/dms/pull/958))
- **dms:** Open no file watcher in the notification tone lint check ([#960](https://github.com/AntelopeJS/dms/pull/960))
- **interface-dms:** Keep one pending invite when two invites of one email race ([#974](https://github.com/AntelopeJS/dms/pull/974))
- **dms:** Give a mockup form field written with only a type its data type's input ([#959](https://github.com/AntelopeJS/dms/pull/959))
- **interface-dms:** ⚠️  Send the archive filter as text and type an empty select's validation honestly ([#947](https://github.com/AntelopeJS/dms/pull/947))
- **interface-dms:** ⚠️  Move to interface-data-api 0.7's StoredRow ([#888](https://github.com/AntelopeJS/dms/pull/888))
- **dms:** Make main green after the merge wave ([#978](https://github.com/AntelopeJS/dms/pull/978))
- **checks:** Run the backend invariant checks in pnpm run checks ([#941](https://github.com/AntelopeJS/dms/pull/941))
- **dms:** Refuse writes on a read external connection outside the builder tools ([#929](https://github.com/AntelopeJS/dms/pull/929))
- **dms:** Stop naming a table view once the user's changes leave it ([#924](https://github.com/AntelopeJS/dms/pull/924))
- **dms:** Drop the constant chain and default import a patched option value read ([#977](https://github.com/AntelopeJS/dms/pull/977))
- **dms:** Forget the stored account when the backend refuses its renewal ([#911](https://github.com/AntelopeJS/dms/pull/911))
- **dms:** Rebase a project's relative path specs onto the module the builder scaffolds ([#938](https://github.com/AntelopeJS/dms/pull/938))
- **dms:** Hold the Vue built-page path check to the backend's route pattern ([#975](https://github.com/AntelopeJS/dms/pull/975))
- **dms:** Keep a logo file the app config still names through a constant ([#985](https://github.com/AntelopeJS/dms/pull/985))
- **dms:** Emit a declaration for every frontend-vue component ([#973](https://github.com/AntelopeJS/dms/pull/973))
- **dms:** Revoke the session on sign-out under dms-frontend 0.11 ([#979](https://github.com/AntelopeJS/dms/pull/979))
- **dms:** Fill the roles overview's grantable with the editor's held permissions ([#980](https://github.com/AntelopeJS/dms/pull/980))
- **dms:** Read page options written as constants and leave an unchanged echo as written ([#962](https://github.com/AntelopeJS/dms/pull/962))
- **dms:** Keep a live route whose {{ }} token pads its key with spaces ([#976](https://github.com/AntelopeJS/dms/pull/976))
- **interface-dms:** Keep one pending invite when a fresh invite lands after a replacement ([#986](https://github.com/AntelopeJS/dms/pull/986))
- **dms:** Extend the project tsconfig from a scaffolded module and leave out what only the project installs ([#963](https://github.com/AntelopeJS/dms/pull/963))
- **mockup:** Write a title the mockup changed as the live page's display name ([#972](https://github.com/AntelopeJS/dms/pull/972))
- **dms:** Mint the unknown-user dummy key per process and refuse unknown users in validateRefreshToken ([#987](https://github.com/AntelopeJS/dms/pull/987))
- **dms:** Prune the bindings a patched value read by symbol, not by spelling ([#990](https://github.com/AntelopeJS/dms/pull/990))
- **dms:** Stop warning that a roles editor can become owner or grant any permission ([#991](https://github.com/AntelopeJS/dms/pull/991))
- **dms-control:** Give the run's mail sink and dashboard ports outside the ephemeral range ([#966](https://github.com/AntelopeJS/dms/pull/966))
- **dms:** Read category options written as constants and leave an unchanged echo as written ([#969](https://github.com/AntelopeJS/dms/pull/969))
- **mockup:** Say in the apply answer when the page's display name was written ([#984](https://github.com/AntelopeJS/dms/pull/984))
- **dms:** Leave a page displayName written as code when ConfigurePage echoes the id it reads as ([#981](https://github.com/AntelopeJS/dms/pull/981))
- **mockup:** Title a single-page mockup with its page's new name on apply and replace ([#982](https://github.com/AntelopeJS/dms/pull/982))
- **dms:** Read a page's or category's urlSlug written as a constant ([#993](https://github.com/AntelopeJS/dms/pull/993))
- **dms:** Read a module's title and default category name written as constants ([#994](https://github.com/AntelopeJS/dms/pull/994))
- **dms:** Reject every builder operation at once when the builder is off ([#896](https://github.com/AntelopeJS/dms/pull/896))
- **dms:** Read MySQL privileges the way the session holds them in the database probe ([#1005](https://github.com/AntelopeJS/dms/pull/1005))
- **dms:** Declare typescript as an optional peer for the api-error-presentation check ([#997](https://github.com/AntelopeJS/dms/pull/997))
- **dms:** Leave an icon written as code when an echo sends it as null ([#1003](https://github.com/AntelopeJS/dms/pull/1003))
- **dms:** Keep a logo file the app config reaches through an imported constant ([#999](https://github.com/AntelopeJS/dms/pull/999))
- **dms:** Prune every declaration of a merged interface, enum or overloaded function ([#1001](https://github.com/AntelopeJS/dms/pull/1001))
- **dms:** Prune one name of a destructured literal with its member ([#1004](https://github.com/AntelopeJS/dms/pull/1004))
- **dms:** Resolve the root category declared in a linked interface so a remap reuses its category ([#1007](https://github.com/AntelopeJS/dms/pull/1007))
- **dms:** Refuse a MySQL socket host in the connect check ([#1002](https://github.com/AntelopeJS/dms/pull/1002))
- **verify-dms:** Wait 180 s for an MCP bridge answer ([#1012](https://github.com/AntelopeJS/dms/pull/1012))
- **dms:** Keep a logo file the app config names through a template literal ([#1010](https://github.com/AntelopeJS/dms/pull/1010))
- **dms:** Serve the project's database wiring to MCP clients so a connect batch writes a startable driver range ([#1016](https://github.com/AntelopeJS/dms/pull/1016))
- **interface-dms:** Keep one pending invite when a fourth caller replaces a fresh invite ([#1013](https://github.com/AntelopeJS/dms/pull/1013))
- **interface-dms:** Accept any zod 3.x from 3.24.2 so a module's newer zod is shared ([#1015](https://github.com/AntelopeJS/dms/pull/1015))
- **dms:** Accept any zod 3.x from 3.24.2 so the workspace shares one zod copy ([#1018](https://github.com/AntelopeJS/dms/pull/1018))
- **dms:** Keep a logo file the app config builds from substitutions alone ([#1019](https://github.com/AntelopeJS/dms/pull/1019))
- **dms:** ⚠️  Verify a token's signature before looking up its user ([#1014](https://github.com/AntelopeJS/dms/pull/1014))
- **release:** Build interface-dms-builder before the release lint ([#1020](https://github.com/AntelopeJS/dms/pull/1020))

### 💅 Refactors

- Fix the code behind the small-rule lint directives ([#897](https://github.com/AntelopeJS/dms/pull/897))
- **interface-dms:** Break the page-categories import cycle ([#898](https://github.com/AntelopeJS/dms/pull/898))
- **frontend-vue:** ⚠️  Give every Vue component a multi-word name ([#910](https://github.com/AntelopeJS/dms/pull/910))
- ⚠️  Call keyed notification sends and store declarations without capability guards ([#937](https://github.com/AntelopeJS/dms/pull/937))
- ⚠️  Remove the migration guides and the compatibility code before 0.20.0 ([#915](https://github.com/AntelopeJS/dms/pull/915))
- **dms:** Drop the skills moved to the antelopejs plugin ([#890](https://github.com/AntelopeJS/dms/pull/890))

### 📖 Documentation

- Name MySQL and MariaDB in the Connect lists ([#884](https://github.com/AntelopeJS/dms/pull/884))
- Describe current file-key and ownership behaviour without legacy or shim wording ([#957](https://github.com/AntelopeJS/dms/pull/957))
- **verify-dms:** Point the Branding and mockups gotchas at dms-control up --dev-backend ([#942](https://github.com/AntelopeJS/dms/pull/942))
- Delete the remaining migration guides and UPGRADING.md ([#926](https://github.com/AntelopeJS/dms/pull/926))
- **dms:** Name AdonisJS and MySQL without versions in prose ([#1017](https://github.com/AntelopeJS/dms/pull/1017))

### 📦 Build

- **frontend-vue:** Turn no-undef back on with the dms and renderer globals ([#899](https://github.com/AntelopeJS/dms/pull/899))
- **dms:** Type-check the frontend-vue tests in pnpm run checks ([#992](https://github.com/AntelopeJS/dms/pull/992))

### 🏡 Chore

- **release:** @antelopejs/dms v0.19.5 ([577cec13](https://github.com/AntelopeJS/dms/commit/577cec13))
- **release:** @antelopejs/dms v0.19.6 ([2817ff47](https://github.com/AntelopeJS/dms/commit/2817ff47))
- **release:** @antelopejs/interface-dms-builder v0.5.0 ([0993d22a](https://github.com/AntelopeJS/dms/commit/0993d22a))

### ✅ Tests

- Move tests that pass a forbidden value into untyped specs ([#901](https://github.com/AntelopeJS/dms/pull/901))
- **dms:** Give the fake run's API port a port outside the ephemeral range ([#939](https://github.com/AntelopeJS/dms/pull/939))
- **dms:** Assert the concurrent annotation creates as a set, not in call order ([#940](https://github.com/AntelopeJS/dms/pull/940))
- **verify-dms:** Run page_verify as a member role against a mockup ([#945](https://github.com/AntelopeJS/dms/pull/945))
- **interface-dms:** Bound the decoder load tests by CPU time, not wall time ([#951](https://github.com/AntelopeJS/dms/pull/951))
- **dms:** Stop the build-layout fixture's install walk at its own folder ([#965](https://github.com/AntelopeJS/dms/pull/965))
- **dms-control:** Fail when prepare drops a journey's backend or standby pin ([#971](https://github.com/AntelopeJS/dms/pull/971))
- **dms:** Bind the dms-dev test servers to kernel-chosen ports ([#988](https://github.com/AntelopeJS/dms/pull/988))
- **dms:** Stop the mockup store save test flaking on its debounce lower bound ([#983](https://github.com/AntelopeJS/dms/pull/983))
- **dms:** Validate mockup specs through the generated JSON Schema route patterns ([#989](https://github.com/AntelopeJS/dms/pull/989))
- **dms:** Bundle the Phosphor icons the Vue tests render instead of fetching them ([#998](https://github.com/AntelopeJS/dms/pull/998))
- **dms:** Check that recent modules list the most recent visit first ([#1000](https://github.com/AntelopeJS/dms/pull/1000))
- **verify-dms:** Fail a journey when the builder loses its provider on a dev reload ([#948](https://github.com/AntelopeJS/dms/pull/948))

### 🤖 CI

- **release:** Raise the dms interface-dms range when the interface release leaves it ([#908](https://github.com/AntelopeJS/dms/pull/908))
- **release:** Refuse a dms release while an interface it depends on has unreleased source ([#912](https://github.com/AntelopeJS/dms/pull/912))
- **release:** Refuse a dms release while the in-tree interface-dms-builder version is unpublished ([#954](https://github.com/AntelopeJS/dms/pull/954))
- **release:** Refuse a dms release when the in-tree interface-dms-builder version leaves its declared range ([#967](https://github.com/AntelopeJS/dms/pull/967))

#### ⚠️ Breaking Changes

- **dms:** ⚠️  Move to interface-database 0.4.0 ([#907](https://github.com/AntelopeJS/dms/pull/907))
- **interface-dms:** ⚠️  Type the published contracts as the runtime implements them and break the table-view/data-types cycle ([#904](https://github.com/AntelopeJS/dms/pull/904))
- **dms:** ⚠️  Grant only held permissions in the roles API and read platform ownership from user.owner ([#913](https://github.com/AntelopeJS/dms/pull/913))
- ⚠️  Grant * only to the platform owner, never through a stored role ([#949](https://github.com/AntelopeJS/dms/pull/949))
- **interface-dms:** ⚠️  Close the dms#904 contract leftovers (RelationType fallback, field props, export SAFETY) ([#921](https://github.com/AntelopeJS/dms/pull/921), [#904](https://github.com/AntelopeJS/dms/issues/904))
- **dms:** ⚠️  Hold built page paths and live routes to one route pattern ([#950](https://github.com/AntelopeJS/dms/pull/950))
- **interface-dms:** ⚠️  Send the archive filter as text and type an empty select's validation honestly ([#947](https://github.com/AntelopeJS/dms/pull/947))
- **interface-dms:** ⚠️  Move to interface-data-api 0.7's StoredRow ([#888](https://github.com/AntelopeJS/dms/pull/888))
- **dms:** ⚠️  Verify a token's signature before looking up its user ([#1014](https://github.com/AntelopeJS/dms/pull/1014))
- **frontend-vue:** ⚠️  Give every Vue component a multi-word name ([#910](https://github.com/AntelopeJS/dms/pull/910))
- ⚠️  Call keyed notification sends and store declarations without capability guards ([#937](https://github.com/AntelopeJS/dms/pull/937))
- ⚠️  Remove the migration guides and the compatibility code before 0.20.0 ([#915](https://github.com/AntelopeJS/dms/pull/915))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))
- Dada-sudo <damir@altab.be>

## v0.13.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.13.2...v0.13.3)

### 🚀 Enhancements

- **frontend:** Publish @antelopejs/dms/eslint-globals for the layer's auto-imports ([#869](https://github.com/AntelopeJS/dms/pull/869))

### 🔥 Performance

- **layout:** Split the Geist fonts so the first paint loads only Latin ([#854](https://github.com/AntelopeJS/dms/pull/854))
- **table:** Stop re-rendering every row after the table mounts ([#860](https://github.com/AntelopeJS/dms/pull/860))

### 🩹 Fixes

- **release:** Regenerate the dms README table when interface-dms bumps ([#855](https://github.com/AntelopeJS/dms/pull/855))

### 💅 Refactors

- **frontend:** Drop oxlint directives no linter reads ([#862](https://github.com/AntelopeJS/dms/pull/862))
- Type unpublished dictionaries from their owners ([#863](https://github.com/AntelopeJS/dms/pull/863))
- Narrow with type guards instead of runtime typeof ([#864](https://github.com/AntelopeJS/dms/pull/864))
- Type unknown parameters and returns from their owners ([#865](https://github.com/AntelopeJS/dms/pull/865))
- Remove type assertions or give each a SAFETY reason ([#867](https://github.com/AntelopeJS/dms/pull/867))
- Remove the type assertions behind existing SAFETY comments ([#874](https://github.com/AntelopeJS/dms/pull/874))
- Keep lookup tables' known types instead of widening them ([#875](https://github.com/AntelopeJS/dms/pull/875))
- Replace ts-expect-error with type-level assertions where a type can carry the check ([#876](https://github.com/AntelopeJS/dms/pull/876))

### 📖 Documentation

- Name MySQL and MariaDB as database modules the DMS runs on ([#878](https://github.com/AntelopeJS/dms/pull/878))

### 📦 Build

- **deps:** Take tooling-configs 0.5.3 so checks orders typecheck before lint ([#856](https://github.com/AntelopeJS/dms/pull/856))
- **lint:** Remove the config rule offs whose findings are fixed ([#877](https://github.com/AntelopeJS/dms/pull/877))

### 🏡 Chore

- **release:** @antelopejs/dms v0.19.2 ([9e222d8b](https://github.com/AntelopeJS/dms/commit/9e222d8b))
- **release:** @antelopejs/dms v0.19.3 ([830ed1e5](https://github.com/AntelopeJS/dms/commit/830ed1e5))
- **release:** @antelopejs/dms v0.19.4 ([55422453](https://github.com/AntelopeJS/dms/commit/55422453))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.13.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.13.1...v0.13.2)

### 🔥 Performance

- **interface-dms:** Skip the watch-action walk when options hold none ([#846](https://github.com/AntelopeJS/dms/pull/846))
- **dms-auth:** Sign and verify tokens with a secret KeyObject ([#847](https://github.com/AntelopeJS/dms/pull/847))
- **auth:** Hash passwords off the event loop with setHashAsync ([#852](https://github.com/AntelopeJS/dms/pull/852))

### 🩹 Fixes

- **dms-ui:** Show the dragged row or card under the pointer in the table view ([#845](https://github.com/AntelopeJS/dms/pull/845))
- **dms:** Retry default-tenant provisioning when a failed run lost its lease ([#849](https://github.com/AntelopeJS/dms/pull/849))

### 📖 Documentation

- **ai:** List the sync search order the code uses ([#850](https://github.com/AntelopeJS/dms/pull/850))
- **readme:** Remove the links that 404 for signed-out visitors ([#853](https://github.com/AntelopeJS/dms/pull/853))

### 📦 Build

- Adopt @antelopejs/tooling-configs 0.5.1 ([#851](https://github.com/AntelopeJS/dms/pull/851))

### ✅ Tests

- **formal:** Model the default tenant's provisioning lease with TLA+ ([#848](https://github.com/AntelopeJS/dms/pull/848))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.13.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.13.0...v0.13.1)

### 🚀 Enhancements

- **dms-ui:** Show a KPI payload's caption as the card's footnote ([#844](https://github.com/AntelopeJS/dms/pull/844))

### 🩹 Fixes

- **docs:** Open the sign-in capture signed out so later scenes keep the session ([#836](https://github.com/AntelopeJS/dms/pull/836))
- **dms-control:** Let read-only commands read a run from another PID namespace ([#843](https://github.com/AntelopeJS/dms/pull/843))
- **agents:** Type-check the probes' JSDoc with checkJs ([#842](https://github.com/AntelopeJS/dms/pull/842))

### 📖 Documentation

- **readme:** Tell the one-run story from the X article ([#841](https://github.com/AntelopeJS/dms/pull/841))

### 📦 Build

- **deps:** Take tooling-configs 0.5.0 ([#840](https://github.com/AntelopeJS/dms/pull/840))

### 🏡 Chore

- **dms:** Depend on @antelopejs/interface-dms 0.13 ([#839](https://github.com/AntelopeJS/dms/pull/839))
- **release:** @antelopejs/dms v0.19.0 ([f1b73262](https://github.com/AntelopeJS/dms/commit/f1b73262))
- **release:** @antelopejs/dms v0.19.1 ([1fb6093f](https://github.com/AntelopeJS/dms/commit/1fb6093f))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.13.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.12.0...v0.13.0)

### 🚀 Enhancements

- **header:** Let a header action draw a module component as its icon ([#772](https://github.com/AntelopeJS/dms/pull/772))
- **dms:** Read the sign-in country without a bundled database ([#776](https://github.com/AntelopeJS/dms/pull/776))
- **verify-dms:** Run every feature when a shared file changes ([#783](https://github.com/AntelopeJS/dms/pull/783))
- **dms-control:** Record per-phase timings of a verify run ([#784](https://github.com/AntelopeJS/dms/pull/784))
- **dms-control:** Serve the dashboard with ajs dms dev under up --dev-frontend ([#829](https://github.com/AntelopeJS/dms/pull/829))
- **table-view:** Add liveHold.whileOnScreen to let a live table follow its feed on screen ([#808](https://github.com/AntelopeJS/dms/pull/808))

### 🔥 Performance

- **store:** Let the modules listing read stale registry answers ([#768](https://github.com/AntelopeJS/dms/pull/768))
- **dms-control:** Stop the previous journey's backend at once ([#785](https://github.com/AntelopeJS/dms/pull/785))
- **ci:** Scan the playground import fixtures together ([#791](https://github.com/AntelopeJS/dms/pull/791))
- **dms-control:** Start the next journey's backend while the current one runs ([#788](https://github.com/AntelopeJS/dms/pull/788))
- **docs:** Capture the documentation screenshots in parallel ([#792](https://github.com/AntelopeJS/dms/pull/792))
- **dms-control:** Reuse the frontend build of unchanged sources ([#787](https://github.com/AntelopeJS/dms/pull/787))
- **dms-control:** Take screenshots on checks and failures only ([#786](https://github.com/AntelopeJS/dms/pull/786))

### 🩹 Fixes

- **layout:** Keep the platform title in the document title after sign-in ([#767](https://github.com/AntelopeJS/dms/pull/767))
- **layout:** Keep a closing toast inside the collapsed stack ([#771](https://github.com/AntelopeJS/dms/pull/771))
- **auth:** List each person once in the account switcher ([#770](https://github.com/AntelopeJS/dms/pull/770))
- **dms-dev:** Run dev servers side by side across worktrees ([#769](https://github.com/AntelopeJS/dms/pull/769))
- **dms-layout:** Re-export usePageHeaderActions by relative path so unimport scans it ([#777](https://github.com/AntelopeJS/dms/pull/777))
- **dms-control:** Refuse to signal a pid that is not a whole number above 1 ([#789](https://github.com/AntelopeJS/dms/pull/789))
- **ci:** Check the scanner exit status per diagnostic kind in the import test ([#793](https://github.com/AntelopeJS/dms/pull/793))
- **verify-dms:** Expect the assistant ask item in the palette no-match journey ([#799](https://github.com/AntelopeJS/dms/pull/799))
- **notifications:** Undo mark-all-read in one bulk update ([#826](https://github.com/AntelopeJS/dms/pull/826))
- **dms:** Auto-import isReducedMotionActive for frontend modules ([#823](https://github.com/AntelopeJS/dms/pull/823))
- **dms-control:** Resolve moduleRoot to the module above a skill playground ([#827](https://github.com/AntelopeJS/dms/pull/827))
- **preview:** Draw a serialized resource form that reads any path of the site ([#820](https://github.com/AntelopeJS/dms/pull/820))
- **dms-control:** Key a non-literal module specifier by its structure in the emit fingerprint ([#816](https://github.com/AntelopeJS/dms/pull/816))
- **dms:** Keep the newest row read when two table row updates answer out of order ([#812](https://github.com/AntelopeJS/dms/pull/812))
- **dms-ui:** Keep query-only block action links in the browser ([#832](https://github.com/AntelopeJS/dms/pull/832))
- **chart:** Stop a donut redrawing itself through its parent resize observer ([#835](https://github.com/AntelopeJS/dms/pull/835))
- **release:** Decide the interface range check as semver does ([#813](https://github.com/AntelopeJS/dms/pull/813))
- **dms-control:** Let journeys stop and restart the run's mongod ([#831](https://github.com/AntelopeJS/dms/pull/831))
- **dms-control:** Start the base backend when the base ref has no playground ([#818](https://github.com/AntelopeJS/dms/pull/818))
- **dms-control:** Start the run's mongod as a single-node replica set ([#830](https://github.com/AntelopeJS/dms/pull/830))
- **realtime:** Read a page's data again once its subscription is in place ([#810](https://github.com/AntelopeJS/dms/pull/810))
- **dms-control:** Ship playwright-core as an optional dependency of @antelopejs/dms ([#817](https://github.com/AntelopeJS/dms/pull/817))
- **auth:** Show a no-workspace screen when no module serves /auth/no-workspace ([#800](https://github.com/AntelopeJS/dms/pull/800))
- **dms-control:** Fail a formal finding dropped by a check edit instead of counting it fixed ([#821](https://github.com/AntelopeJS/dms/pull/821))
- **playground:** Load an api that reads RouteHandler.controller ([#819](https://github.com/AntelopeJS/dms/pull/819))
- **dms-ui:** Build a module drawer's provides from the raw caller provides ([#809](https://github.com/AntelopeJS/dms/pull/809))
- **dms-control:** Identify each process from the read that finds it, and check it again before each signal ([#801](https://github.com/AntelopeJS/dms/pull/801))
- **interface-dms:** Answer 400 to a guarded confirmation body that is not a JSON object ([#828](https://github.com/AntelopeJS/dms/pull/828))
- **interface-dms:** Accept a model row or a PromiseLike from PageRecordLoader ([#815](https://github.com/AntelopeJS/dms/pull/815))
- **interface-dms:** Refuse upload field options that are not an object ([#825](https://github.com/AntelopeJS/dms/pull/825))
- **oauth:** Create no account before the platform has its owner ([#807](https://github.com/AntelopeJS/dms/pull/807))
- **dms:** Stop without waiting for a default tenant provisioning run in progress ([#804](https://github.com/AntelopeJS/dms/pull/804))
- **tenant-lifecycle:** Name a blocked release and give operators a way to retire it ([#822](https://github.com/AntelopeJS/dms/pull/822))
- **onboarding:** Keep the register as the one writer of has_onboarded ([#806](https://github.com/AntelopeJS/dms/pull/806))

### 💅 Refactors

- **dms-control:** Remove publish, its evidence branch, comment and status ([#838](https://github.com/AntelopeJS/dms/pull/838))
- **iface:** Drop the shape-name suppressions in block-registry describe ([#803](https://github.com/AntelopeJS/dms/pull/803))

### 📖 Documentation

- **dms:** Explain what the AntelopeJS agent plugin unlocks, External database included ([#773](https://github.com/AntelopeJS/dms/pull/773))
- **dms:** Mark the ResourceForm mode and the source tables in the docs examples ([#780](https://github.com/AntelopeJS/dms/pull/780))
- **dms:** Start the quickstart with the dms template ([#782](https://github.com/AntelopeJS/dms/pull/782))
- **readme:** Lead with the problem and add animated section banners ([#833](https://github.com/AntelopeJS/dms/pull/833))
- **readme:** Open on the Helio tour and explain the Connect flow ([#834](https://github.com/AntelopeJS/dms/pull/834))
- **getting-started:** Title the starter guide "Quickstart" ([#837](https://github.com/AntelopeJS/dms/pull/837))
- Refresh the stale block screenshots ([#802](https://github.com/AntelopeJS/dms/pull/802))

### 📦 Build

- **deps:** Move to @antelopejs/core 1.20 and drop the interface-core override ([#765](https://github.com/AntelopeJS/dms/pull/765))
- **deps:** Bump @antelopejs packages to the 2026-11-06 releases ([#781](https://github.com/AntelopeJS/dms/pull/781))

### 🏡 Chore

- **release:** @antelopejs/dms v0.16.0 ([f438f68f](https://github.com/AntelopeJS/dms/commit/f438f68f))
- Land the cleanup campaign on main ([#764](https://github.com/AntelopeJS/dms/pull/764))
- **release:** @antelopejs/dms v0.16.1 ([15b8db45](https://github.com/AntelopeJS/dms/commit/15b8db45))
- Remove the .amp directory ([#766](https://github.com/AntelopeJS/dms/pull/766))
- **release:** @antelopejs/dms v0.16.2 ([a623158c](https://github.com/AntelopeJS/dms/commit/a623158c))
- **dms-control:** Remove seeded runs and containment journeys from verification ([#774](https://github.com/AntelopeJS/dms/pull/774))
- **release:** @antelopejs/dms v0.17.0 ([b6f3224e](https://github.com/AntelopeJS/dms/commit/b6f3224e))
- **dms:** Commit the module locks the test runs record ([#775](https://github.com/AntelopeJS/dms/pull/775))
- **ci:** Remove the weekly mutation caller ([#778](https://github.com/AntelopeJS/dms/pull/778))
- **release:** @antelopejs/dms v0.18.0 ([95115920](https://github.com/AntelopeJS/dms/commit/95115920))
- **release:** @antelopejs/dms v0.18.1 ([07d0e757](https://github.com/AntelopeJS/dms/commit/07d0e757))
- **release:** @antelopejs/dms v0.18.2 ([1834895e](https://github.com/AntelopeJS/dms/commit/1834895e))

### ✅ Tests

- **frontend:** Import the table row actions subject at file load ([#805](https://github.com/AntelopeJS/dms/pull/805))

### 🤖 CI

- Call ci-node.yml@v1 ([#779](https://github.com/AntelopeJS/dms/pull/779))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.12.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.10.4...v0.12.0)

### 📖 Documentation

- **readme:** Start the demos with npx @antelopejs/core ([#753](https://github.com/AntelopeJS/dms/pull/753))
- **readme:** Show the Meet and DMS films, with new GIFs ([1e3f7694](https://github.com/AntelopeJS/dms/commit/1e3f7694))
- **readme:** Link the read-only live demo ([#665](https://github.com/AntelopeJS/dms/pull/665))

### 🏡 Chore

- **release:** @antelopejs/dms v0.15.1 ([c8651b86](https://github.com/AntelopeJS/dms/commit/c8651b86))
- Land the cleanup campaign on main ([#761](https://github.com/AntelopeJS/dms/pull/761))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.10.3...v0.10.4)

### 🔥 Performance

- **page:** Send anonymous visitors only the public pages of the site layout ([#675](https://github.com/AntelopeJS/dms/pull/675))

### 🩹 Fixes

- **auth:** Upgrade an outdated password hash on sign-in ([#691](https://github.com/AntelopeJS/dms/pull/691))
- **dashboard:** Name the brand logo for screen readers ([#652](https://github.com/AntelopeJS/dms/pull/652))
- **onboarding:** Require a setup token to register the first owner ([#654](https://github.com/AntelopeJS/dms/pull/654))
- **tenants:** Elect one replica to provision the default tenant through a renewed lease ([#657](https://github.com/AntelopeJS/dms/pull/657))
- **layout:** Count the sidebar's installed modules like the Modules page ([#666](https://github.com/AntelopeJS/dms/pull/666))

### 📖 Documentation

- **github:** Send questions and ideas to Discord ([#672](https://github.com/AntelopeJS/dms/pull/672))

### 🏡 Chore

- **release:** @antelopejs/dms v0.15.0 ([c630e0e2](https://github.com/AntelopeJS/dms/commit/c630e0e2))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.10.2...v0.10.3)

### 🚀 Enhancements

- **dms-ui:** State the data state of each data block on its root element ([#585](https://github.com/AntelopeJS/dms/pull/585))

### 🩹 Fixes

- **frontend:** Run the API error CLIs when pnpm links the package ([#634](https://github.com/AntelopeJS/dms/pull/634))
- **table-view:** Currency on prices, settled counters, no add without a new route ([#611](https://github.com/AntelopeJS/dms/pull/611))
- **interface-dms:** Name a bucketed series' periods for a person, 202608 as Aug 2026 ([#617](https://github.com/AntelopeJS/dms/pull/617))
- **chart:** Thin the category x-axis labels of a long series so they never overlap ([#626](https://github.com/AntelopeJS/dms/pull/626))

### 💅 Refactors

- **frontend:** ⚠️  Remove API error migration helpers ([#638](https://github.com/AntelopeJS/dms/pull/638))

### 🏡 Chore

- **release:** @antelopejs/dms v0.13.0 ([5f222413](https://github.com/AntelopeJS/dms/commit/5f222413))
- **release:** @antelopejs/dms v0.13.1 ([5bf5a885](https://github.com/AntelopeJS/dms/commit/5bf5a885))
- **release:** @antelopejs/dms v0.14.0 ([59a52f99](https://github.com/AntelopeJS/dms/commit/59a52f99))

#### ⚠️ Breaking Changes

- **frontend:** ⚠️  Remove API error migration helpers ([#638](https://github.com/AntelopeJS/dms/pull/638))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.10.1...v0.10.2)

### 🩹 Fixes

- **chart:** Draw only the fetched series that carry their points ([#587](https://github.com/AntelopeJS/dms/pull/587))
- **store:** Remove the archived CI/CD module from the catalog ([#609](https://github.com/AntelopeJS/dms/pull/609))
- **tenants:** Resume the default tenant's provisioning after start ([#613](https://github.com/AntelopeJS/dms/pull/613))
- **dms-ui:** Hydrate keyboard hints with the platform the server rendered ([#442](https://github.com/AntelopeJS/dms/pull/442))
- **dms-ui:** Print Nuxt UI key hints for the dashboard's keyboard platform ([#541](https://github.com/AntelopeJS/dms/pull/541))
- **playground:** Declare the playground's frontend, so dev and production include it ([#441](https://github.com/AntelopeJS/dms/pull/441))
- **frontend:** Unify API error presentation ([#614](https://github.com/AntelopeJS/dms/pull/614))

### 📖 Documentation

- **readme:** Restore the realtime updates line and the live preview wording ([#589](https://github.com/AntelopeJS/dms/pull/589))
- **readme:** Remove the How AntelopeJS makes money section ([#592](https://github.com/AntelopeJS/dms/pull/592))

### 🏡 Chore

- **release:** @antelopejs/dms v0.12.1 ([97b7122d](https://github.com/AntelopeJS/dms/commit/97b7122d))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.10.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.10.0...v0.10.1)

### 🚀 Enhancements

- **dms-layout:** Restore a static GitHub star link in the footer ([#546](https://github.com/AntelopeJS/dms/pull/546))
- **dms:** Support a read-only public demo ([#581](https://github.com/AntelopeJS/dms/pull/581))

### 🩹 Fixes

- **store:** Reuse the runtime id of an uninstalled module on reinstall ([#547](https://github.com/AntelopeJS/dms/pull/547))
- **chart:** Draw the one point per group a series data source answers ([#586](https://github.com/AntelopeJS/dms/pull/586))

### 💅 Refactors

- **frontend:** Remove type assertions in tests ([#525](https://github.com/AntelopeJS/dms/pull/525))
- **frontend:** Remove type assertions in core, auth and layout ([#526](https://github.com/AntelopeJS/dms/pull/526))
- **frontend:** Remove type assertions in ui components and composables ([#527](https://github.com/AntelopeJS/dms/pull/527))
- **frontend:** Remove type assertions in ui data types ([#528](https://github.com/AntelopeJS/dms/pull/528))
- **backend:** Remove SAFETY assertions in test fixtures ([#542](https://github.com/AntelopeJS/dms/pull/542))
- **backend:** Remove SAFETY assertions in serialized-option and fixture tests ([#543](https://github.com/AntelopeJS/dms/pull/543))
- **agents:** Fix the lint findings in dms's own agent files ([#548](https://github.com/AntelopeJS/dms/pull/548))

### 📖 Documentation

- **readme:** Rewrite the README as a landing page ([#554](https://github.com/AntelopeJS/dms/pull/554))

### 🏡 Chore

- **release:** @antelopejs/dms v0.12.0 ([fdfcc0ad](https://github.com/AntelopeJS/dms/commit/fdfcc0ad))
- **package:** Update the npm description and keywords ([#580](https://github.com/AntelopeJS/dms/pull/580))
- **package:** Restore realtime in the npm description ([#588](https://github.com/AntelopeJS/dms/pull/588))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.9.1...v0.10.0)

### Upgrade notes

- 16 new modules (11 public, 5 `@internal`) hold the types that pages, components and tables share: `component-options/*` (`action-target`, `button`, `confirm-dialog`, `row-action`, `form-field`, `data-type`, `page-layout`, and their `internal/` counterparts), `tones`, `watch-actions`, `export-status` and `invite-extension-payloads` ([#539](https://github.com/AntelopeJS/dms/pull/539)). Every old subpath still exports the same names, re-exported from the new module, so no import changes.
- Do not augment `WatchFunctionParamMap` through `watch-actions`: keep augmenting it through `base/types`, as before.
- Two type-only layer exceptions remain (`component.ts` to `page.ts`, and the `User` table to the default data types). They are removed in the next breaking release ([#531](https://github.com/AntelopeJS/dms/issues/531)).
- Modules implementing interface-dms move to `>=0.10.0 <0.11.0`; `@antelopejs/dms` implements it.

### 🚀 Enhancements

- **interface-dms:** Expose stable default data type subpaths ([#475](https://github.com/AntelopeJS/dms/pull/475))
- **frontend:** Enforce the backend boundary in production builds ([#501](https://github.com/AntelopeJS/dms/pull/501))
- **skills:** Add the verify-dms verification skill, dms-control and formal checks ([#529](https://github.com/AntelopeJS/dms/pull/529))
- **iface:** Layer interface-dms folders into one acyclic stack ([#539](https://github.com/AntelopeJS/dms/pull/539))

### 🩹 Fixes

- **relation:** Build cyclic relations and label rows without a label ([#471](https://github.com/AntelopeJS/dms/pull/471))
- **iface:** Use the fallback when an error message is not a string ([#502](https://github.com/AntelopeJS/dms/pull/502))
- **iface:** Pass consistent Date bounds from IsBetween ([#503](https://github.com/AntelopeJS/dms/pull/503))
- **iface:** Normalize Action permissions when registering categories ([#504](https://github.com/AntelopeJS/dms/pull/504))
- **iface:** Keep the original invite validation failure when the thrown value is null ([#505](https://github.com/AntelopeJS/dms/pull/505))
- **frontend:** Propagate fetched ChartCard series during fresh SSR ([#506](https://github.com/AntelopeJS/dms/pull/506))
- **iface:** Release a replaced page's component permission identities ([#507](https://github.com/AntelopeJS/dms/pull/507))
- **dms:** Encode preview cache keys unambiguously ([#508](https://github.com/AntelopeJS/dms/pull/508))
- **iface:** Keep a page's default permission when its Action is unbound ([#509](https://github.com/AntelopeJS/dms/pull/509))
- **dms:** Skip persisted presence entries that miss required fields ([#510](https://github.com/AntelopeJS/dms/pull/510))
- **iface:** Reject malformed footer summary rule operands ([#511](https://github.com/AntelopeJS/dms/pull/511))
- **iface:** Refuse to build a notification without its required fields ([#512](https://github.com/AntelopeJS/dms/pull/512))
- **frontend:** Add missing English member-status and form labels ([#513](https://github.com/AntelopeJS/dms/pull/513))
- **frontend:** Attach native and create to $authFetch ([#514](https://github.com/AntelopeJS/dms/pull/514))
- **iface:** Describe non-string Zod literals accurately ([#515](https://github.com/AntelopeJS/dms/pull/515))
- **iface:** Narrow isPrimitive to primitive values ([#516](https://github.com/AntelopeJS/dms/pull/516))
- **iface:** Reject symbol property keys in Searchable ([#517](https://github.com/AntelopeJS/dms/pull/517))
- **dms:** Fail verify on recorded formal findings only when covered behaviour changes ([#540](https://github.com/AntelopeJS/dms/pull/540))

### 💅 Refactors

- **backend:** Remove ordinary comments ([#457](https://github.com/AntelopeJS/dms/pull/457))
- **backend:** Derive types from their owners ([#458](https://github.com/AntelopeJS/dms/pull/458))
- **backend:** Route dependencies through module entries ([#459](https://github.com/AntelopeJS/dms/pull/459))
- **backend:** Split page implementation and oversize suites ([#460](https://github.com/AntelopeJS/dms/pull/460))
- **frontend:** Remove implementation commentary ([#462](https://github.com/AntelopeJS/dms/pull/462))
- **frontend:** Tighten types and lint ([#463](https://github.com/AntelopeJS/dms/pull/463))
- **frontend:** Move shared services behind layer entries ([#469](https://github.com/AntelopeJS/dms/pull/469))
- **frontend:** Split setup responsibilities and remove structural debt ([#470](https://github.com/AntelopeJS/dms/pull/470))
- **playground:** Remove narrative comments ([#464](https://github.com/AntelopeJS/dms/pull/464))
- **playground:** Derive types from demo contracts ([#465](https://github.com/AntelopeJS/dms/pull/465))
- **playground:** Split feature catalogs and fixture literals ([#467](https://github.com/AntelopeJS/dms/pull/467))
- **iface:** Remove comment debt without changing emit ([#453](https://github.com/AntelopeJS/dms/pull/453))
- **iface:** Reduce type and lint debt ([#472](https://github.com/AntelopeJS/dms/pull/472))
- **iface:** Extract private implementation bodies ([#473](https://github.com/AntelopeJS/dms/pull/473))
- **iface:** Split table-view option type owners ([#474](https://github.com/AntelopeJS/dms/pull/474))
- **iface:** Keep native async metadata orchestration ([#476](https://github.com/AntelopeJS/dms/pull/476))
- Finish the dms cleanup and delete the ratchet ([#478](https://github.com/AntelopeJS/dms/pull/478))
- **backend:** Remove type assertions in routes and pages ([#522](https://github.com/AntelopeJS/dms/pull/522))
- **backend:** Remove type assertions in auth and table-view implementations ([#523](https://github.com/AntelopeJS/dms/pull/523))
- **backend:** Remove type assertions in hooks, attachments, automation and fixtures ([#524](https://github.com/AntelopeJS/dms/pull/524))
- **iface:** Remove type assertions in interface-dms ([#530](https://github.com/AntelopeJS/dms/pull/530))

### 📦 Build

- **playground:** Mark the playground package private ([#468](https://github.com/AntelopeJS/dms/pull/468))
- Upgrade the guardrail pack to 0.2.6 for the cleanup stacks ([#452](https://github.com/AntelopeJS/dms/pull/452))
- **playground:** Enforce source import boundaries ([#466](https://github.com/AntelopeJS/dms/pull/466))
- Adopt the suppression budget from tooling-configs 0.2.7 ([#500](https://github.com/AntelopeJS/dms/pull/500))
- **deps:** Adopt @antelopejs/interface-data-api 0.5.0 ([#521](https://github.com/AntelopeJS/dms/pull/521))

### 🏡 Chore

- **release:** @antelopejs/dms v0.11.1 ([8432e481](https://github.com/AntelopeJS/dms/commit/8432e481))

### ✅ Tests

- **backend:** Replace test debt with behavioral checks ([#456](https://github.com/AntelopeJS/dms/pull/456))
- **frontend:** Replace source-text assertions and module mocks ([#461](https://github.com/AntelopeJS/dms/pull/461))
- **skills:** Add eval cases for the dms skills ([#499](https://github.com/AntelopeJS/dms/pull/499))
- **frontend:** Hold the identity refresh until the OAuth page remounts ([#518](https://github.com/AntelopeJS/dms/pull/518))
- **frontend:** Import the URL preview and password panel subjects at file load ([#519](https://github.com/AntelopeJS/dms/pull/519))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))
- Thomas ([@Thomasims](http://github.com/Thomasims))

## v0.9.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.9.0...v0.9.1)

### 🚀 Enhancements

- **menu:** Support nested dynamic menu entries ([#446](https://github.com/AntelopeJS/dms/pull/446))

### 🩹 Fixes

- **release:** Build the interface before the release lint ([#454](https://github.com/AntelopeJS/dms/pull/454))

### 📖 Documentation

- **changelog:** Upgrade notes of dms 0.11.0 ([#440](https://github.com/AntelopeJS/dms/pull/440))

### 📦 Build

- Adopt the AntelopeJS guardrail pack ([#444](https://github.com/AntelopeJS/dms/pull/444))

### 🏡 Chore

- **release:** @antelopejs/dms v0.11.0 ([65235375](https://github.com/AntelopeJS/dms/commit/65235375))
- Configure Renovate with the shared preset ([#445](https://github.com/AntelopeJS/dms/pull/445))

### 🤖 CI

- Run docs-playground on main pushes only ([#443](https://github.com/AntelopeJS/dms/pull/443))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.9.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.8.0...v0.9.0)

### Upgrade notes

- **Breaking:** `DefaultLayoutOptions.record` is a `PageRecordLoader` instead of `{ fetchUrl }`, and `PageRecordSource` is removed ([#426](https://github.com/AntelopeJS/dms/pull/426)). `record: { fetchUrl: "/api/sites/get?id={{params.id}}" }` becomes `record: ({ params }) => …` reading the row, in `PageLayoutRequest`'s context.
- **Breaking:** the default tenant is provisioned through `TENANT_BEING_PROVISIONED` ([#420](https://github.com/AntelopeJS/dms/pull/420)). `TenantProvisioningHookPayload.userId` is now `string | undefined`, and an emitter calling `ExecuteHooks(Hook.TENANT_BEING_PROVISIONED, …)` directly no longer gets the schema instance registered: use `ProvisionTenant`.
- **Behavior change:** in generated forms, the fallback language of a `@Localized` field is required ([#427](https://github.com/AntelopeJS/dms/pull/427)). `FormField.fallbackLocale` carries it, and the column's server validator refuses a localized value that fills another language but not that one.
- Table view columns take `visibleWhen` and `disabledWhen` conditions, carried to `FormField` ([#431](https://github.com/AntelopeJS/dms/pull/431)). The `new` and `edit` data routes enforce them: a hidden field is neither required nor written, an edit that hides a `visibleWhen` field clears its stored value, and a `disabledWhen` field keeps its stored value.
- Relations answer "Not found" for unanswered ids; the cascader reads by `?ids=`; lists need the `Foreign` join ([#421](https://github.com/AntelopeJS/dms/pull/421)). The dev manifest lists the origins it rewrites (`originRewrites`, [#434](https://github.com/AntelopeJS/dms/pull/434)).
- Requires `@antelopejs/interface-data-api` `>=0.4.0` (structured `400 { code, fields }`), `@antelopejs/interface-database-decorators` `>=0.1.10` and `@antelopejs/interface-database` `>=0.1.11`. Modules implementing interface-dms move to `>=0.9.0 <0.10.0`; `@antelopejs/dms` 0.11 implements it.

### 🚀 Enhancements

- **frontend:** List the origins the dev manifest rewrites ([#434](https://github.com/AntelopeJS/dms/pull/434))
- **store:** ⚠️  Changing modules from the store is reserved to development ([#418](https://github.com/AntelopeJS/dms/pull/418))
- **relation:** "Not found" for unanswered ids, cascader read by ?ids=, lists need the Foreign join ([#421](https://github.com/AntelopeJS/dms/pull/421))
- **tenants:** Provision the default tenant through TENANT_BEING_PROVISIONED ([#420](https://github.com/AntelopeJS/dms/pull/420))
- **page:** Read the page's record with its layout, in PageLayoutRequest's context ([#426](https://github.com/AntelopeJS/dms/pull/426))
- **page:** Leave a detail page whose record was deleted; 404 shown as not found ([#432](https://github.com/AntelopeJS/dms/pull/432))
- **dms-layout:** ⚠️  Remove the GitHub star button from the footer ([#428](https://github.com/AntelopeJS/dms/pull/428))
- **forms:** Require the fallback language of a localized field ([#427](https://github.com/AntelopeJS/dms/pull/427))
- **table-view:** VisibleWhen and disabledWhen column conditions ([#431](https://github.com/AntelopeJS/dms/pull/431))
- **errors:** Read the data API's { code, fields } field errors ([#433](https://github.com/AntelopeJS/dms/pull/433))

### 🔥 Performance

- **dms-ui:** Load each code snippet's grammar alone, without the editor ([#403](https://github.com/AntelopeJS/dms/pull/403))

### 🩹 Fixes

- **export:** Quote the CSV header line ([#419](https://github.com/AntelopeJS/dms/pull/419))
- **format:** Draw the narrow no-break space in Geist, and keep the locale's ([#422](https://github.com/AntelopeJS/dms/pull/422))
- **playground:** Hydration and invite-extension warnings of the playground pages ([#429](https://github.com/AntelopeJS/dms/pull/429))
- **tabs:** Take the pill tabs' corners from the theme radius ([#359](https://github.com/AntelopeJS/dms/pull/359))
- **modules:** Wait for the listing's background read on a return to the page ([#436](https://github.com/AntelopeJS/dms/pull/436))

### 💅 Refactors

- **i18n:** Translate outside setup through getAppTranslation only ([#423](https://github.com/AntelopeJS/dms/pull/423))
- **hydration:** Read the runtime's isDmsHydrating, drop isHydratingComponent ([#424](https://github.com/AntelopeJS/dms/pull/424))

### 📖 Documentation

- **changelog:** Upgrade notes of dms 0.10.0 ([#417](https://github.com/AntelopeJS/dms/pull/417))
- **deployment:** Require affinity on the realtime routes across instances ([#430](https://github.com/AntelopeJS/dms/pull/430))

### 📦 Build

- **deps:** Dms-frontend 0.9, interface-data-api 0.4, decorators 0.1.10 ([#437](https://github.com/AntelopeJS/dms/pull/437))

### 🏡 Chore

- **release:** @antelopejs/dms v0.10.0 ([6fa3d532](https://github.com/AntelopeJS/dms/commit/6fa3d532))

### ✅ Tests

- Run the backend tests without Ethereal ([#435](https://github.com/AntelopeJS/dms/pull/435))
- **hydration:** Give the live tests isDmsHydrating ([#438](https://github.com/AntelopeJS/dms/pull/438))

#### ⚠️ Breaking Changes

- **store:** ⚠️  Changing modules from the store is reserved to development ([#418](https://github.com/AntelopeJS/dms/pull/418))
- **dms-layout:** ⚠️  Remove the GitHub star button from the footer ([#428](https://github.com/AntelopeJS/dms/pull/428))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Glastis 
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.8.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.7.4...v0.8.0)

### Upgrade notes

- `KpiCard`: `showPreviousValue` defaults to `true`, so a card whose data carries `previousValue` prints it beside the change; set `false` to keep a card compact ([#352](https://github.com/AntelopeJS/dms/pull/352)).
- A `RelationType` / `CascaderRelationType` with `multiple: true` filters with `include` / `exclude` instead of `is` / `is_not`: a saved view or a link filtering it with `is:` lists nothing until saved again or rewritten as `include:` ([#363](https://github.com/AntelopeJS/dms/pull/363)).
### 🚀 Enhancements

- **config:** Refuse a production start on public secrets or without the dashboard origin ([#401](https://github.com/AntelopeJS/dms/pull/401))
- **auth:** Take the client address from the header the hosting platform writes (auth.clientIpHeader) ([#405](https://github.com/AntelopeJS/dms/pull/405))
- **frontend:** Proxy the storage's signed URLs through the frontend server ([#406](https://github.com/AntelopeJS/dms/pull/406))
- **tenancy:** ⚠️  Route every member and invite write through changeTenantMembers ([#407](https://github.com/AntelopeJS/dms/pull/407))
- **frontend:** ⚠️  Compute each frontend module from its config, report served versions ([#408](https://github.com/AntelopeJS/dms/pull/408))
- **dms-core:** One public hydration check, isHydratingComponent ([#376](https://github.com/AntelopeJS/dms/pull/376))
- **page:** Route params for header-button availability, breadcrumb parent, one PageLayoutRequest ([#387](https://github.com/AntelopeJS/dms/pull/387))
- Shared page toolbar for pages with a period or live data ([#351](https://github.com/AntelopeJS/dms/pull/351))
- **drawer:** Resizable drawers, 600px side default, and side panel row options for row drawers ([#375](https://github.com/AntelopeJS/dms/pull/375))
- **table-view:** Declare watches on the forms a table view generates ([#379](https://github.com/AntelopeJS/dms/pull/379))
- **interface-dms:** FrontendModulesChanged event for late frontend modules ([#382](https://github.com/AntelopeJS/dms/pull/382))
- **data-types:** Filter a tags column on the rows holding a tag ([#380](https://github.com/AntelopeJS/dms/pull/380))
- **table-view:** ⚠️  Adopt @antelopejs/interface-data-api 0.3 ([#389](https://github.com/AntelopeJS/dms/pull/389))
- **realtime:** Scope page messages to the tenant they are about ([#353](https://github.com/AntelopeJS/dms/pull/353))
- **automation:** Configurable texts, tone, tenant and templates for the DMS automation nodes ([#337](https://github.com/AntelopeJS/dms/pull/337))
- **kpi-card:** Show the comparison value and follow the selected comparison ([#352](https://github.com/AntelopeJS/dms/pull/352))
- **layout-banners:** Scope layout banners to the application's pages by default ([#348](https://github.com/AntelopeJS/dms/pull/348))
- **row-navigation:** Steps follow the table's full result, live tables and the kanban ([#375](https://github.com/AntelopeJS/dms/pull/375), [#398](https://github.com/AntelopeJS/dms/pull/398))
- **layout:** Settings from the account menu only, profile picture in the sidebar ([#374](https://github.com/AntelopeJS/dms/pull/374))
- **form:** Dependent relation options and field value rules ([#346](https://github.com/AntelopeJS/dms/pull/346))
- **table-view:** Require a table's list for the actions reached from its rows ([#371](https://github.com/AntelopeJS/dms/pull/371))
- **automation:** Dry-run the DMS actions in a builder test run ([#388](https://github.com/AntelopeJS/dms/pull/388))

### 🩹 Fixes

- **deps:** Require the tenant admission barrier and access evaluation contract ([#367](https://github.com/AntelopeJS/dms/pull/367))
- **frontend:** Run on @antelopejs/dms-frontend 0.7 ([#368](https://github.com/AntelopeJS/dms/pull/368))
- **startup:** Answer 503 with Retry-After until the DMS schemas are bound ([#369](https://github.com/AntelopeJS/dms/pull/369))
- **tenant-lifecycle:** Refuse admission under a barrier with 409, not 500 ([#409](https://github.com/AntelopeJS/dms/pull/409))
- **auth:** A session outlives the browser only when written persistent ([#377](https://github.com/AntelopeJS/dms/pull/377))
- **layout:** Store a signed-in user's footer language switch on their profile ([#383](https://github.com/AntelopeJS/dms/pull/383))
- **skills:** Make dms-dev.sh stop, status and restart work on Windows Git Bash ([#384](https://github.com/AntelopeJS/dms/pull/384))
- **layout:** Translated close / select labels and a readable phone header ([#386](https://github.com/AntelopeJS/dms/pull/386))
- **notifications:** Stop Mark read clicks from landing on Delete in the inbox ([#342](https://github.com/AntelopeJS/dms/pull/342))
- **grid:** Lay a row nested in a cell out on its own children ([#350](https://github.com/AntelopeJS/dms/pull/350))
- Onboarding SSR read, and row action, row token and action-target container fixes for block-built pages ([#332](https://github.com/AntelopeJS/dms/pull/332))
- **chart:** Chart and widget fixes for block-built dashboards ([#334](https://github.com/AntelopeJS/dms/pull/334))
- **save-bar:** Lift the toasts above a save bar on the bottom edge ([#372](https://github.com/AntelopeJS/dms/pull/372))
- **table-view:** Row containers, grouped display, cards, bulk row runs, wide tables and calendar period comparisons ([#344](https://github.com/AntelopeJS/dms/pull/344))
- **realtime:** Share one realtime connection between a browser's tabs ([#335](https://github.com/AntelopeJS/dms/pull/335))
- **form:** Generic form and i18n fixes (nested options, secret rotation, group labels, module-default note) ([#333](https://github.com/AntelopeJS/dms/pull/333))
- **data-types:** Keep formatters out of component setup and log dev errors ([#338](https://github.com/AntelopeJS/dms/pull/338))
- **data-types:** Read a null array as empty in include and exclude filters ([#341](https://github.com/AntelopeJS/dms/pull/341))
- **form:** Keep a refused submit's field error while its value is unchanged ([#360](https://github.com/AntelopeJS/dms/pull/360))
- **form:** Label a relation's ids from its select route, in the picker and the filter chips ([#378](https://github.com/AntelopeJS/dms/pull/378))
- **table:** Write a number field's unit wherever its value is drawn ([#381](https://github.com/AntelopeJS/dms/pull/381))
- **modules:** Modules page and module store polish (installed tiles, store view, working copies) ([#345](https://github.com/AntelopeJS/dms/pull/345))
- **format:** Read durations as written, let a number step drive the steppers, group every figure ([#391](https://github.com/AntelopeJS/dms/pull/391))
- **form:** Address suggestions, relation add entry, confirm Close and date picker close ([#392](https://github.com/AntelopeJS/dms/pull/392))
- **roles:** Preview a role as a non-owner member, and tell resolvers it is a preview ([#356](https://github.com/AntelopeJS/dms/pull/356))
- **form:** Forms and KeyValueList follow the container's width in drawers and modals ([#375](https://github.com/AntelopeJS/dms/pull/375), [#399](https://github.com/AntelopeJS/dms/pull/399))
- **table:** Count the archive without agreeing with a noun, let a table view name it ([#394](https://github.com/AntelopeJS/dms/pull/394))
- **form:** Show a read-only list as a table of values, a URL as its image ([#395](https://github.com/AntelopeJS/dms/pull/395))
- **dialog:** Closing any dialog gives the page its clicks at once ([#375](https://github.com/AntelopeJS/dms/pull/375), [#400](https://github.com/AntelopeJS/dms/pull/400))
- **data-types:** Multiple relation include; date greater than excludes the picked day; order filters skip empty values; typed chip editor ([#363](https://github.com/AntelopeJS/dms/pull/363))
- **table-view:** Combine views with tabs, date chips for relative filters, and keep the tab on reload ([#358](https://github.com/AntelopeJS/dms/pull/358))
- **form:** Narrow date fields and repeater rows, and relation labels in change notes ([#361](https://github.com/AntelopeJS/dms/pull/361))
- **frontend:** Refresh counts after a kanban move, no header sort on a hand-ordered table ([#362](https://github.com/AntelopeJS/dms/pull/362))
- **frontend:** Configured add label in every placement, bulk toast counts what the route changed ([#364](https://github.com/AntelopeJS/dms/pull/364))
- **table-view:** Warn at registration about a quick filter with no values to pick ([#370](https://github.com/AntelopeJS/dms/pull/370))
- **form:** Create, cancel and save behaviour of forms, section scroll, error summary ([#343](https://github.com/AntelopeJS/dms/pull/343))
- No layout shift from the live toggle, fetched banners, KPI and table skeletons, and live rows ([#354](https://github.com/AntelopeJS/dms/pull/354))
- **table-view:** Links open on the table's defaults, global nav badges, kept view search ([#365](https://github.com/AntelopeJS/dms/pull/365))
- **table-view:** Tab and view counters count what a click would list ([#373](https://github.com/AntelopeJS/dms/pull/373))
- **table-view:** Generic TableView fixes from block-built pages ([#336](https://github.com/AntelopeJS/dms/pull/336))
- **table-view:** Per-action access in forms, relative dates while hydrating, expanded rows ([#385](https://github.com/AntelopeJS/dms/pull/385))

### 💅 Refactors

- **startup:** Rely on the api startup gate instead of a DMS one ([#402](https://github.com/AntelopeJS/dms/pull/402))
- **table-view:** Keep a table view's row actions schema in its own module ([#393](https://github.com/AntelopeJS/dms/pull/393))
- **dms:** ⚠️  Remove the compatibility paths of #119 and #172, restore the migration guides ([#390](https://github.com/AntelopeJS/dms/pull/390), [#119](https://github.com/AntelopeJS/dms/issues/119), [#172](https://github.com/AntelopeJS/dms/issues/172))

### 📖 Documentation

- **file-storage:** Uploads stop at 100 MB at the Cloudflare edge on AntelopeJS Cloud ([#410](https://github.com/AntelopeJS/dms/pull/410))
- **migration:** Note the KPI compared-figure default and include on multiple relations ([#415](https://github.com/AntelopeJS/dms/pull/415))

### 🏡 Chore

- **release:** @antelopejs/dms v0.9.6 ([0ccc9b57](https://github.com/AntelopeJS/dms/commit/0ccc9b57))
- **release:** @antelopejs/dms v0.9.7 ([ababaeda](https://github.com/AntelopeJS/dms/commit/ababaeda))
- **release:** @antelopejs/dms v0.9.8 ([75daeb05](https://github.com/AntelopeJS/dms/commit/75daeb05))

### ✅ Tests

- Pin file-storage-local 0.1.11, mongodb 1.4.4 and api with interface-api 0.0.16 in the harness ([#411](https://github.com/AntelopeJS/dms/pull/411))
- **realtime:** Bind the verified tenant as the auth decorator does ([#414](https://github.com/AntelopeJS/dms/pull/414))

#### ⚠️ Breaking Changes

- **tenancy:** ⚠️  Route every member and invite write through changeTenantMembers ([#407](https://github.com/AntelopeJS/dms/pull/407))
- **frontend:** ⚠️  Compute each frontend module from its config, report served versions ([#408](https://github.com/AntelopeJS/dms/pull/408))
- **table-view:** ⚠️  Adopt @antelopejs/interface-data-api 0.3 ([#389](https://github.com/AntelopeJS/dms/pull/389))
- **dms:** ⚠️  Remove the compatibility paths of #119 and #172, restore the migration guides ([#390](https://github.com/AntelopeJS/dms/pull/390), [#119](https://github.com/AntelopeJS/dms/issues/119), [#172](https://github.com/AntelopeJS/dms/issues/172))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Maxime Westhoven ([@mwesto](http://github.com/mwesto))

## v0.7.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.7.3...v0.7.4)

### 🚀 Enhancements

- **tenant-lifecycle:** Pause producer admission and evaluate every tenant access gate ([#366](https://github.com/AntelopeJS/dms/pull/366))

### 🩹 Fixes

- **deps:** Require the shared preview presentation contract ([#340](https://github.com/AntelopeJS/dms/pull/340))
- **frontend:** Read the onboarding status and permissions through the data layer ([#357](https://github.com/AntelopeJS/dms/pull/357))

### 🏡 Chore

- **release:** @antelopejs/dms v0.9.5 ([a8e395eb](https://github.com/AntelopeJS/dms/commit/a8e395eb))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.7.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.7.2...v0.7.3)

### 🚀 Enhancements

- **preview:** Share simple options and document real outcomes ([#339](https://github.com/AntelopeJS/dms/pull/339))

### 🩹 Fixes

- **docs:** Use a sandbox-compatible temporary build database ([#326](https://github.com/AntelopeJS/dms/pull/326))
- Install DMS frontend with the root workspace ([#322](https://github.com/AntelopeJS/dms/pull/322))
- **modules:** Top-align card content and place readouts below descriptions ([#328](https://github.com/AntelopeJS/dms/pull/328))
- **modules:** Reuse registered names in the store ([#330](https://github.com/AntelopeJS/dms/pull/330))
- **playground:** Use the workspace CLI and compatible core interface ([#331](https://github.com/AntelopeJS/dms/pull/331))

### 📖 Documentation

- Create the DMS demo through the CLI in quickstart ([#327](https://github.com/AntelopeJS/dms/pull/327))

### 🏡 Chore

- **release:** @antelopejs/dms v0.9.3 ([1aaf5404](https://github.com/AntelopeJS/dms/commit/1aaf5404))
- **docs:** Capture temporary MongoDB startup diagnostics ([#325](https://github.com/AntelopeJS/dms/pull/325))
- **playground:** Refresh compatible dependencies ([#329](https://github.com/AntelopeJS/dms/pull/329))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.7.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.7.1...v0.7.2)

### 🚀 Enhancements

- **preview:** Live block preview page, block catalog and screenshots for the docs ([#280](https://github.com/AntelopeJS/dms/pull/280))

### 🔥 Performance

- **layout:** Bundle the Geist fonts and preload only the text face ([#311](https://github.com/AntelopeJS/dms/pull/311))
- **table:** Drag with SortableJS through useSortable instead of vuedraggable ([#312](https://github.com/AntelopeJS/dms/pull/312))
- **table-view:** Share a source read between the list and a counter asking the same ([#313](https://github.com/AntelopeJS/dms/pull/313))

### 🩹 Fixes

- **deps:** Move to @antelopejs/core 1.15.2, @antelopejs/interface-core 0.2.3 and @antelopejs/interface-dms 0.7.1 ([#303](https://github.com/AntelopeJS/dms/pull/303))
- **docs:** Regenerate the block catalog for dms 0.9.2 ([#315](https://github.com/AntelopeJS/dms/pull/315))
- **form:** Leave a failed record read's toast to the browser ([#304](https://github.com/AntelopeJS/dms/pull/304))
- **page:** Leave a page's layout out of the components its preload looks up ([#306](https://github.com/AntelopeJS/dms/pull/306))
- **settings:** Suggest the reader's time zone in a server-rendered region page ([#308](https://github.com/AntelopeJS/dms/pull/308))
- **frontend:** Set the async data scope before any module's plugin reads ([#305](https://github.com/AntelopeJS/dms/pull/305))
- **blocks:** Have refreshPageBlocks() wait for the charts and tables it refreshes ([#307](https://github.com/AntelopeJS/dms/pull/307))

### 📖 Documentation

- **dms:** Restructure docs with per-block pages, live previews and an AI section ([#277](https://github.com/AntelopeJS/dms/pull/277))
- Remove the DMS 0.9 upgrade page ([#316](https://github.com/AntelopeJS/dms/pull/316))
- **dms:** Document running the DMS inside AdonisJS ([#318](https://github.com/AntelopeJS/dms/pull/318))
- Make the DMS 0.9 upgrade notes accurate and complete ([#310](https://github.com/AntelopeJS/dms/pull/310))
- Streamline agent guidance ([#317](https://github.com/AntelopeJS/dms/pull/317))
- Colocate the DMS consumer reference with its interface ([#320](https://github.com/AntelopeJS/dms/pull/320))
- Make dense guide sections easier to scan ([#321](https://github.com/AntelopeJS/dms/pull/321))

### 📦 Build

- **dms:** Leave tests and tooling out of the published package ([#314](https://github.com/AntelopeJS/dms/pull/314))

### 🏡 Chore

- **release:** @antelopejs/dms v0.9.2 ([beb09f9d](https://github.com/AntelopeJS/dms/commit/beb09f9d))
- **release:** Propagate published dependency floors ([#323](https://github.com/AntelopeJS/dms/pull/323))

### ✅ Tests

- **live:** Hold the page's data refresh while paused, not a user's ([#309](https://github.com/AntelopeJS/dms/pull/309))

### 🤖 CI

- **docs:** Build and verify the hosted preview playground ([#319](https://github.com/AntelopeJS/dms/pull/319))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Alessandro Aloisio

## v0.7.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.7.0...v0.7.1)

### 🚀 Enhancements

- **dms:** Install, update, pause and remove modules from the Modules page ([#285](https://github.com/AntelopeJS/dms/pull/285))

### 🩹 Fixes

- **auth:** Write the user's activity before the request's own user writes ([#301](https://github.com/AntelopeJS/dms/pull/301))
- **deps:** Require @antelopejs/interface-core 0.2.2 and @antelopejs/core 1.15.1 ([#302](https://github.com/AntelopeJS/dms/pull/302))

### 📖 Documentation

- **period:** Document usePeriodScopePreset and test the top list badge through hydration ([#300](https://github.com/AntelopeJS/dms/pull/300))

### 🏡 Chore

- **release:** @antelopejs/dms v0.9.0 ([5873abe2](https://github.com/AntelopeJS/dms/commit/5873abe2))
- **release:** @antelopejs/dms v0.9.1 ([0220ff71](https://github.com/AntelopeJS/dms/commit/0220ff71))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.7.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.6.1...v0.7.0)

### 🚀 Enhancements

- ⚠️  Dms 0.9.0 and interface-dms 0.7.0, server rendering on renderer 0.6 ([#299](https://github.com/AntelopeJS/dms/pull/299))

### 🏡 Chore

- **release:** @antelopejs/dms v0.8.3 ([d3934db3](https://github.com/AntelopeJS/dms/commit/d3934db3))

#### ⚠️ Breaking Changes

- ⚠️  Dms 0.9.0 and interface-dms 0.7.0, server rendering on renderer 0.6 ([#299](https://github.com/AntelopeJS/dms/pull/299))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.6.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.6.0...v0.6.1)

### 🚀 Enhancements

- **blocks:** Fit the simple options to someone building a page without code ([#251](https://github.com/AntelopeJS/dms/pull/251))

### 🩹 Fixes

- **grid:** Collapse grid row cells whose block renders nothing ([#272](https://github.com/AntelopeJS/dms/pull/272))
- **links:** Open a row field holding a whole URL as written ([#273](https://github.com/AntelopeJS/dms/pull/273))

### 🏡 Chore

- **release:** @antelopejs/dms v0.8.0 ([c3f4a875](https://github.com/AntelopeJS/dms/commit/c3f4a875))
- **release:** @antelopejs/dms v0.8.1 ([a43baf77](https://github.com/AntelopeJS/dms/commit/a43baf77))
- **release:** @antelopejs/dms v0.8.2 ([9030f932](https://github.com/AntelopeJS/dms/commit/9030f932))

### 🤖 CI

- Speed up pipeline ([#271](https://github.com/AntelopeJS/dms/pull/271))

### ❤️ Contributors

- Glastis ([@Glastis](http://github.com/Glastis))
- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.6.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.13...v0.6.0)

### 🚀 Enhancements

- **emails:** Write every built-in email in the recipient's language ([#260](https://github.com/AntelopeJS/dms/pull/260))
- **playground:** Cover every DMS feature and index them ([#261](https://github.com/AntelopeJS/dms/pull/261))
- **footer:** Let a layer remove footer links and configure the copyright, star and language picker ([#268](https://github.com/AntelopeJS/dms/pull/268))
- **table-view:** ⚠️  List the table display explicitly in displays ([#269](https://github.com/AntelopeJS/dms/pull/269))

### 🩹 Fixes

- **charts:** Redraw charts resized during their animation ([#258](https://github.com/AntelopeJS/dms/pull/258))
- **emails:** Drop unreachable logos and align the two-factor email ([#259](https://github.com/AntelopeJS/dms/pull/259))
- **hooks:** Let event hook handlers return any value ([#266](https://github.com/AntelopeJS/dms/pull/266))
- **ui:** Match check list, instant save pill and list row truncation to their states ([#265](https://github.com/AntelopeJS/dms/pull/265))
- **blocks:** Guard realtime topics, activity feed fold and banner tone icons ([#262](https://github.com/AntelopeJS/dms/pull/262))
- **charts:** Fix chart rendering defaults and the card delta unit ([#264](https://github.com/AntelopeJS/dms/pull/264))
- **form:** Apply group order, send untouched action forms, name cascader picks ([#263](https://github.com/AntelopeJS/dms/pull/263))
- **layout:** Size nested stacks in a row, defer client-only header actions and accept a unitless grid gap ([#267](https://github.com/AntelopeJS/dms/pull/267))

### 💅 Refactors

- ⚠️  Resolve template tokens the same way in every option ([#257](https://github.com/AntelopeJS/dms/pull/257))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.21 ([e852d5c9](https://github.com/AntelopeJS/dms/commit/e852d5c9))

#### ⚠️ Breaking Changes

- **table-view:** ⚠️  List the table display explicitly in displays ([#269](https://github.com/AntelopeJS/dms/pull/269))
- ⚠️  Resolve template tokens the same way in every option ([#257](https://github.com/AntelopeJS/dms/pull/257))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.13

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.12...v0.5.13)

### 🚀 Enhancements

- **layout:** Let a header button's label read the page's query ([#247](https://github.com/AntelopeJS/dms/pull/247))
- **table-view:** Let a row's panel, drawer or modal show another row in place ([#252](https://github.com/AntelopeJS/dms/pull/252))
- **table-view:** Let a table view drop the built-in table display ([#255](https://github.com/AntelopeJS/dms/pull/255))

### 🩹 Fixes

- **table-view:** Reopen a record link to a closed row and keep chips from restoring it ([#249](https://github.com/AntelopeJS/dms/pull/249))
- **table-view:** Keep an empty list on screen while it is read again ([#250](https://github.com/AntelopeJS/dms/pull/250))
- **table-view:** Serve the row menu label to the browser ([#253](https://github.com/AntelopeJS/dms/pull/253))
- **table-view:** Keep the tab the user opens in the URL ([#254](https://github.com/AntelopeJS/dms/pull/254))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.17 ([b5929d77](https://github.com/AntelopeJS/dms/commit/b5929d77))
- **release:** @antelopejs/dms v0.7.18 ([7777b64c](https://github.com/AntelopeJS/dms/commit/7777b64c))
- **release:** @antelopejs/dms v0.7.19 ([265c5e12](https://github.com/AntelopeJS/dms/commit/265c5e12))
- **release:** @antelopejs/dms v0.7.20 ([84dd3ae7](https://github.com/AntelopeJS/dms/commit/84dd3ae7))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.12

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.11...v0.5.12)

### 🚀 Enhancements

- **actions:** Let a button download a file with the user's session ([#246](https://github.com/AntelopeJS/dms/pull/246))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.16 ([05bb8bba](https://github.com/AntelopeJS/dms/commit/05bb8bba))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.11

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.10...v0.5.11)

### 🚀 Enhancements

- **layout:** Hide header buttons by availability and order them with page actions ([#237](https://github.com/AntelopeJS/dms/pull/237))
- **period:** Roll calendar presets over at midnight, sync the route query and cap custom ranges ([#227](https://github.com/AntelopeJS/dms/pull/227))
- **table-view:** Follow the URL tab after mount ([#229](https://github.com/AntelopeJS/dms/pull/229))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.15 ([3c1d36b2](https://github.com/AntelopeJS/dms/commit/3c1d36b2))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.10

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.9...v0.5.10)

### 🚀 Enhancements

- **email:** Make the EmailLayout heading and separator optional and guard its logo ([#223](https://github.com/AntelopeJS/dms/pull/223))
- **form:** Make useControlError a public composable ([#224](https://github.com/AntelopeJS/dms/pull/224))
- **table-view:** Show visible query param filters as removable chips ([#228](https://github.com/AntelopeJS/dms/pull/228))
- **page:** Let a frontend module declare public endpoints ([#230](https://github.com/AntelopeJS/dms/pull/230))

### 🩹 Fixes

- **notifications:** Treat a reused idempotency key as already delivered ([#222](https://github.com/AntelopeJS/dms/pull/222))
- **table-view:** Notify an unresolved record link and follow a record change ([#226](https://github.com/AntelopeJS/dms/pull/226))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.14 ([50907541](https://github.com/AntelopeJS/dms/commit/50907541))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.9

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.8...v0.5.9)

### 🚀 Enhancements

- **interface:** Expose the resolved client address to modules ([#235](https://github.com/AntelopeJS/dms/pull/235))
- **form:** Keep out-of-range numbers, interpolate field error params and expose the required legend ([#231](https://github.com/AntelopeJS/dms/pull/231))
- **confirm:** Add useConfirmFrom and a case-insensitive typed confirmation ([#232](https://github.com/AntelopeJS/dms/pull/232))
- **page:** Let a page failing its validation redirect instead of answering not found ([#236](https://github.com/AntelopeJS/dms/pull/236))
- **links:** Let row links and link actions keep the page's context ([#238](https://github.com/AntelopeJS/dms/pull/238))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.13 ([c0a0eb50](https://github.com/AntelopeJS/dms/commit/c0a0eb50))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.8

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.7...v0.5.8)

### 🩹 Fixes

- **module:** Redirect a module's address on the server, and refresh chart cards live ([#239](https://github.com/AntelopeJS/dms/pull/239))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.12 ([2a855a10](https://github.com/AntelopeJS/dms/commit/2a855a10))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.7

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.6...v0.5.7)

### 🚀 Enhancements

- **dms:** Give custom components the live, form and record APIs stock blocks use ([#225](https://github.com/AntelopeJS/dms/pull/225))
- **dms:** Close the module gaps left by the API console ([#233](https://github.com/AntelopeJS/dms/pull/233))

### 🩹 Fixes

- **guard:** Space several children the way the page spaces its blocks ([#221](https://github.com/AntelopeJS/dms/pull/221))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.10 ([e4747dce](https://github.com/AntelopeJS/dms/commit/e4747dce))
- **release:** @antelopejs/dms v0.7.11 ([54748e78](https://github.com/AntelopeJS/dms/commit/54748e78))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.5...v0.5.6)

### 🚀 Enhancements

- **interface:** Expose the API base URL to modules with GetApiBaseUrl ([#215](https://github.com/AntelopeJS/dms/pull/215))
- **confirm:** Add a secondary action to ConfirmDialog ([#214](https://github.com/AntelopeJS/dms/pull/214))
- **period:** Add relative range label, comparison toggle, all-time preset and shared remembered period ([#209](https://github.com/AntelopeJS/dms/pull/209))
- **blocks:** Close the stock block gaps left by the dms-api migration ([#210](https://github.com/AntelopeJS/dms/pull/210))
- **blocks:** Treat a 404 as not found, and draw it the same in a Guard ([#216](https://github.com/AntelopeJS/dms/pull/216))
- **table-view:** Close the search and side panel gaps of a custom request log ([#212](https://github.com/AntelopeJS/dms/pull/212))
- **page:** Bring the live mode to parity with custom live controls ([#211](https://github.com/AntelopeJS/dms/pull/211))
- **table-view:** Pin rows, fall back to the default sort, name row actions after the row ([#218](https://github.com/AntelopeJS/dms/pull/218))
- **page:** Let header actions follow the page query ([#219](https://github.com/AntelopeJS/dms/pull/219))

### 🩹 Fixes

- **realtime:** Keep a page's topics when it remounts at the same path ([#213](https://github.com/AntelopeJS/dms/pull/213))
- **preferences:** Keep the server-read table state in a compact cookie and the rest in localStorage ([#217](https://github.com/AntelopeJS/dms/pull/217))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.9 ([33baee22](https://github.com/AntelopeJS/dms/commit/33baee22))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.4...v0.5.5)

### 🚀 Enhancements

- **dms:** Hand cards their row's custom actions and name a block's sibling ([#207](https://github.com/AntelopeJS/dms/pull/207))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.8 ([515bcaf](https://github.com/AntelopeJS/dms/commit/515bcaf))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.3...v0.5.4)

### 🚀 Enhancements

- **dms:** Group the jump navigation chips by navGroup ([#200](https://github.com/AntelopeJS/dms/pull/200))
- **table-view:** Tone duration and text cells from a row field ([#201](https://github.com/AntelopeJS/dms/pull/201))
- **period-selector:** Keep the period in the page URL ([#204](https://github.com/AntelopeJS/dms/pull/204))
- **table-view:** Open rows in a side panel action target ([#202](https://github.com/AntelopeJS/dms/pull/202))
- **page:** Add a Direct / Pause live mode over the page realtime ([#203](https://github.com/AntelopeJS/dms/pull/203))

### 🩹 Fixes

- **field-row:** Span both form columns when a row has no label ([#205](https://github.com/AntelopeJS/dms/pull/205))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.6 ([e17d7c9](https://github.com/AntelopeJS/dms/commit/e17d7c9))
- **release:** @antelopejs/dms v0.7.7 ([32db065](https://github.com/AntelopeJS/dms/commit/32db065))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.2...v0.5.3)

### 🚀 Enhancements

- **dms:** Small block, form and table view options for module layouts ([#198](https://github.com/AntelopeJS/dms/pull/198))

### 🩹 Fixes

- **table-view:** Search searchable fields that are not filterable ([#196](https://github.com/AntelopeJS/dms/pull/196))
- **dms:** Bind the export job proxies, word single-row delete confirms, translate aria-labels and tenant guards ([#197](https://github.com/AntelopeJS/dms/pull/197))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.5 ([3bad9b6](https://github.com/AntelopeJS/dms/commit/3bad9b6))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.1...v0.5.2)

### 🚀 Enhancements

- **table-view:** Reorder the cards of the cards display ([#194](https://github.com/AntelopeJS/dms/pull/194))

### 🩹 Fixes

- **dms-ui:** Declare @lezer/common, which the code highlighter imports ([#192](https://github.com/AntelopeJS/dms/pull/192))
- **table-view:** Open the toolbar search from its button again ([#193](https://github.com/AntelopeJS/dms/pull/193))

### 📦 Build

- **deps:** Require interface-dms 0.5.1 and dms-frontend 0.5.2 ([#191](https://github.com/AntelopeJS/dms/pull/191))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.2 ([18f8a17](https://github.com/AntelopeJS/dms/commit/18f8a17))
- **release:** @antelopejs/dms v0.7.3 ([f27b9c5](https://github.com/AntelopeJS/dms/commit/f27b9c5))
- **release:** @antelopejs/dms v0.7.4 ([b328fa3](https://github.com/AntelopeJS/dms/commit/b328fa3))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.5.0...v0.5.1)

### 🚀 Enhancements

- **table-view:** Resolve route tokens in TableView.fromSource fetchUrl ([#178](https://github.com/AntelopeJS/dms/pull/178))
- **blocks:** Accept composed texts in ActivityFeed, Meter, TopListCard and NavCardGrid ([#179](https://github.com/AntelopeJS/dms/pull/179))
- **key-value-list:** Add a copy button to key / value rows ([#180](https://github.com/AntelopeJS/dms/pull/180))
- **blocks:** Add a read-only CodeBlock block ([#182](https://github.com/AntelopeJS/dms/pull/182))
- **dms-ui:** Open a drawer action target from a chosen edge ([#188](https://github.com/AntelopeJS/dms/pull/188))
- **table-view:** Tone status pills and pills per row ([#181](https://github.com/AntelopeJS/dms/pull/181))
- **blocks:** Follow a period scope and realtime topics on list blocks, Meter and Tab badges ([#184](https://github.com/AntelopeJS/dms/pull/184))
- **banner:** Read a banner's content from a route ([#186](https://github.com/AntelopeJS/dms/pull/186))
- **table-view:** Reload rows on page refresh and on realtimeTopic events ([#185](https://github.com/AntelopeJS/dms/pull/185))

### 🩹 Fixes

- **ui:** Lay out DmsMasterDetail from its own width ([#183](https://github.com/AntelopeJS/dms/pull/183))
- **tenancy:** Register each tenant as an instance of the dms-tenant schema ([#190](https://github.com/AntelopeJS/dms/pull/190))
- **ui:** Table search label, mono cell ellipsis, flow canvas delete badge and late empty-state slots ([#187](https://github.com/AntelopeJS/dms/pull/187))
- **table-view:** Treat URL query filters as filters and reset the page when they change ([#189](https://github.com/AntelopeJS/dms/pull/189))

### 🏡 Chore

- **release:** @antelopejs/dms v0.7.1 ([23cf94c](https://github.com/AntelopeJS/dms/commit/23cf94c))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.5.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.4.2...v0.5.0)

### 🚀 Enhancements

- **layout:** Dock module side panels next to the page ([#168](https://github.com/AntelopeJS/dms/pull/168))
- **command-palette:** Add an assistant mode a frontend module can provide ([#169](https://github.com/AntelopeJS/dms/pull/169))

### 🩹 Fixes

- **dms:** ⚠️  Harden auth and account flows, require permission ancestors, open settings to members ([#172](https://github.com/AntelopeJS/dms/pull/172))

### 🏡 Chore

- **release:** @antelopejs/dms v0.6.2 ([c2f3269](https://github.com/AntelopeJS/dms/commit/c2f3269))
- **release:** @antelopejs/dms v0.7.0 ([f8cc120](https://github.com/AntelopeJS/dms/commit/f8cc120))

#### ⚠️ Breaking Changes

- **dms:** ⚠️  Harden auth and account flows, require permission ancestors, open settings to members ([#172](https://github.com/AntelopeJS/dms/pull/172))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Maxime Westhoven ([@mwesto](http://github.com/mwesto))

## v0.4.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.4.1...v0.4.2)

### 🚀 Enhancements

- **dms:** Compose block texts client-side with typed params and resolve layout banners per request ([#173](https://github.com/AntelopeJS/dms/pull/173))
- **dms:** Compose table cell sub-lines and add the two_line display and empty identities ([#175](https://github.com/AntelopeJS/dms/pull/175))

### 🏡 Chore

- **release:** @antelopejs/dms v0.6.1 ([3c2fb0a](https://github.com/AntelopeJS/dms/commit/3c2fb0a))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.4.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.4.0...v0.4.1)

### 🚀 Enhancements

- **dms:** Resolve route tokens in block data URLs and refresh page blocks after an action ([#170](https://github.com/AntelopeJS/dms/pull/170))

### 🏡 Chore

- **release:** @antelopejs/dms v0.6.0 ([bdce838](https://github.com/AntelopeJS/dms/commit/bdce838))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.4.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.6...v0.4.0)

### 🩹 Fixes

- **interface-dms:** ⚠️  Release the breaking changes of #119 as 0.4.0 ([#166](https://github.com/AntelopeJS/dms/pull/166), [#119](https://github.com/AntelopeJS/dms/issues/119))

#### ⚠️ Breaking Changes

- **interface-dms:** ⚠️  Release the breaking changes of #119 as 0.4.0 ([#166](https://github.com/AntelopeJS/dms/pull/166), [#119](https://github.com/AntelopeJS/dms/issues/119))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.5...v0.3.6)

> [!WARNING]
> 0.3.6 was unpublished from npm: it shipped the breaking changes of [#119](https://github.com/AntelopeJS/dms/pull/119) under a patch version: changelogen 0.5 only reads a breaking change from a `!` in the commit header, not from a `BREAKING CHANGE:` footer. Use 0.4.0.

### 🚀 Enhancements

- **dms:** Port the v2 design across the dashboard ([#119](https://github.com/AntelopeJS/dms/pull/119))

### 🩹 Fixes

- **layout:** Hold the in-flight modules listing fetch on the DMS app ([#121](https://github.com/AntelopeJS/dms/pull/121))
- **tab:** Space the blocks of a tab like the page spaces its own ([#98](https://github.com/AntelopeJS/dms/pull/98))
- **dev-reload:** End the reload streams when the module stops ([#125](https://github.com/AntelopeJS/dms/pull/125))

### 🏡 Chore

- **release:** @antelopejs/dms v0.5.4 ([a301255](https://github.com/AntelopeJS/dms/commit/a301255))
- **release:** @antelopejs/dms v0.5.5 ([2eb0e86](https://github.com/AntelopeJS/dms/commit/2eb0e86))
- **release:** @antelopejs/dms v0.5.6 ([76d9ee3](https://github.com/AntelopeJS/dms/commit/76d9ee3))

### ❤️ Contributors

- Maxime Westhoven ([@mwesto](http://github.com/mwesto))
- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Glastis ([@Glastis](http://github.com/Glastis))
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.3.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.4...v0.3.5)

### 🩹 Fixes

- **invites:** Tell the inviter when the invitation e-mail was not sent ([#122](https://github.com/AntelopeJS/dms/pull/122))

### 🏡 Chore

- **release:** @antelopejs/dms v0.5.3 ([335141d](https://github.com/AntelopeJS/dms/commit/335141d))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.3...v0.3.4)

### 🩹 Fixes

- **table-view:** Validate file provenance against every TableView sharing a data controller ([#112](https://github.com/AntelopeJS/dms/pull/112))
- **dms-ui:** Stable SSR ids, forbidden upload headers and missing-file state in upload inputs ([#113](https://github.com/AntelopeJS/dms/pull/113))
- **attachments:** Enforce field constraints at presign and stop retrying missing stored files ([#114](https://github.com/AntelopeJS/dms/pull/114))
- **resource-form:** Accept native files submitted from ResourceForm blocks ([#115](https://github.com/AntelopeJS/dms/pull/115))
- **playground:** Promote, validate and clean profile files through SaveComponentFiles ([#116](https://github.com/AntelopeJS/dms/pull/116))
- **table-view:** Accept native files from page-mode TableView forms ([#117](https://github.com/AntelopeJS/dms/pull/117))

### 🏡 Chore

- **release:** @antelopejs/dms v0.5.2 ([2496b99](https://github.com/AntelopeJS/dms/commit/2496b99))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.2...v0.3.3)

### 🚀 Enhancements

- **hooks:** Run DATABASE_INITIALIZED handlers registered after startup ([#104](https://github.com/AntelopeJS/dms/pull/104))

### 🩹 Fixes

- **layout:** Keep the page prop off the page stack and write baseURL where it is read ([#100](https://github.com/AntelopeJS/dms/pull/100))
- **dms:** Hoist entries of a missing category in the site layout tree ([#101](https://github.com/AntelopeJS/dms/pull/101))
- **invite-extensions:** Tell a module reclaiming its key from a conflict ([#103](https://github.com/AntelopeJS/dms/pull/103))
- **shortcuts:** Register every module's shortcut registry, not only dms-ui's ([#107](https://github.com/AntelopeJS/dms/pull/107))
- **skills:** Scope dms-dev stop/restart to the project and support macOS ([#108](https://github.com/AntelopeJS/dms/pull/108))
- **realtime:** End SSE streams on stop and reconnect user streams on EOF ([#109](https://github.com/AntelopeJS/dms/pull/109))
- **page:** Prepare page-extension components as the extending module ([#110](https://github.com/AntelopeJS/dms/pull/110))

### 📖 Documentation

- Drop the Nuxt-era nuxt.config.ts references ([#99](https://github.com/AntelopeJS/dms/pull/99))
- **quickstart:** Follow the template README instead of copying its setup ([#105](https://github.com/AntelopeJS/dms/pull/105))

### 🏡 Chore

- **release:** @antelopejs/dms v0.5.1 ([93888bf](https://github.com/AntelopeJS/dms/commit/93888bf))
- **data-types:** Release replaced data type classes on reload and fix the compare-types comment ([#102](https://github.com/AntelopeJS/dms/pull/102))
- **playground:** Open module source ranges ([#106](https://github.com/AntelopeJS/dms/pull/106))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.1...v0.3.2)

### 🚀 Enhancements

- **members:** Let a module disable the invite action with a reason ([#96](https://github.com/AntelopeJS/dms/pull/96))

### 🏡 Chore

- **release:** @antelopejs/dms v0.5.0 ([23d56e7](https://github.com/AntelopeJS/dms/commit/23d56e7))
- **lint:** Check @antelopejs/interface-* ranges ([#95](https://github.com/AntelopeJS/dms/pull/95))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.3.0...v0.3.1)

### 🩹 Fixes

- **hooks:** Release hook handlers and mutation listeners with the module that registered them ([#89](https://github.com/AntelopeJS/dms/pull/89))

### ❤️ Contributors

- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.3.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.8...v0.3.0)

### 🩹 Fixes

- **realtime:** ⚠️  Let core own the table-view realtime across DMS reloads ([#73](https://github.com/AntelopeJS/dms/pull/73))

#### ⚠️ Breaking Changes

- **realtime:** ⚠️  Let core own the table-view realtime across DMS reloads ([#73](https://github.com/AntelopeJS/dms/pull/73))

### ❤️ Contributors

- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.2.8

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.7...v0.2.8)

### 🚀 Enhancements

- **frontend-vue:** Declare the @antelopejs/dms-frontend releases the layer supports ([#79](https://github.com/AntelopeJS/dms/pull/79))
- **layout:** Let a page fill the height of the panel ([#80](https://github.com/AntelopeJS/dms/pull/80))

### 📖 Documentation

- **saas-mode:** Select a published @antelopejs/dms-saas version ([#69](https://github.com/AntelopeJS/dms/pull/69))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.8 ([a63ee9c](https://github.com/AntelopeJS/dms/commit/a63ee9c))

### ❤️ Contributors

- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.2.7

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.6...v0.2.7)

### 🔥 Performance

- **db:** Mark cross-instance indexes and upgrade the MongoDB driver ([#85](https://github.com/AntelopeJS/dms/pull/85))

### 🩹 Fixes

- **dms-ui:** Let Escape close modals opened over a table or a tree ([#71](https://github.com/AntelopeJS/dms/pull/71))
- **db:** Normalize emails, guard email changes and stop storing refresh tokens in plaintext ([#78](https://github.com/AntelopeJS/dms/pull/78))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.7 ([dc41912](https://github.com/AntelopeJS/dms/commit/dc41912))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.6

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.5...v0.2.6)

### 🚀 Enhancements

- **interface-dms:** Export the password policy for modules ([#70](https://github.com/AntelopeJS/dms/pull/70))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.6 ([5c157dd](https://github.com/AntelopeJS/dms/commit/5c157dd))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.5

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.4...v0.2.5)

### 🚀 Enhancements

- **invites:** Edit extension fields of a pending invitation ([#58](https://github.com/AntelopeJS/dms/pull/58))
- **layout:** Add generic layout banners under the dashboard header ([#64](https://github.com/AntelopeJS/dms/pull/64))
- **quick-actions:** Let a quick action press a table button and inherit its permission ([#65](https://github.com/AntelopeJS/dms/pull/65))

### 🩹 Fixes

- **console:** Send render emails, keep breadcrumbs valid, honour hidden columns, add invite quick action ([#59](https://github.com/AntelopeJS/dms/pull/59))
- **notifications:** Keep the header bell from breaking pages of blocked workspaces ([#60](https://github.com/AntelopeJS/dms/pull/60))
- **dms:** Close the gaps found in the final verification ([#61](https://github.com/AntelopeJS/dms/pull/61))
- **invites:** Name the workspace and inviter in tenant invitations and keep the invitee's language ([#62](https://github.com/AntelopeJS/dms/pull/62))
- **dms:** Let dms-saas declare SaaS mode and draw nested donut charts ([#63](https://github.com/AntelopeJS/dms/pull/63))
- **chart:** Keep the loading skeleton of KPI and chart cards out of a paragraph ([#66](https://github.com/AntelopeJS/dms/pull/66))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.5 ([1b25337](https://github.com/AntelopeJS/dms/commit/1b25337))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.4

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.3...v0.2.4)

### 🩹 Fixes

- Generic DMS console bugs found in the staging audit ([#57](https://github.com/AntelopeJS/dms/pull/57))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.4 ([bc7c88d](https://github.com/AntelopeJS/dms/commit/bc7c88d))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.3

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.2...v0.2.3)

### 🚀 Enhancements

- **form:** Mark required fields and add a required legend ([#46](https://github.com/AntelopeJS/dms/pull/46))
- **settings:** Reach pending invites from the members page ([#47](https://github.com/AntelopeJS/dms/pull/47))
- **base:** Declare where a block's data comes from, and arrange the answer ([#15](https://github.com/AntelopeJS/dms/pull/15))

### 🩹 Fixes

- **playground:** Build the dms and the playground before starting ([ce1e7bd](https://github.com/AntelopeJS/dms/commit/ce1e7bd))
- **form:** Handle partial ranges and show range and multiple dates in the date picker ([b12efcf](https://github.com/AntelopeJS/dms/commit/b12efcf))
- **form:** Emit ISO strings for multiple dates in the calendar and date picker ([327ebc2](https://github.com/AntelopeJS/dms/commit/327ebc2))
- **layout:** Keep the current page in the breadcrumb when the URL has a query ([#53](https://github.com/AntelopeJS/dms/pull/53))
- **layout:** Keep the color-mode preference in a dms-color-mode cookie ([#56](https://github.com/AntelopeJS/dms/pull/56))

### 🏡 Chore

- **playground:** Add sibling pages whose slugs share a prefix ([#49](https://github.com/AntelopeJS/dms/pull/49))
- **release:** @antelopejs/dms v0.4.3 ([fc27d03](https://github.com/AntelopeJS/dms/commit/fc27d03))

### ❤️ Contributors

- Fabrice Cst <fabrice@altab.be>
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))
- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.1...v0.2.2)

### 🩹 Fixes

- **roles:** Show permissions whose parent id is not registered ([#44](https://github.com/AntelopeJS/dms/pull/44))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.1 ([36f5bde](https://github.com/AntelopeJS/dms/commit/36f5bde))
- **release:** @antelopejs/dms v0.4.2 ([2e415ae](https://github.com/AntelopeJS/dms/commit/2e415ae))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.1

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.2.0...v0.2.1)

### 🩹 Fixes

- **table-view:** Derive form route keys from the page permission id ([#43](https://github.com/AntelopeJS/dms/pull/43))

### 🏡 Chore

- **release:** @antelopejs/dms v0.4.0 ([d80807f](https://github.com/AntelopeJS/dms/commit/d80807f))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.0

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.1.0...v0.2.0)

### 🚀 Enhancements

- **table-view:** Name page-mode form routes after the table view ([#29](https://github.com/AntelopeJS/dms/pull/29))

### 🩹 Fixes

- **frontend:** Match sidebar search design ([#21](https://github.com/AntelopeJS/dms/pull/21))
- **ui:** Let Grid drop columns instead of overflowing its container ([#26](https://github.com/AntelopeJS/dms/pull/26))
- **realtime:** Publish a menu burst once when its trailing timer runs late ([#34](https://github.com/AntelopeJS/dms/pull/34))
- **table-view:** Resolve route param filter defaults against the table's page ([#35](https://github.com/AntelopeJS/dms/pull/35))
- **table-view:** Resolve page-mode form redirects against the form route ([#37](https://github.com/AntelopeJS/dms/pull/37))

### 💅 Refactors

- **frontend:** Import the SDK through #dms/frontend-module ([#20](https://github.com/AntelopeJS/dms/pull/20))
- **table-view:** Serialize the resolved form page URLs ([#28](https://github.com/AntelopeJS/dms/pull/28))
- **build:** Merge tsconfig.build.json into tsconfig.json ([#39](https://github.com/AntelopeJS/dms/pull/39))
- **package:** ⚠️  Drop moduleResolution node support and pack-based checks ([#41](https://github.com/AntelopeJS/dms/pull/41))

### 🏡 Chore

- **release:** @antelopejs/dms v0.3.3 ([940cb4e](https://github.com/AntelopeJS/dms/commit/940cb4e))
- **dms:** Drop the pages export and require interface-dms 0.1.0 ([#18](https://github.com/AntelopeJS/dms/pull/18))
- **release:** @antelopejs/dms v0.3.4 ([9cf98e7](https://github.com/AntelopeJS/dms/commit/9cf98e7))
- Align community files with the organization defaults ([#19](https://github.com/AntelopeJS/dms/pull/19))
- **release:** @antelopejs/dms v0.3.5 ([2b8a641](https://github.com/AntelopeJS/dms/commit/2b8a641))
- Migrate dms frontend commands to ajs plugin ([#22](https://github.com/AntelopeJS/dms/pull/22))
- **release:** @antelopejs/dms v0.3.6 ([89afebe](https://github.com/AntelopeJS/dms/commit/89afebe))
- Make playground orb setup reliable ([#23](https://github.com/AntelopeJS/dms/pull/23))
- **playground:** Use dms frontend 0.2.1 ([#24](https://github.com/AntelopeJS/dms/pull/24))
- **release:** @antelopejs/dms v0.3.7 ([312c7a7](https://github.com/AntelopeJS/dms/commit/312c7a7))
- **agents:** Install Node 24 in setup script ([#27](https://github.com/AntelopeJS/dms/pull/27))
- **playground:** Derive api URLs from config variables ([#31](https://github.com/AntelopeJS/dms/pull/31))
- **release:** @antelopejs/dms v0.3.8 ([f699953](https://github.com/AntelopeJS/dms/commit/f699953))

### 🤖 CI

- Run the integration suite in CI ([#36](https://github.com/AntelopeJS/dms/pull/36))
- **release:** Release next from a dedicated branch and restore requireCommits ([#38](https://github.com/AntelopeJS/dms/pull/38))
- **release:** Reference the shared release workflows through v1 ([#40](https://github.com/AntelopeJS/dms/pull/40))

#### ⚠️ Breaking Changes

- **package:** ⚠️  Drop moduleResolution node support and pack-based checks ([#41](https://github.com/AntelopeJS/dms/pull/41))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.0

[compare changes](https://github.com/AntelopeJS/dms/compare/v0.3.2...v0.1.0)

### 🚀 Enhancements

- ⚠️  Extend another module's page by its id ([#17](https://github.com/AntelopeJS/dms/pull/17))

#### ⚠️ Breaking Changes

- ⚠️  Extend another module's page by its id ([#17](https://github.com/AntelopeJS/dms/pull/17))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.0.4

[compare changes](https://github.com/AntelopeJS/dms/compare/v0.3.1...v0.0.4)

### 🚀 Enhancements

- Let backend modules declare the endpoints /auth/establish may open a session from ([#16](https://github.com/AntelopeJS/dms/pull/16))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.0.3

[compare changes](https://github.com/AntelopeJS/dms/compare/v0.2.1...v0.0.3)

## v0.0.2

[compare changes](https://github.com/AntelopeJS/dms/compare/interface-v0.0.1...v0.0.2)

### 📖 Documentation

- Use the DMS_API_BASE_URL and DMS_CLIENT_BASE_URL names ([#2](https://github.com/AntelopeJS/dms/pull/2))

### 🏡 Chore

- Regenerate lockfiles against the published DMS packages ([#1](https://github.com/AntelopeJS/dms/pull/1))
- **release:** Skip the npm auth pre-flight for trusted publishing ([#3](https://github.com/AntelopeJS/dms/pull/3))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

