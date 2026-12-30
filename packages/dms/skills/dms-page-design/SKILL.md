---
name: dms-page-design
description: Holds the UI rules of every page an agent designs, mocks up or builds (copy, banners, badges and their colours, buttons, custom parts), and designs AntelopeJS DMS pages that show data. Use when writing or reviewing a page's texts, badges, banners or buttons, when building or changing an analytics, stats or dashboard page or a table page, choosing a chart or a KPI for some data, picking a page's period, naming a page and its icon, grouping an app's pages into menu sections, giving a list its details view and forms, linking pages together, or deciding how a table displays (badges, prices, relation labels, status tabs, saved views, kanban, cards, footer totals, KPI cards above the table), or when the user asks to change a colour, font, corner radius, spacing or shadow on a page.
---

# Designing data pages

A data page answers the questions its owner asks about the data. Each block answers one
question, and its title says which ("Revenue per month", "Top 10 countries by revenue").
Build every page from the questions, the shapes below and the checks at the end, in that
order, so that two runs over the same data produce the same page.

This skill decides **what** to build; `dms-best-practices` still holds. The tools and their
arguments are in `dms-builder-mcp`, the code in `dms-pages`.

## Pick the path

- **The builder MCP answers** (`builder_catalog` is among your tools, see `dms-builder-mcp`
  _Detect what the project has_): every step below applies as written.
- **No builder MCP**: the shapes, layout, period, names and table features below still decide
  the page. Write it with `dms-pages`: a query becomes a route on the page
  (`pageRoutePath`), the period arrives as the request's `from` and `to`, and the table
  features are `TableView` options. There is no preview call: before you write a block, call
  its route for the default period and check only whether it answers no rows, zeros or an
  error, as _Build a page in one call_ checks a preview's status. Open each page in the browser at the end.

## UI rules

Every page you design, mock up or build follows these rules, a data page or not, its custom
parts included. They hold for the pages of the app, never for the Studio's own screens.
`mockup_verify` warns on the ones a program can tell, each warning with its place and its fix.

**Text**

- Give each page one brief description, a sentence on what it holds or answers. Never explain
  the whole page.
- Show a banner only when it blocks the work or asks for a decision.
- A help text is one short sentence. Put a rule that is useful but secondary in a tooltip
  where the block or component has one.
- Show each fact once per page: a table repeats no figure its KPI cards show, and a record's
  head repeats none of its fields.
- Use the words the customer uses, with one term per concept on every screen ("Delete" on
  every page, never "Remove" on one), and no technical jargon.
- Every text is in the project's language, in one register, plain and literal: no slogan, no
  cute heading, and no title, label or row that reads "Demo", "example" or "test".
- A button names its exact action: "Create invoice", never "Submit".
- Never join words with a separator character ("Paid · Card", "Web | Store"): write a phrase,
  or give each value its own field, column or badge.
- In a request, a rule or a notice, name a role ("Ask a manager"), never a person. A person's
  name stays only for a fact: who did it, who is signed in, who it is assigned to.

**Information to keep**

- Keep the dashboard's counters: they are the stats people watch.
- Keep every piece of information people need to work, such as the reference, brand, stock and
  discount of a sale line. Improve how it reads instead of removing it.

**Colour and badges**

- Give every state a coloured badge, the normal case included, with one meaning on every page:
  green (`success`) done, orange (`warning`) waiting, red (`error`) a problem, blue (`info`) in
  progress, grey (`neutral`) neutral or closed. A badge shows its label beside its colour.
- Show a time, a quantity or a selected option (a size, a channel, a type picked from a list)
  as plain text, never as a badge.
- Use the design system's colours only, a tone, a token or a public variable as _Design
  values_ says, never a hard-coded one.
- In a custom part (a sketch, a `Composition`, a custom block): no coloured left border, and no
  sparkles icon.
- Gradients are allowed, through the design system (a chart's `seriesFill`, the button's
  `primaryFill`, `--dms-accent-gradient`).

**Actions and consistency**

- One filled primary button per screen, for its main action. Every other button is outline,
  soft or neutral.
- Use a DMS block, or a composition of them, before you draw a custom part, as
  **dms-best-practices** _Before any custom block_ says.
- Apply each change to every sibling page: the pages of the same kind in the same app (the
  other lists, the other details pages) get it too.

## Design values

A colour, font, corner radius or shadow the user asks for is a token of the design system in
use (`design/` for `default`, `design-systems/<name>/` for another), with or without a mockup.
A look or style wish (a whole look, round buttons, a floating sidebar, a solid active item, thicker
borders, hatched chart series) goes to the design system too, as an atom setting or a token, and
a whole look starts from a preset (`clean`, `editorial`, `brutalist`, `pastel`, `terminal` or `glass`).
Change it with the `design_*` tools as `dms-builder-mcp` _Design system_ says, or in that
folder as `dms-pages` _Design values_ says when the builder MCP does not answer. Spacing has no token: the space between blocks is the
`gap` of a `Grid` or the `spacing` of an `HStack` or `VStack`, each a CSS length such as
`"1.5rem"`. When neither a token nor a block
option holds the value asked for, tell the user the design system has none. Never write any of
these values as a class, in the frontend layer's `app.config.ts` or in a stylesheet. A tone a block option names (a badge's `success`, a date's `pastTone`) picks a
theme colour and stays a block option, as _Tables_ says.

## Pick the block from the data's shape

| The data                                                                             | Block                                                          | Query                                                                                                                                            |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A measure or a row count over time                                                   | `ChartCard` around `ChartArea`, full width                     | `series`, `groupBy` the time axis, `bucket`, `response: "card"`                                                                                  |
| A second series over time (orders beside revenue)                                    | `ChartCard` around `ChartColumn` or `ChartLine`                | as above                                                                                                                                         |
| A column with 2 to 6 values (status, segment, media type)                            | `ChartCard` around `ChartDonut`, with `showSeriesLegend: true` | `series`, `groupBy` the column, `response: "card"`                                                                                               |
| A column with 7 or more values, a top N                                              | A bare `ChartBar`, or a `TopListCard` with `showBar`           | `series`, `orderBy: "measure"`, `direction: "desc"`, `limit: 10`; `response: "card"` for the chart, `"items"` for the list                       |
| One figure with its trend (revenue, orders, customers)                               | `KpiCard` with `showSparkline`                                 | `series` by the time axis (never `count` or `aggregate`, which answer no previous period and no sparkline), `response: "value"`, `compare: true` |
| A share or a rate (utilisation rate, conversion rate: one count or sum over another) | `KpiCard` with `valueFormat: "percent"`                        | `ratio` with `numerator` and `denominator` (each `{ op: "count" \| "sum", field?, where? }`), `response: "value"`, `compare: true` for a delta   |
| Numbers used as categories (a rating 1 to 5, a year)                                 | `ChartCard` around `ChartColumn` with `xaxisType: "category"`  | `series`, `groupBy` the column                                                                                                                   |
| A status column on a table                                                           | Tabs on the `TableView`, plus a donut on the analytics page    | see _Tables_                                                                                                                                     |

- Put a chart in a `ChartCard`: it adds the headline figure. Through the builder its `chart` is a
  nested block value, `{ "$block": { "type": "ChartArea", "config": {} } }`. Vertical bars are
  a `ChartColumn`. A `ChartBar` draws horizontal bars and stays bare: inside a card its
  category labels read `NaN`.
- The `response` must match the block: `card` for a `ChartCard` or a bare chart, `value` for a
  `KpiCard`, `items` for a `TopListCard`. Any other pairing draws nothing.
- A share or a rate is never one of its two counts ("Utilisation rate" is not "Bikes rented"): build it on the `ratio` template, for example `numerator: { op: "count", where: [{ field: "status", op: "eq", value: "rented" }] }`, `denominator: { op: "count" }`, with `valueFormat: "percent"` on the card. `ratio` answers in percent (25 for a quarter), and a zero denominator shows the card's empty state.
- A page that compares periods shows the comparison on every KPI card and top list: each of
  their queries takes `compare: true`. A chart over time never compares, and its query takes
  no `compare`: the previous period's buckets are other categories, so they draw beside the
  period instead of under it.
- Sum a measure that adds up (a total, a quantity). Count rows for everything else. Never sum
  a unit price or a rate.
- Format money with `valueFormat: "currency"` and a `currencyCode` only when the schema names
  its currency (a code in a column's comment or name, such as `total_usd`) or the integrator does. A
  `currency` column says the rows carry a currency, never which one: ask the integrator. Otherwise use `valueFormat: "number"`: the default
  currency is the euro, and a wrong symbol is worse than none.
- A `currency` card reads its figures in minor units (4821000 is €48,210), so a sum over a price
  column stored in minor units feeds it as it comes. Over a column of decimal amounts, give the
  card `unit: "major"`, the unit its price column states.
- Grouping by a foreign key shows ids. Group by the relation's own columns only; a breakdown by
  a related entity's name goes under _Not possible yet_ in your report.

## The analytics dashboard

An app over an external database always has an analytics dashboard, asked for or not: every
plan, mockup and build over that data proposes and builds it.

- It holds `KpiCard`s and charts over real aggregates of the relations: sums of their measures
  and row counts, over their time axis and their category columns. A build reads each one
  through a query on a mapped relation, never a `static*` value; a mockup's fixtures stand for
  those queries.
- It is laid out as _Lay out an analytics page_ says and sits first in the menu (`order: 0`),
  outside every section.
- An app of 3 or more sections may also give each section a dashboard of its own, first in
  that section.

An app over a database is not done without that dashboard, or with one whose figures are not
aggregates of the data.

## Lay out an analytics page

Add the blocks in this order. Every analytics page has items 1 to 4.

1. A `PageToolbar` holding a `PeriodSelector`, first on the page (see _Period_).
2. One `GridRow` of 4 `KpiCard`s (3 when the data has only 3 useful figures), each bound to
   the period.
3. The main series over time, a full-width `ChartCard`.
4. A `GridRow` of two breakdowns: a bare `ChartBar` for the largest category column, and a
   `ChartDonut` or a `ChartColumn` for another column or a second measure over time.
5. A `TopListCard` for a second category column, when one exists.

Use at least 3 different chart kinds on the page when the data has the shapes for them. The
chart kinds are `ChartArea`, `ChartLine`, `ChartColumn`, `ChartBar` and `ChartDonut`; KPI cards
and top lists are not chart kinds. Use a second kind before you repeat one. A page of KPI cards
alone is never done.

Leave no hole in the grid. A `Grid` has as many columns as its widest row, the row whose
children's spans (`colSpan`, 1 when unset) add up to the most, so every `GridRow` fills them:
its spans add up to that count, and each block takes its `colSpan` share of the row (equal widths only when the spans are equal). A row of two
`colSpan: 2` blocks above a row of three plain blocks makes 4 columns, not 3, and the second
row leaves a hole. Give every `KpiCard` a detail line, its
`description` saying what the figure counts ("Paid orders, refunds excluded"), which also
takes the comparison label's place. A card without one loses that line when the reader picks
"No comparison", and the cards of the row no longer match in height.

Every card binds the page's period: `periodScope: "page"` on the block, and on its query
`where` filters on the time axis bound to the request,
`{ "field": "<time axis>", "op": "ge", "value": { "$param": { "name": "from" } } }` and
`"le"` with `"to"`. A block that ignores the period (a relation with no time axis, open tasks,
the stock today) leaves a page with a `PeriodSelector` and goes to the top of its list page: a
figure as _KPI cards above the table_ says, a chart with the same `placement: { "before": "table" }`.

## Period

You never read the data's dates: the analysis and the profiles give a time axis, never its
first or last date. Set the selector to fixed presets, counted from today: `defaultPreset`
`last-90-days` and `defaultComparison` `previous-period`. The selector offers a custom range and
the comparison with the previous period by default. Leave `all` out of `presets`: it sends no
`from` or `to`, and every bound query fails without them.

When the preview marks every bound block `empty` over the default window, the data may stop
earlier: preview again with `last-year` as the default, compared with `none`. When that is
empty too, bind nothing to a period, leave the selector out, and say so in your report. A
period the user names wins over both.

Pick the bucket so the default window holds 8 to 31 points: `day` up to 31 days, `week` up to
about 7 months (a 90-day window is 13 weeks), `month` beyond. A time chart with fewer than 8 points reads as a curve with no story. An axis
chart (area, line, column, bar) over time takes `xaxisType: "category"`: a bucketed series
answers its periods as labels. Use `"datetime"` only for a route you wrote yourself that
answers timestamps, and in a mockup, where vertical bars by week or date (revenue per week) are a `ChartColumn` with `xaxisType: "datetime"` and `xAxis.datetimeFormat` (`dd MMM`). Put `valueFormat` and `currencyCode` on the wrapping `ChartCard`, never on the chart, which ignores them. A `ChartBar` draws horizontal bars, forces a category axis and stays bare, so none of this applies to it. A donut or pie takes no axis option.

## Name every page

Every page you create or map gets a title, an icon and a description; a raw relation name is
never a title.

- **Title**: what the owner calls the content, in their words and plural for lists ("Support
  tickets", not "support_ticket"; "Sales", not "orders stats"). Drop technical prefixes and
  suffixes (`tbl_`, `_v2`). An analytics page is named for the area it covers ("Sales",
  "Customers", "Overview"). Two pages never share a title: when a table page is already
  "Customers", its analytics page is "Customer insights".
- **Icon**: a Phosphor icon, `i-ph-<name>`, that a reader links to the content at a glance
  (`i-ph-users` for people, `i-ph-package` for goods, `i-ph-receipt` for invoices,
  `i-ph-chart-line-up` for an analytics page). Two pages in one menu never share an icon.
- **Description**: written as _UI rules_ says, from the data ("Every order with its payment
  and shipping status").
- **Order**: the main analytics page first (`order: 0`), then the most used lists. Keep a
  table page's order at 100 or more unless it must sit among the dashboards. The main
  analytics page is also the dashboard's home: the `homepage` config key of `@antelopejs/dms`
  holds its path, written with `builder_configure_project` (`ConfigureModule`), or in
  `antelope.config.ts` without the builder MCP.

Set them with `builder_create_page` on new pages, per resource in `builder_map_resources`
(`title`, `icon`, `description`, `order`), or with `builder_configure_page` afterwards.

## Group pages into sections

An app of 6 or more pages is grouped into 2 to 5 **sections** by job, each titled in the
owner's words with an icon of its own: Sales (Orders, Payments, Coupons), Catalog (Products,
Categories), Customers (Customers, Reviews, Support tickets). Each section holds 2 to 6 pages;
a page with no partner joins the nearest section. The main dashboard sits on top, outside every
section: it stays in the category it is created in. A section's own dashboard (_The analytics
dashboard_) sits first in its section. An app of fewer pages has no sections. You decide the sections; the user edits them.
A page that belongs in a section the project has already goes there: in a mockup, a section of
that exact title, which the viewer draws as the app's own.
A step handled from a record (sending a quote, approving an expense) gets no section and no
page in the menu: its actions sit on the record. A table of records in its own right stays a
page.

A section is a menu category: `builder_create_category` (`name`, `displayName`, `icon`,
`order`, `module`, and `section: true` for a sidebar section, a `RootCategory`) answers its `ref`, which `builder_create_page` takes as `category`,
`builder_map_resources` per resource as `category` (create the section first, in the tables'
`module`), and `builder_configure_page` in `{ "category": "<ref>" }` to move a page there.

Business settings (what the business decides: the company's details, numbering, taxes, payment
terms, document defaults) go in a settings section of the app's menu, pinned at the bottom of
the sidebar, whatever the app's size. Title it in the owner's words, give it one page per
subject, and put the audit log last when the app has one. Its id is never `settings`,
`pages` or `modules`, which are reserved. Create it with `builder_create_category`
(`section: true`, `placement: "footer"`). The technical settings (members, roles,
notifications, integrations, API keys, billing) stay in the DMS's own Settings, and a technical
setting the project adds joins them in its section: `accountSettingsCategory` for the user's
own, `workspaceSettingsCategory` for the team's, `settingsCategory` when neither fits. A
setting that belongs on a real settings page (a field of the user's profile) extends that page.

## Tables

A table page is a working tool: the reader finds a row, sees its state, and acts. Read the
relation's columns with `builder_resource_structure` (and the proposal's profiles when there
is one), then give the table every feature its data supports, and none it does not. Each
rule below names the shape that earns the feature; decide from the columns' types, traits and
distinct counts, never from the relation's name. You never read a row's values: a value you
name comes from the schema, as a native enum's label.

**Caption.** Every table has a caption, the title above its rows: its page's title for the
page's main table, the question it answers otherwise ("Orders awaiting shipment").

**Columns.** A primary key gets no display and is never a row's label. A boolean keeps its
default display (no badge). A column that a view filters on, a tab splits on, or a footer
`where` reads must be `filterable` in the mapping; one that a view sorts on or the grouped
display groups by, `sortable`.
Keep the Builder's proposed displays unless the column's meaning says otherwise:
a column of states (a status, a stage, a priority, under about 12 values) shows coloured
badges, toned as _UI rules_ says. Leave its `display` out: the Builder proposes the badge, its
items and their tones itself. Send a badge only over a native enum, one item per label the
schema declares, one tone per label. A column whose states you define (a new entity, a mockup)
keeps them few. A selected option (a type, a channel) and free text (a subject, a note, a name)
never show badges, even with few distinct values: send `"display": null` on such a column when
the Builder proposed one. A money column shows a price only in a known currency: a price with no `currency` draws euros.
Leave its `display` out when the price the Builder proposes carries a `currency`. When it
carries none, or the Builder left the column plain, send
`{ "kind": "price", "currency": "<code>" }` with a code the schema or the integrator names;
with none, send `"display": null`, which leaves it a number. A price stores whole minor units
(`"unit": "minor"`, 1234 is €12.34) or decimal amounts (`"major"`). The Builder writes `minor`
for a column the database declares an integer and `major` otherwise: add `"unit"` to the
display only when the schema or the integrator says otherwise, such as cents in a `numeric`
column. A relation
column (a `customer_id`, an `order_id`) is titled by its target ("Customer") and shows the
target's label, never the raw number: map the target relation with a label first, then send
the relation column as a relation. Raw id columns stay off the list. A `display` you do send, and the relation's `tabs`, go in `builder_map_resources`.
A cell display (`mono`, `two_line`, `identity`, `progress`...), `group`, `isVisible`, `size` and `cellWrap` go in the same `fields`, else `builder_configure_field`: no code needed, MCP mode included.

**Rows at a glance.** The list keeps the columns a reader scans to pick a row; a field read only
once the row is open (a note, a secondary contact) stays in the record.

- A list of people or companies whose relation has a photo or logo column leads with an
  `identity` cell: the photo or logo (`avatarField`) beside the name. A company's logo takes
  `avatarFrame: "square"`, drawn whole in a rounded tile; a person's photo keeps the round
  crop.
- A due date shows in its own column as a `relative_date` display with `style: "day"`,
  `pastTone: "error"` (red once it has passed) and `soonTone: "warning"` with `soonWithinMs` for a
  date coming due.
- A history or a log shows each entry's date and time, never the date alone.
- A column whose text the cell cuts (a description, a comment) opens in full in an expandable
  row: `expandable: { fields: [{ key: "<column>", fullWidth: true }] }` shows it under the row,
  wrapped, line breaks kept. A column shown only there takes `isVisible: false`.

**Tabs.** A single-choice column with 2 to 6 values that splits the rows into states people
work through (a status, a stage) gives tabs when the column is drawn as a badge, by the
Builder or over a native enum: send `tabs: { "column": "<column>" }`, and the table draws
"All", then one tab per item of the column's badge. You name no value. When the mapping answers
`display_dropped` for that column, the table has no tabs: say so in your report. One tab
column per table.

**Saved views** (`views`). Add 2 to 4 views when a recurring question is a fixed filter on the
table: recent rows (a date `greater_than` `{{now-7d}}` or `{{now-30d}}`), rows assigned to the
reader (an owner column equal to `{{user.id}}`), rows waiting for action (a native enum label
that means "to do"), and outliers worth a look as a sort, with no threshold (the lowest stock
first, the highest amount first). Each view has a short label that states the question
("Awaiting shipment", "This week", "Low stock"), a sort that puts the first row to handle on
top, and `count: true` when the number itself matters. Keep views and tabs from repeating each
other: views for questions that cross columns or dates, tabs for the plain split by state.

**Display modes.** Offer another display when the data reads better that way. A **status
list** is a table whose single-choice status or stage column, drawn as a badge (by the Builder
or over a native enum), describes a flow rows move through, with 3 to 7 values and rows handled
one by one (tickets, tasks, deliveries, applications). A column that only classifies (a
country, a category) makes no status list. The default display (`defaultDisplay`) is
`grouped` for a status list, the cards for a catalogue whose rows carry an image, and the
table otherwise:

- **Grouped** (`grouped`, `tableOptions.grouped.groupBy` through the builder). A status list
  groups by its status column in lifecycle order, the order of the badge's items:
  `grouped: { groupByField: "<column>", order: "items" }`. `"items"` needs a single-choice
  `select` column; on another type, list the values in that order
  (`order: ["new", "open", "done"]`). `builder_configure_table_view` and
  `builder_map_resources` take `grouped.order` (`"items"`, or 1 to 50 values; `null` removes
  it). Rows read by day or week (a log, bookings, events)
  group by the main date column with `by: "day"` or `"week"`, and take no `order`.
- **Kanban** (`kanban.groupBy`) on a status list whose rows people move from state to state by
  dragging, so only on a table that edits that column: the board drags only when the table's
  `edit` action is on.
- **Cards** (`cards.fields`) when each row is an entity people recognise by a few fields
  rather than compare across many columns (a product, a person, a place): 3 to 5 fields, the
  label first, then the badge and the key figure.

**Footer totals** (`footer.summary`). When the table has an additive money or quantity column,
show its `sum`, and a `count` of rows; add a `count` with a `where` on a native enum label when
that number is what the reader checks ("Refunded"). Leave out a total a KPI card above the
table already shows. Never sum a unit price, a rate or a score.
A price column's sum adds its stored integers and reads like its cells: give it no `format`.

**Row actions.** Details, edit and a download show as icons in the row by default. A download is a custom action (`rowActions.custom`) with a `download`
target, `{ type: "download", url, filename? }`. Every other action sits in the row's ⋯ menu.
An icon shows only where it acts: a `rule` the row fails hides it (leave `disabledReason`
out), and a custom action's `permission` hides it from a reader whose role lacks it. The
action's route checks that permission too. Write them with `builder_configure_block` on the
table, or in the page class.

**KPI cards above the table.** When the relation has a measure or a state worth tracking (an
amount, rows waiting, a share of a status, the last two over a native enum label), put a
`GridRow` of `KpiCard`s above the `TableView`, as many as _Lay out an analytics page_ gives,
each with its detail line and answering one question the table's reader asks ("Revenue this month",
"Awaiting shipment", "Refund rate"), with the series and `compare` rules above. A lookup list
(a reference table, tags, settings) gets none. A card's change figure (`delta`, `previousValue`) shows only on a page with a `PeriodSelector`: on a table page without one the card shows no change figure; add a `PeriodSelector` only when the user wants change figures.

Set displays, views and footer per resource as `tableOptions` in `builder_map_resources`, or on
an existing page with `builder_configure_table_view`. Through `builder_configure_table_view`
a refused choice comes back as `invalid_config` with the setting it names (for an enum value, the allowed ones: take the closest yourself and mention it in your reply, as **dms-builder-mcp** _Errors_ says): fix that one and
send again. Through `builder_map_resources` it comes back as a `page_not_written` warning.

## Records, forms and links

An app clicks through: from a figure to its rows, from a row to its record, and back.

- **A record needs a details view.** A list whose records the reader acts on (opens, edits,
  approves, follows up) gets one; a lookup list (tags, settings, reference data) gets none.
- **Pick each table's details view and its add and edit forms.** When the user named none,
  pick the most usable one per table from the tables below, and state each choice in your plan
  or summary ("Customers: details, add and edit in a right drawer"). A mockup shows
  it, so the user can change it. The real `TableView` opens its forms in a modal by default:
  set the container with `builder_configure_block` on the table or in the page class only
  when the chosen one is not the modal.

  | Details view                                                | When                                            |
  | ----------------------------------------------------------- | ----------------------------------------------- |
  | `{ "type": "modal" }`, `size` `sm` to `full` (default `xl`) | about 8 fields or fewer, a quick look           |
  | `{ "type": "drawer", "direction": "right" }`                | reading a row while the list stays in view      |
  | `{ "type": "drawer" }` (`direction: "bottom"`, the default) | wide content, such as line items or a sub-table |
  | `{ "type": "page" }`, a generated page                      | a long record, or one people share by link      |

  | Add and edit forms                           | When                    |
  | -------------------------------------------- | ----------------------- |
  | `{ "type": "modal" }`                        | up to about 6 fields    |
  | `{ "type": "drawer", "direction": "right" }` | 7 to 15 fields          |
  | `{ "type": "page" }`, a generated page       | long or sectioned forms |

  One table has one `formContainer`: when its details view and its forms point at different
  containers, take the one for the forms when people edit rows, else the one for the details.

- **Group the fields.** Related fields (contact, address, billing) share a group. A generated
  form groups the columns `@ColumnGroup(id, config)` and `@Column({ group })` declare; a mockup
  writes a column's `group` and the table's `columnGroups`. A `ResourceForm` or a `Form` takes
  `sections` (`{ id, label, description?, icon?, fields }`) with `sectionNav` `side`, `jump` or
  `none`, and field groups `{ id, label?, fields }` inside them.
- **A custom details page is the user's call.** A details page of blocks, such as a `StatGroup`
  or `KpiCard`s above a `ResourceForm` in `mode: "view"`, or the record's related lists, is
  never chosen unasked. When it would clearly help, suggest it in one sentence ("a details page
  could show the order's KPIs above the record, want it?") and build it only on a yes: a
  sub-page of the list, left out of the menu, that opens on a click on its row, built as
  **dms-best-practices** _Custom pages are blocks_ says. Its head shows only what the blocks
  below do not.
- **A many-to-many links from both sides**, with the same verb and labels on each. The side
  people edit it from holds the `multiple` relation
  (`RelationType({ multiple: true, dataApiController: <Controller> })`). The other side lists
  the linked rows on its record, and its Link button opens a `modal` target
  (`{ type: "modal", component }`) holding a `Form` with the same picker, which a route of the
  page saves onto the first side's relation.
- **A person decides what follows a record.** When a human decides whether a record leads to
  the next one (a quote accepted, a delivery done), the record carries an action that creates
  it, and no code creates it on its own. A document born from another (an invoice from a
  quote) opens as a create form filled from its source, which the user edits before saving: a
  `Form` with `kind: "create"` and `submitUrlMethod` POST, its `fetchUrl` answering the values
  the source gives.
- **Turn on only the actions the reader takes.** A connected database's table writes only on a
  `read-write` connection, as **dms-external-database** _Connection access_ says. On one,
  propose each table's write actions from its `writes` and its shape, and the integrator
  confirms them in the plan:
  - **Transactions are never erased.** Sales, orders and their lines, invoices, credit notes,
    refunds, stock movements: no delete and no archive, whatever `writes` allows. Add and edit
    where `writes` allows them and the reader records them by hand (an order's status, a
    note).
  - **Logs stay read-only.** Payments, log, event, history and audit tables: no write action.
  - **Entities and lookups** (customers, products, categories, tags) get add and edit where
    `writes.insert` and `writes.update` allow them.
  - **Delete only a row nothing depends on**: where `writes.delete` allows it and no other
    table references this one through a foreign key (an incoming relation in the analysis or
    in `database_describe`). A referenced table gets no delete; it gets the archive below
    when it has an archive column, and neither otherwise.
  - An action `writes` forbids is not proposed; the plan says which and why, and why a table
    gets no delete or archive.
- **Archive in place of delete** when records must not be erased but may leave the lists
  (people, products, a referenced lookup), never on a transaction:
  `archiveMode: true` on the `TableView` gives Archive and Restore: archive, edit and duplicate
  on active rows, restore and delete on archived ones, behind a _Show archived_ toggle. The
  archive field is `isArchived` (`@ArchiveField` in code). Only on a table that writes rows, so
  over a connected database only on `read-write`, and only where the table has an archive
  column (`archived`, `is_archived`, `archived_at`). A table with none gets no archive.
- **Link pages together.** Every summary links to what it summarises: a KPI or a card to the
  table it counts, a dashboard tile to its page, a detail page back to its list, a toolbar
  button to the page it opens. `KpiCard` takes no link: a figure that links is a `StatGroup`
  cell (`to`), or sits in a `Card` whose head action (`actions: [{ label, to }]`) opens the
  table. A figure with no period links to the view or tab it counts (`?<tableId>.view=<id>`,
  `?<tableId>.tab=<id>`) and counts with that filter, so it equals the list's row count.

A mockup writes these as [SPEC.md](../dms-mockup/SPEC.md) _Links and sub-pages_, _Table
forms_ and _Archive mode_ say.

## Build a page in one call, and check it first

Build every page, or every set of blocks added to a page, with one `builder_compose_page` call:
the blocks as an ordered tree (containers carry `children`), each data block with its `query`
inline (same fields as `builder_add_query`). It writes everything at once and typechecks once.
Use the single-block tools only for a small fix afterwards.

1. Call it first with `"preview": true` and the default period's `from` and `to` as `args`.
   It writes nothing and answers each block's status: decide from that status, never from the
   figures a preview holds. Change or drop every block marked
   `empty`, `zero` or `error` (another measure; a block that should not
   follow the period moves to its list page, as _Lay out an analytics page_ says), then preview again. Never write a block over an empty answer.
2. Call it again without `preview` to write. A refusal lists every refused block by pointer:
   fix those and call again; nothing was written.
3. KPI cards above a table: `pageRef` of the table page, `placement: { "before": "table" }`,
   and the `GridRow` of `KpiCard`s as `blocks`. A later remap keeps them.
4. After the last page, check each page as `dms-builder-mcp` _Verify_ says, and fix any block
   that shows no data or an error.
5. Your report names every block that still shows no data, and why.

The page is done when every block has data in the default period, the page meets the
layout above, it has a title, an icon and a description, and each table uses every feature
its data supports.
