import {
  compiled,
  describeIssueText,
  formPages,
  linesPages,
  rowActions,
  spec,
  subPage,
  table,
} from "../../helpers/mockup-issues";

describeIssueText(
  "[unit] mockup issue text: tables, their options and row actions",
  [
    [
      "a table that reads no fixture",
      () => compiled(spec([table({ fetchUrl: "/rows" })])),
    ],
    [
      "a table over a fixture that is no rows",
      () => compiled(spec([table()], { orders: { a: 1 } })),
    ],
    [
      "a table over a fixture the page lacks",
      () => compiled(spec([table({ fetchUrl: "fixture:ghost" })])),
    ],
    [
      "a fixture key that carries a query",
      () => compiled(spec([table({ fetchUrl: "fixture:orders?id=1" })])),
    ],
    [
      "a table the factory cannot build",
      () =>
        compiled(
          spec([
            table({
              capabilities: { filter: false },
              quickFilters: [{ field: "customer" }],
            }),
          ]),
        ),
    ],
    ["a table with no caption", () => compiled(spec([table({ caption: "" })]))],
    [
      "a table column of an unknown data type",
      () =>
        compiled(spec([table({ columns: { customer: { type: "strng" } } })])),
    ],
    [
      "a display a column's type does not take",
      () =>
        compiled(
          spec([
            table({
              columns: {
                status: {
                  type: "date",
                  display: {
                    kind: "badge",
                    items: [{ value: "x", label: "X", tone: "success" }],
                  },
                },
              },
            }),
          ]),
        ),
    ],
    [
      "a cell display option it does not take",
      () =>
        compiled(
          spec([
            table({
              columns: {
                customer: {
                  type: "string",
                  display: { type: "two_line", options: { nope: 1 } },
                },
              },
            }),
          ]),
        ),
    ],
    [
      "an option that names a column the table lacks",
      () => compiled(spec([table({ labelKey: "photo" })])),
    ],
    [
      "a kanban on a column that is no choice",
      () => compiled(spec([table({ kanban: { groupByField: "customer" } })])),
    ],
    [
      "a grouped display on a column that does not sort",
      () => compiled(spec([table({ grouped: { groupByField: "customer" } })])),
    ],
    [
      "a grouping by day on a column that is no date",
      () =>
        compiled(
          spec([
            table({
              columns: { customer: { type: "string", sortable: true } },
              grouped: { groupByField: "customer", by: "day" },
            }),
          ]),
        ),
    ],
    [
      "an order on groups of one value",
      () =>
        compiled(
          spec([
            table({
              columns: { total: { type: "date", sortable: true } },
              grouped: { groupByField: "total", by: "day", order: ["a"] },
            }),
          ]),
        ),
    ],
    [
      "an order by items on a column that is no badge",
      () =>
        compiled(
          spec([
            table({
              columns: { customer: { type: "string", sortable: true } },
              grouped: { groupByField: "customer", order: "items" },
            }),
          ]),
        ),
    ],
    [
      "pinned groups with no pinnedRows",
      () =>
        compiled(
          spec([
            table({
              columns: { customer: { type: "string", sortable: true } },
              grouped: { groupByField: "customer", pinned: true },
            }),
          ]),
        ),
    ],
    [
      "two table views with one id",
      () =>
        compiled(
          spec([
            table({
              views: {
                items: [
                  { id: "v", label: "A" },
                  { id: "v", label: "B" },
                ],
              },
            }),
          ]),
        ),
    ],
    [
      "a view filter on a column that does not filter",
      () =>
        compiled(
          spec([
            table({
              views: {
                items: [
                  {
                    id: "v",
                    label: "A",
                    filters: [
                      { accessorKey: "customer", mode: "is", value: "x" },
                    ],
                  },
                ],
              },
            }),
          ]),
        ),
    ],
    [
      "a view sort on a column that does not sort",
      () =>
        compiled(
          spec([
            table({
              views: {
                items: [
                  {
                    id: "v",
                    label: "A",
                    sort: [{ field: "customer", desc: false }],
                  },
                ],
              },
            }),
          ]),
        ),
    ],
    [
      "a view display the table does not offer",
      () =>
        compiled(
          spec([
            table({
              views: { items: [{ id: "v", label: "A", display: "kanban" }] },
            }),
          ]),
        ),
    ],
    [
      "a default view no view has",
      () =>
        compiled(
          spec([
            table({
              views: { items: [{ id: "v", label: "A" }], defaultView: "ghost" },
            }),
          ]),
        ),
    ],
    [
      "tabs that follow a column with no badge",
      () => compiled(spec([table({ tabsFrom: { column: "customer" } })])),
    ],
    [
      "tabsFrom beside tabs",
      () =>
        compiled(
          spec([
            table({
              tabsFrom: { column: "customer" },
              tabs: [{ id: "all", label: "All" }],
            }),
          ]),
        ),
    ],
    [
      "a row action turned on with no archive mode",
      () => compiled(spec([table({ rowActions: { archive: true } })])),
    ],
    [
      "a custom row action with no target",
      () => compiled(spec([rowActions({ label: "Ping" })])),
    ],
    [
      "a custom row action that is no object",
      () => compiled(spec([table({ rowActions: { custom: [1] } })])),
    ],
    [
      "a custom row action of an unknown target type",
      () =>
        compiled(
          spec([
            rowActions({ label: "Ping", target: { type: "rest", url: "/x" } }),
          ]),
        ),
    ],
    [
      "a popup field with no inputComponent",
      () =>
        compiled(
          spec([
            rowActions({
              label: "Ready",
              target: { type: "api", url: "/x", method: "POST" },
              confirm: {
                title: "Ready",
                fields: [{ id: "count", label: "Parcels", type: "number" }],
              },
            }),
          ]),
        ),
    ],
    [
      "a route filter on a page with no route",
      () =>
        compiled(
          linesPages({ routeParamFilters: { id: { field: "orderId" } } }, {}),
        ),
    ],
    [
      "a route filter on a parameter the route lacks",
      () =>
        compiled(
          linesPages(
            { routeParamFilters: { other: { field: "orderId" } } },
            { route: ":id" },
          ),
        ),
    ],
    [
      "a route filter on a table whose filtering is off",
      () =>
        compiled(
          linesPages(
            {
              capabilities: { filter: false },
              routeParamFilters: { id: { field: "orderId" } },
            },
            { route: ":id" },
          ),
        ),
    ],
    [
      "a query filter on a parameter the viewer reads",
      () =>
        compiled(
          linesPages(
            { queryParamFilters: { name: { field: "orderId" } } },
            { route: ":id" },
          ),
        ),
    ],
    [
      "a custom form page that names no spec page",
      () =>
        compiled(formPages({ new: { urlSlug: "new", customPage: true } }, [])),
    ],
    [
      "a spec page that is not marked custom",
      () =>
        compiled(
          formPages({ edit: { urlSlug: "page:edit" } }, [
            subPage("edit", ":id"),
          ]),
        ),
    ],
    [
      "an edit page with no route",
      () =>
        compiled(
          formPages({ edit: { urlSlug: "page:edit", customPage: true } }, [
            subPage("edit"),
          ]),
        ),
    ],
  ],
);
