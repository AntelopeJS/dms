# Changelog

## v0.2.0

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.1.1...dms-design-v0.2.0)

### 🚀 Enhancements

- Serve interface-database 0.5, with the corrections of the review ([#2220](https://github.com/AntelopeJS/dms/pull/2220))

### 🩹 Fixes

- **design:** Fix the defects a review of the design system and its lint found ([#2085](https://github.com/AntelopeJS/dms/pull/2085))
- **playground:** Fix the defects a review of the playground and tools found ([#2084](https://github.com/AntelopeJS/dms/pull/2084))
- **dms-ui:** Keep what tables, forms, calendars and the studio save ([#2105](https://github.com/AntelopeJS/dms/pull/2105))
- **dms-design:** Describe public variables by their light step, and read a resolver document once ([#2206](https://github.com/AntelopeJS/dms/pull/2206))
- **dms-design:** Import motion tokens and number math, and refuse colours and lengths CSS refuses ([#2205](https://github.com/AntelopeJS/dms/pull/2205))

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

## v0.1.1

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.1.0...dms-design-v0.1.1)

### 🩹 Fixes

- **dms:** Hold a page's layout while Geist Mono loads ([#2011](https://github.com/AntelopeJS/dms/pull/2011))
- **dms:** Bound inputs and tighten checks on roles, invitations and sessions ([#2077](https://github.com/AntelopeJS/dms/pull/2077))

### 📖 Documentation

- **interface-dms:** Describe every public option in the source ([#2022](https://github.com/AntelopeJS/dms/pull/2022))

### 📦 Build

- **deps:** Require core 1.27 and dms-frontend 0.15 ([#2024](https://github.com/AntelopeJS/dms/pull/2024))

#### ⚠️ Breaking Changes

- **deps:** Require core 1.27 and dms-frontend 0.15 ([#2024](https://github.com/AntelopeJS/dms/pull/2024))

### ❤️ Contributors

- Antony Rizzitelli

## v0.1.0

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.0.5...dms-design-v0.1.0)

### 🔥 Performance

- **dms:** Draw canvases, tables and pages with less work ([#1950](https://github.com/AntelopeJS/dms/pull/1950))

### 🩹 Fixes

- **dms:** Hold a page's layout while Geist loads ([#1957](https://github.com/AntelopeJS/dms/pull/1957))

### 🏡 Chore

- **deps:** Make lint and docs pass under tooling-configs 0.12.0 ([#1952](https://github.com/AntelopeJS/dms/pull/1952))
- **deps:** Update dependency @antelopejs/tooling-configs to ~0.12.0 ([#1951](https://github.com/AntelopeJS/dms/pull/1951))

### ❤️ Contributors

- Antony Rizzitelli

## v0.0.5

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.0.4...dms-design-v0.0.5)

### 🩹 Fixes

- **deps:** Declare dms-design as workspace:^ (Wd1076079-20) ([#1928](https://github.com/AntelopeJS/dms/pull/1928))

### 📦 Build

- **deps:** Take tooling-configs 0.11.12 so agent shells use the .nvmrc Node ([#1923](https://github.com/AntelopeJS/dms/pull/1923))

### ❤️ Contributors

- Antony Rizzitelli

## v0.0.4

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.0.3...dms-design-v0.0.4)

### 💅 Refactors

- Map the Studio code in STUDIO.md and split its large files ([#1916](https://github.com/AntelopeJS/dms/pull/1916))

### 🏡 Chore

- **deps:** Update pnpm to v10.34.10 ([#1914](https://github.com/AntelopeJS/dms/pull/1914))

### ❤️ Contributors

- Antony Rizzitelli

## v0.0.3

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.0.2...dms-design-v0.0.3)

### 🚀 Enhancements

- Design systems that restyle shape, type, shell and charts, with… ([#1895](https://github.com/AntelopeJS/dms/pull/1895))

### 📦 Build

- **deps:** Require @antelopejs/tooling-configs 0.11.9 and run dependency:ranges with --registry ([#1846](https://github.com/AntelopeJS/dms/pull/1846))

### 🏡 Chore

- **deps:** Move tooling-configs to stable ~0.11.1 and unblock the bot PRs ([#1718](https://github.com/AntelopeJS/dms/pull/1718))
- **knip:** Check the Vue layer and the playground, and fail on findings ([#1731](https://github.com/AntelopeJS/dms/pull/1731))
- **deps:** Update node.js types ([#1803](https://github.com/AntelopeJS/dms/pull/1803))

### ✅ Tests

- **e2e:** Read the e2e performance limits from guardrails.budgets.json ([#1715](https://github.com/AntelopeJS/dms/pull/1715))

### ❤️ Contributors

- Antony Rizzitelli

## v0.0.2

[compare changes](https://github.com/AntelopeJS/dms/compare/dms-design-v0.0.1...dms-design-v0.0.2)

### 🚀 Enhancements

- **dms-ui:** Edit every logo slot, font default, radius and density from the design system panel ([#1676](https://github.com/AntelopeJS/dms/pull/1676))
- **dms-ui:** Rework the colour section of the Design system panel ([#1684](https://github.com/AntelopeJS/dms/pull/1684))

### ❤️ Contributors

- Antony Rizzitelli

## v0.0.1

### 🚀 Enhancements

- Promote work/2026-12-04-design-system-rollout-land-alessaloisio-63196624 to main ([#1531](https://github.com/AntelopeJS/dms/pull/1531))

### 🩹 Fixes

- **release:** Start dms-design and dms-eslint-plugin from 0.0.1-0 and move the harness to the published mongodb and api ([#1664](https://github.com/AntelopeJS/dms/pull/1664))

### ❤️ Contributors

- Antony Rizzitelli

