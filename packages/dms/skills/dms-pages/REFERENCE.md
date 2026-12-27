# dms-pages reference

Deep material for [SKILL.md](SKILL.md): the block catalog, patterns by topic, and the DataTypes
catalog. Live pages are in [LIVE.md](LIVE.md). A `docs/<path>` link is
`https://dms.antelopejs.com/docs/<path>`.

## Block catalog

Every block is a registered type (`ListBlockTypes()` from `@antelopejs/interface-dms/base/block-types`
lists them with their option schemas); `https://dms.antelopejs.com/docs/components/overview` names the page of each one.

| Group            | Blocks                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout           | `Grid` + `GridRow` (children must be rows; `{ colSpan }` child metadata; a `GridRow` inside a cell, e.g. in a `Section`, spreads its own children rather than the grid's columns), `HStack` / `VStack` / `Spacer`, `PageToolbar` (`pageToolbar()`), `Card` (slots `actions`, `footer`), `Tab` (`{ slot }` per child), `Guard`, `Placeholder` |
| Charts & widgets | `KpiCard`, `ChartCard` (wraps one chart), `TopListCard`, `PeriodSelector`, `LiveToggle`; charts `ChartLine`, `ChartArea`, `ChartRangeArea`, `ChartBar`, `ChartColumn`, `ChartScatter`, `ChartMixed`, `ChartRadar`, `ChartCandlestick`, `ChartDonut`, `ChartPie`, `ChartRadialBar`, `ChartHeatmap`                                            |
| Display          | `StatGroup`, `KeyValueList`, `NavCardGrid`, `EmptyState` (its `code` shows a snippet), `Banner`, `CodeBlock` (`code` + `language`, or `fetchUrl` answering `{ code, language? }`)                                                                                                                                                            |
| Lists & settings | `ActivityFeed`, `Meter`, `Section` + `FieldRow`                                                                                                                                                                                                                                                                                              |
| Data             | `Form`, `ResourceForm(controller, { mode: "new" \| "edit" \| "view" })` (from `/base/table-view`), `TableView(controller, options)`                                                                                                                                                                                                          |
| Escape hatch     | `CustomComponent(name)` (deep import from `@antelopejs/interface-dms/base/custom` — not in the barrel), always with `.meta()` — see **dms-best-practices**                                                                                                                                                                                   |

Nest with `.child("key", builder)`. Builders also carry a behavioral DSL — permissioned
`.action()`s and `.watch()` reactivity — see `docs/building/actions-and-reactivity`.

`Guard({ fetchUrl, field?, when?, fallback? })` wraps any blocks and shows one `EmptyState`
(`fallback`) in their place when the route says there is nothing: `when: "empty"` (default)
checks the value at `field` (absent / `null` / `false` / `0` / `""` / `[]`), `when: "notFound"`
a 404. The children show while loading and on any other failure; an `emptyState` in the
answer is laid over `fallback` — `https://dms.antelopejs.com/docs/components/layout-and-containers#guard`.
A block whose `fetchUrl` answers 404 shows its own "Not found" (no retry), the 404 body's
`message` / `emptyState` over it — `https://dms.antelopejs.com/docs/components/overview#not-found`.

A `TableView` scoped by the page URL takes `queryParamFilters: { status: { field: "status" } }`
(hidden filters read from `?status=`; `routeParamFilters` for slug params like `:id`). No
glue is needed around it: an active query filter shows the `filtered` empty state, and a
link changing its value sends the table back to page 1. A drawer or modal row action already
gets `navigation` (J / K, `index` / `total` in the order shown) —
`https://dms.antelopejs.com/docs/components/tables/row-drawers`.

A page's `headerActions` follow its URL: a target URL takes `{{params.X}}` / `{{query.X}}`
(`?workspace={{query.workspace}}`, a pair the page has no value for is dropped), a label's
translation takes the page's route and query parameters (`"Download {locale}.json"`), and an
`availability` reads `context.query` and the route parameters in `context.params` (`:id`),
asked again when either changes (a detail page hides "Edit" for a missing record) — no need to build
the header in Vue with `usePageHeaderActions` to carry the scope —
`https://dms.antelopejs.com/docs/building/page-layouts#buttons-that-follow-the-page-url`. An `availability`
answering `{ hidden: true }` leaves the button out for that query (`{ reason }` only
disables it): no Vue header to hide "Add key" on a read-only workspace. `order` on a
header button and `usePageHeaderActions(render, { order })` interleave served buttons with a
component's client-side ones (default `0`, served first on a tie: `order: -1` puts a Vue
"Export" before a served "Add key") — `https://dms.antelopejs.com/docs/building/page-layouts#header-actions`.

A button or row action (`customButtons`, `rowActions.custom`, a page's `headerActions`)
points at an `ActionTarget`. A detail or record panel (an inspector, a request, a run) is a
`drawer` target — never a `sidePanel`, and never your own drawer hosted in a
`CustomComponent`. It opens from the bottom; `direction: "right"` makes it a side sheet,
600px wide from `lg` (`size: "3xl"` opens it at a modal's width instead), which the user
resizes by its inner edge and which opens again at that size. On a row it takes the side
panel's row options: the DMS draws the row header once `rowTitle` (naming the row from its
fields) or `positionLabel` ("Request 4 of 50") is set (`rowHeader: true` with the defaults),
with previous / next next to close; J / K step in place, through every row the table lists
(the position counts them all, a step past the page loaded turns the page, a step goes to
the open row's neighbour by id so live rows never make it skip or revisit one, and a
deep-linked row past the page loaded is located in the table's result, in the order
the table shows, pinned rows leading their own page); `deepLink:
true` on the target keeps
`?record=`; `notFound: { title, description }` draws the 404 state (a `TableView.fromSource`
table reads a deep-linked row beyond its first page through `fetchRowUrl: "/api/x/{{row.id}}"`)
— never bridge the table's DOM to build one —
`https://dms.antelopejs.com/docs/components/tables/row-drawers#detail-drawer`.
A drawer a module opens itself through `useDrawer()` keeps the size the user gives it under
its `sizeKey`, by default its `containerId`, else its component's name — pass `sizeKey` only
when one component opens drawers that must not share a size, or when the component is
anonymous — `docs/extending-the-dashboard/ui-toolkit`. On a row of a list the module draws
itself, `rowHeader: { title, positionLabel, navigation }` draws the DMS's row header (position,
previous / next, J and K; `titleClass`, `titleBreakAfter`, `subtitle`, `subtitleClass` and
`component` / `componentOptions` under the position line shape it — never a header component of
the module's own); `patch({ componentOptions, componentKey, rowHeader })` steps it — never
import the layer's `RowHeader` component —
`docs/extending-the-dashboard/ui-toolkit#a-drawer-on-a-row-of-your-own`.
A drawer's body is a flex column: a body component with a growing root (`flex flex-1 flex-col`)
fills it and ends with `<DmsContainerFooter>` for its buttons — never measure the drawer nor use
`--dms-form-foot-*`; a code editor taking the height left (`DmsInputCode fill`, in a stacked
`DmsFieldRow fill`) — never count its lines from the drawer's size —
`docs/extending-the-dashboard/ui-toolkit#a-body-that-fills-the-drawer-and-its-footer`.
A `useDrawer()` body injects what the component calling `useDrawer()` (in its setup) provides —
never pass a context as a prop to provide it again in the body.
A `sidePanel` target (non-modal, docked on the right) still works, but is meant for global,
page-independent panels such as an assistant dock —
`https://dms.antelopejs.com/docs/components/tables/row-drawers#side-panel`.
A button downloading a file the user's session may read (`/api/...`) takes a `download`
target, `{ url, filename? }`, with the same `{{row.field}}` / `{{query.X}}` tokens — never a Vue
header button or an `api` target for it — `https://dms.antelopejs.com/docs/building/actions-and-reactivity#action-targets`.

A row that must stay on top of a table under any sort (a base language, a default
workspace) takes `pinnedRows: { field: "isBase", equals: true }` — never sort on the
server for it. A row action names its row with `{field}` braces in its `label`
(`"Translate {name}"`), and `rowActions.menuLabel` (`"Actions for {name}"`) names the
row's ⋯ button — `https://dms.antelopejs.com/docs/components/tables/columns-and-displays#pinned-rows`.

## Patterns by topic

### Data, URLs and refresh

- Every URL token is `{{<scope>.<key>}}`: `params` and `query` (the page URL, percent-encoded;
  nothing is fetched while one is unresolved), `row` (an action's row), `response` (a form's
  redirect). The same page tokens work in every URL and link option.
- `.watch(FormEvents.SUBMIT_SUCCESS, BlockFunctions.REFRESH_PAGE)` makes the page's data blocks
  (table views included) re-fetch after a form saves. To re-fetch only some, name them with
  `.refreshName("facts")` and pass `{ params: { blocks: "facts" } }`; a header button takes
  `refreshBlocks`.
- `periodScope` binds a card, chart, list block, `Meter` or `TableView.fromSource` to a
  `PeriodSelector`, which keeps its period in the page URL (`?<id>.period=`). Its selected
  comparison drives the cards: `KpiCard` names it ("vs previous year") and prints the route's
  `previousValue`; "No comparison" hides the change, the value
  compared against and the label on `KpiCard`, `ChartCard` and `TopListCard`.
- `realtimeTopic` re-fetches a chart, a `KpiCard`, list block, `Meter`, `Tab` badges or `TableView` on each
  `PublishMessage`. Publish tenant data with the tenant id (`{ tenantId }`): without it the message
  is global and refetches the page in every workspace. A `TableView` needs no option: the DMS
  publishes to every tenant for a table of the shared schema, and a platform (module) page receives
  every tenant's changes.

### Confirmations

- Every action that sends something, removes data or changes a role or a right takes a
  `confirm` dialog. Its texts name the row with `{field}` ("Remove {name}?").
- A dialog whose content is not on the row (the recipients and CC a send resolves, what a delete
  takes with it) is worded by a route: `confirm: { from: "<url>" }`, answering
  `serializeConfirmDialog({ title, description, params, impact, fields })`
  (`@antelopejs/interface-dms/base/table-view`). A send's dialog names the recipients, the CC and
  the channel.
- A send goes to exactly the recipients and CC its dialog showed. The dialog route answers them
  as the `defaultValue` of its `fields`, whose values reach the action's request (merged into an
  `api` target's `body`).
  The send route resolves the recipients again with the dialog route's own function, and
  refuses the send when they differ.

### Live pages

A monitoring page, `pageToolbar()`, `LiveToggle`, `liveHold` and pause: see [LIVE.md](LIVE.md).

### Texts

- A text naming values is a `ComposedText` — `{ key, params: { amount: { type: "money", value: 92200,
  currency: "EUR" } } }`, its `money` value in minor units (92200 is €922.00) — written by the
  browser in the reader's language. StatGroup /
  KeyValueList / Banner / NavCardGrid / ActivityFeed / Meter / TopListCard item texts, ActivityFeed
  `params` (typed `count` for plurals), tab badges and layout banners (`RegisterLayoutBanner({ resolve })`
  → `{ text, actions }`) take it. Never format text server-side.
- A workspace-wide state that must follow the user into `/modules` (billing past due, suspended
  workspace, maintenance) is a layout banner (`RegisterLayoutBanner`) with
  `scope: LayoutBannerScope.EVERYWHERE`.
- A route that must word a text reads the request's `x-content-language` header (the language on
  screen), never `users.language` (the profile's, for mails). A route that a form or a Kanban board
  calls gets `*` there: read `users.language` in that one.
- A status the backend computes (health, outage) is a `Banner({ fetchUrl })`: the route answers a
  `BannerContent` (its buttons may run `api` / modal / quick-action targets with `confirm`) or
  `null` for no banner.

### Blocks

- `StatGroup` details and `NavCardGrid` card titles take up to two lines before their ellipsis.
- `StatGroup({ columnsFrom: "md" })` (`DmsStatGroup columns-from`) sets all `columns` side by side from
  that group width — never a class forcing the group's grid (`[&>div]:grid-cols-*`).
- `ActivityFeed`: `wrap: true` for entries read whole (leave `fillHeight` off), `visibleItems: N`
  for a "Show N more" fold.
- `KeyValueList` rows take `copy: true` or `copyValue` (the text to copy instead).
- A fetched list block draws `skeletonCount` placeholders until its first answer in a client
  navigation (a server render waits for the data): set it to the usual number of items so the page
  does not move when they land. A refresh keeps the items on screen until the new ones land.
  `fetchOnServer: false` leaves a slow route to the browser, so the page does not wait for it.
- `TopListCard({ actions })` puts link buttons in its head; `Tab({ fit: true })` keeps pill tabs to
  their labels' width; with `persistState` the URL names the open tab by its slot (`?tab=tester`).
- A `ChartCard` plotting several series names them with `showSeriesLegend: true` (placed by the
  chart's `legendPosition`) — never a raw Apex `legend` in `rawOptions`.
- A chart route sends series names, categories (`x`) and point labels as `$` keys, bare chart or
  `ChartCard` alike: the browser translates them, so donut slices are `{ x: "$app.plan.pro", y }`.

### Tables

- A cell's secondary line is a row field holding text or a composed text (or `{ text, tone }`),
  named by `StatusPillDisplay({ subField })`, `IdentityDisplay({ subtitleField })` or
  `TwoLineDisplay({ subField })`; `IdentityDisplay({ emptyLabel, emptyIcon, iconField })`.
- `StatusPillDisplay({ toneField })`, `DurationDisplay({ toneField, format: "ms" })` and
  `TextDisplay({ toneField })` read a tone from a row field; a `PillsDisplay` item may be
  `{ label, tone?, variant: "soft" | "outline" }`.
- A `TableView` over a shared controller hides a column on one page with
  `columns: { hidden: ["workspace"] }` — no view just to hide it.
- A field shown, required or locked by other columns' values goes on its `@Column`:
  `visibleWhen: { field: "stage", in: ["lost"] }`, `disabledWhen: { field: "stage", in: ["won"] }`.
  Beside `field`, one test: `in`, `greater`, `atLeast`, `less`, `atMost` (a number or an ISO date),
  `empty: true` or `filled: true`; combine with `{ all: [...] }`, `{ any: [...] }`, `{ not: ... }`, nested freely.
  The generated forms and the data routes both apply them (hidden: not mandatory, value ignored,
  stored value cleared on edit; disabled: sent value ignored, stored one kept) — no watch, no custom page.
- `forms: { new?, edit?, view? }` hands each generated form's builder to a callback
  (`new: (form) => form.watch(FormEvents.FIELD_CHANGE, …)`) for input comfort only — a value filled
  in from another, a field one table's forms leave out. No data rule there: the routes never see it.
- A table of more than a few columns that phones will read offers the cards: phones open on them
  by default (`mobileDisplay: "table"` keeps phones on the grid). Only a display the user
  saved or the open view's own `display` overrides it: a `views.defaultView` that sets no display
  still opens phones on the cards.
- A table ordered by hand (`reorder: { field }`) moves rows on the grid and cards on the `cards`
  display alike; a `card.component` receives a `reorder` prop and `v-bind`s `reorder.handle`.
- A `cards` display whose cards need more room sets `card.minWidth` (a CSS length, `230px` by
  default, the skeleton follows): cards stretch to fill the row, a short list's up to twice that.
- A `cards` display whose `card.component` is taller than the built-in card sets
  `card.skeletonHeight` to its height (a CSS length): the loading placeholder takes it, so the
  pagination footer does not drop when the cards land.
- A built-in card carries its row's actions top right (the grid row's buttons and … menu, same
  rules and confirmations); a `card.component` opts in with `<component :is="rowActions" />`.

### Forms

- A unit after a number field is `NumberType({ suffix: "$…days" })` (written in its table cells,
  cards and read-only fields too); a character counter is
  `StringType({ maxLength, showCount: true })` — no custom `inputComponent` for either.
- A relation picker depending on another field of the form takes `filterBy: { field, from }`:
  `RelationType({ dataApiController: SiteController, filterBy: { field: "customer", from: "customer" } })`
  lists only the picked customer's sites, searches again when it changes and clears a pick made for
  the previous one — no custom picker. `field` must be filterable on the related controller (it
  throws at registration otherwise) — `https://dms.antelopejs.com/docs/data/data-types`.
- A field whose value follows another one (stage → probability) takes a watch running
  `FormFunctions.SET_FIELD_VALUE` with `{ targetField, valueMap: { won: 100, lost: 0 } }` (or a fixed
  `value`) on `FIELD_CHANGE` keyed on the source `fieldId` — never a custom component. It writes on a
  change only, never over the values a record opens with; a rule that must hold stays in the write
  route — `https://dms.antelopejs.com/docs/components/forms/validation-and-watches#write-a-field-when-another-one-changes`.
- A short number or text field (an estimate, a count, a code) takes `width: "compact"` on its
  `NumberType` / `StringType` rather than filling the row; one bounded to 6 digits or a
  `maxLength` of 16 or less is compact already, and `width: "full"` opts out. Phones keep the
  full row.
- A new record's constant first choice (a default status, a usual quantity) starts filled through
  the field's `defaultValue`, rather than hinted in a `placeholder`.
- A default the server computes when a field is left empty (the next number, a due date from the
  payment terms) shows in grey as the field's `placeholder`, the real value it will take, never
  a sample. One exported function computes it, called by both the write route on an empty field
  and the placeholder. A value that depends on the tenant or the request reaches the placeholder
  through the form block's `.onFilter((permissions, options, permissionId, context) => options)`,
  whose `context` carries `tenantId`, `user` and the page URL's `query` and `params`. A family
  of forms (quote, order, invoice) shares its defaults through that function, and a default the
  tenant may change is a business setting (**dms-page-design** _Group pages into sections_) that
  the function reads.
- Every typed phone number is a `PhoneType` field, in every form that asks for one.
- A long sectioned `Form` groups its navigation with `FormSection.navGroup`, in the side list and
  the `sectionNav: "jump"` chips alike.
- A module's own `inputComponent` submits its form, adds a validator and focuses a field with
  `useEnclosingForm()` (never `closest("form")` / `requestSubmit()`); a link ending in `#<fieldId>`
  opens the form on that field. `DmsInputNumber` emits `adjust` when it keeps another value than the
  one typed — listen to it rather than forcing a remount.

### Custom components

- Name the record at the end of the breadcrumb with
  `usePageRecordLabel().setLabel(useDmsRoute().path, label)`. A hidden detail page next to its
  list (`project/:id` beside `projects`) declares `parent: ProjectsPage` in its menu options so
  the breadcrumb shows the list before the record — `docs/building/navigation`.
- Format through `useRegionalFormat()`; `useRegionalFormat({ locale: "format" })` writes in the
  locale of the DMS's texts (`en` → `en-GB`).
- Bring a block into view with `scrollToBlock("tabs.statistics")` — never a DOM query.
- Show code with `DmsCodeSnippet` (`language`, `title`, `maxLines` or `maxHeight`, `wrap`) — never a
  `<pre>` and a copy button of your own.

## DataTypes

A field's `type` is a **DataType instance**: `new DefaultDataTypes.StringType({ … })`. The
catalog (29 built in, `@antelopejs/interface-dms/base/data-types`): `String`, `Number`, `Date`,
`Boolean`, `Select`, `Price`, `Percentage`, `Email`, `Color`, `Password`, `Url`, `Phone`,
`Iban`, `Bic`, `VatNumber`, `CompanyNumber`, `Relation`, `CascaderRelation`, `Address`,
`RichText`, `StringTime`, `File`, `Image`, `Array`, `KeyValue`, `Secret`, `Code`, `Tags`
(each as `<Name>Type`), plus `StatusType` via the `data-types` barrel. The
same types drive TableView columns and filters — options per type are in
`https://dms.antelopejs.com/docs/data/data-types`. `PriceType` stores whole minor units; write its unit every time:
`new DefaultDataTypes.PriceType({ currency: "EUR", unit: "minor" })`; its form field reads the
amount in the main unit (12.34) and sends 1234, and `step` defaults to 1, one cent. Custom types: subclass `DataType`, decorate with
`@RegisterDataType("id")` (frontend side: `https://dms.antelopejs.com/docs/data/custom-data-types#draw-the-type`).
