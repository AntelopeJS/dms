// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  ref,
  watch,
  type App,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useGroupedRows } from "../layers/dms-ui/app/entries/composables/table-view/useGroupedRows";
import {
  dateGroupLabel,
  groupedOptionsFor,
  groupedSorting,
  groupFilter,
  groupRows,
  groupValueOrder,
  isGroupableColumn,
  listTableSorting,
  NO_GROUP_KEY,
  orderGroupedRows,
  pickedTableSorting,
  rowGroupKey,
} from "../layers/dms-ui/app/entries/composables/table-view/utils/groupedRows";
import { setRegionalPreferencesSource } from "../layers/dms-core/app/utils/regional";
import type { TableViewColumn } from "../layers/dms-ui/app/composables/table-view/types";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import { defined } from "./helpers/defined";

const LABELS = {
  today: "Today",
  yesterday: "Yesterday",
  weekOf: (date: string) => `Week of ${date}`,
};
const local = (day: number, hour: number) =>
  new Date(2026, 8, day, hour, 30).toISOString();

describe("grouped rows", () => {
  afterEach(() => setRegionalPreferencesSource(() => ({})));

  it("files a row under its value, a relation under its id", () => {
    expect(rowGroupKey("open", "value", "en-GB")).toBe("open");
    expect(rowGroupKey(true, "value", "en-GB")).toBe("true");
    expect(rowGroupKey({ _id: "r1", name: "Ops" }, "value", "en-GB")).toBe(
      "r1",
    );
    expect(rowGroupKey(null, "value", "en-GB")).toBe(NO_GROUP_KEY);
  });

  it("files a date under its calendar day and week, in the reader's time zone", () => {
    expect(rowGroupKey(local(29, 23), "day", "en-GB")).toBe("2026-09-29");
    expect(rowGroupKey(local(29, 1), "day", "en-GB")).toBe("2026-09-29");

    expect(rowGroupKey(local(29, 9), "week", "en-GB")).toBe("2026-09-28");
    expect(rowGroupKey(local(27, 9), "week", "en-GB")).toBe("2026-09-21");
    expect(rowGroupKey(undefined, "day", "en-GB")).toBe(NO_GROUP_KEY);
  });

  it("files a date before 1970 under the week it falls in (fails when a day before the epoch goes to the next week)", () => {
    setRegionalPreferencesSource(() => ({ timeZone: "UTC", weekStart: 6 }));
    const weekOf = (day: string) =>
      rowGroupKey(`${day}T12:00:00Z`, "week", "en-GB");
    expect(["1969-12-20", "1969-12-22", "1969-12-26"].map(weekOf)).toEqual(
      Array(3).fill("1969-12-20"),
    );
    expect(weekOf("1969-12-27")).toBe("1969-12-27");
  });

  it("names day and week groups", () => {
    const now = new Date(2026, 8, 29, 10);
    expect(dateGroupLabel("2026-09-29", "day", "en-GB", LABELS, now)).toBe(
      "Today · 29 Sept",
    );
    expect(dateGroupLabel("2026-09-28", "day", "en-GB", LABELS, now)).toBe(
      "Yesterday · 28 Sept",
    );
    expect(dateGroupLabel("2026-09-21", "week", "en-GB", LABELS, now)).toBe(
      "Week of 21 Sept",
    );
  });

  it.each(["America/Los_Angeles", "Pacific/Auckland", "Pacific/Kiritimati"])(
    "names the reader's own day and week in %s (fails when a heading reads the day after)",
    (timeZone) => {
      setRegionalPreferencesSource(() => ({ timeZone }));
      const now = new Date("2026-07-15T20:00:00Z");
      const day = rowGroupKey(now.toISOString(), "day", "en-GB");
      expect(dateGroupLabel(day, "day", "en-GB", LABELS, now)).toBe(
        `Today · ${Number(day.slice(-2))} Jul`,
      );
      const week = rowGroupKey(now.toISOString(), "week", "en-GB");
      expect(dateGroupLabel(week, "week", "en-GB", LABELS, now)).toBe(
        "Week of 13 Jul",
      );
    },
  );

  it("filters a group's rows for its count", () => {
    expect(groupFilter("status", "open", "value")).toEqual({
      accessorKey: "status",
      mode: "is",
      value: "open",
    });
    expect(groupFilter("createdAt", "2026-09-29", "day")).toEqual({
      accessorKey: "createdAt",
      mode: "is_between",
      value: "2026-09-29,2026-09-29",
    });
    expect(groupFilter("createdAt", "2026-09-28", "week")).toEqual({
      accessorKey: "createdAt",
      mode: "is_between",
      value: "2026-09-28,2026-10-04",
    });
    expect(groupFilter("status", NO_GROUP_KEY, "value")).toBe(undefined);
  });

  it("lists the rows sorted on the grouped column, in the user's direction on it", () => {
    const byDay = { groupByField: "createdAt", by: "day" as const };
    expect(groupedSorting([{ id: "title", desc: false }], byDay)).toEqual([
      { id: "createdAt", desc: true },
    ]);
    expect(groupedSorting([{ id: "createdAt", desc: false }], byDay)).toEqual([
      { id: "createdAt", desc: false },
    ]);
    expect(groupedSorting([], { groupByField: "status" })).toEqual([
      { id: "status", desc: false },
    ]);
  });
});

describe("groupRows", () => {
  it("files every row of a group under one header, whatever the order", () => {
    const rows = [
      { name: "Ann", role: "technician" },
      { name: "Bob", role: "office" },
      { name: "Eve", role: "technician" },
      { name: "Joe", role: "manager" },
      { name: "Sam", role: "office" },
    ];
    expect(groupRows(rows, (row) => row.role)).toEqual([
      { key: "technician", rows: [rows[0], rows[2]] },
      { key: "office", rows: [rows[1], rows[4]] },
      { key: "manager", rows: [rows[3]] },
    ]);
    expect(groupRows([], (row: { role: string }) => row.role)).toEqual([]);
  });
});

describe("grouped display sorting", () => {
  const grouped = { groupByField: "status" };
  const base = {
    canSort: true,
    sorting: [{ id: "title", desc: true }],
    defaultSorting: [{ id: "createdAt", desc: true }],
  };

  it("lists a hand-ordered table on its grouped column, not its order field", () => {
    const input = { ...base, reorderField: "position", grouped };
    expect(listTableSorting(input)).toEqual([{ id: "status", desc: false }]);
    expect(pickedTableSorting(input)).toEqual([
      { id: "position", desc: false },
    ]);

    expect(listTableSorting({ ...input, grouped: undefined })).toEqual([
      { id: "position", desc: false },
    ]);
  });

  it("keeps the sort a view opened the grouped display with, though it hides the picker", () => {
    const input = { ...base, canSort: false, grouped };
    expect(pickedTableSorting(input)).toEqual([{ id: "title", desc: true }]);
    expect(listTableSorting(input)).toEqual([{ id: "status", desc: false }]);

    expect(listTableSorting({ ...input, grouped: undefined })).toEqual(
      base.defaultSorting,
    );
  });

  it("orders each group's rows by the picked sort, keeping the groups in place", () => {
    const rows = [
      { id: "a", status: "open", position: 3 },
      { id: "b", status: "open", position: 1 },
      { id: "c", status: "closed", position: 2 },
      { id: "d", status: "open", position: 2 },
      { id: "e", status: "closed", position: 1 },
    ];
    const ids = (sorting: { id: string; desc: boolean }[]) =>
      orderGroupedRows(rows, grouped, sorting, "en-GB").map((row) => row.id);
    expect(ids([{ id: "position", desc: false }])).toEqual([
      "b",
      "d",
      "a",
      "e",
      "c",
    ]);
    expect(ids([{ id: "position", desc: true }])).toEqual([
      "a",
      "d",
      "b",
      "c",
      "e",
    ]);

    expect(ids([{ id: "status", desc: false }])).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
  });

  it("keeps the pinned rows in one leading group, however their values differ (fails when a pinned row is sorted back into its value's group)", () => {
    const rows = [
      { id: "p1", status: "open", late: true, position: 2 },
      { id: "p2", status: "closed", late: true, position: 1 },
      { id: "a", status: "open", position: 1 },
      { id: "b", status: "closed", position: 3 },
    ];
    const ids = orderGroupedRows(
      rows,
      grouped,
      [{ id: "position", desc: false }],
      "en-GB",
      { field: "late", equals: true },
    ).map((row) => row.id);
    expect(ids).toEqual(["p2", "p1", "a", "b"]);
  });
});

describe("grouped group-by", () => {
  const column = (
    accessorKey: string,
    typeId: string,
    options = {},
  ): TableViewColumn => ({
    id: accessorKey,
    accessorKey,
    header: accessorKey,
    listable: true,
    type: {
      id: typeId,
      inputComponent: { options },
      compareModes: [],
      filterComponents: {},
    },
  });
  const columns = [
    column("status", "select", { items: [{ value: "open", label: "Open" }] }),
    column("tags", "select", { multiple: true }),
    column("done", "boolean"),
    column("startedAt", "datetime"),
    column("dueOn", "date"),
    column("title", "string"),
  ];

  it("offers the columns holding a few known values, and the dates", () => {
    expect(columns.filter(isGroupableColumn).map((c) => c.accessorKey)).toEqual(
      ["status", "done", "startedAt", "dueOn"],
    );
  });

  it("keeps the configured cut on the configured column", () => {
    const grouped = { groupByField: "startedAt", by: "week" as const };
    expect(groupedOptionsFor(grouped, "startedAt", columns)).toBe(grouped);
  });

  it("groups another date by the configured date cut, else by day", () => {
    expect(
      groupedOptionsFor(
        { groupByField: "startedAt", by: "week", count: true },
        "dueOn",
        columns,
      ),
    ).toEqual({ groupByField: "dueOn", by: "week", count: true });
    expect(
      groupedOptionsFor({ groupByField: "status" }, "dueOn", columns),
    ).toEqual({ groupByField: "dueOn", by: "day" });
  });

  it("groups any other column by its value", () => {
    expect(
      groupedOptionsFor(
        { groupByField: "startedAt", by: "day", collapsible: true },
        "status",
        columns,
      ),
    ).toEqual({ groupByField: "status", by: "value", collapsible: true });
  });

  it("carries the badge's order to another column, never values listed for the configured one", () => {
    expect(
      groupedOptionsFor(
        { groupByField: "title", order: "items" },
        "status",
        columns,
      ),
    ).toEqual({ groupByField: "status", by: "value", order: "items" });
    expect(
      groupedOptionsFor(
        { groupByField: "title", order: ["b", "a"] },
        "status",
        columns,
      ).order,
    ).toBeUndefined();
    expect(
      groupedOptionsFor(
        { groupByField: "status", order: "items" },
        "dueOn",
        columns,
      ).order,
    ).toBeUndefined();
  });
});

describe("grouped order", () => {
  const select = tableViewColumn(
    "status",
    {
      type: {
        id: "select",
        compareModes: [],
        filterComponents: {},
        inputComponent: {
          options: {
            items: [
              { value: "draft", label: "Draft" },
              { value: "sent", label: "Sent" },
              { value: "cancelled", label: "Cancelled" },
            ],
          },
        },
      },
    },
    "select",
  );
  const columns = [select, tableViewColumn("title")];

  it("lists the select's values in the order its items declare them (fails when the groups fall back to the stored value's sort)", () => {
    expect(
      groupValueOrder({ groupByField: "status", order: "items" }, columns),
    ).toEqual(["draft", "sent", "cancelled"]);
  });

  it("takes the values listed as they are", () => {
    expect(
      groupValueOrder(
        { groupByField: "title", order: ["b", 2, true] },
        columns,
      ),
    ).toEqual(["b", 2, true]);
  });

  it("asks no order without one, on a cut by day, or on a column with no items", () => {
    expect(
      groupValueOrder({ groupByField: "status" }, columns),
    ).toBeUndefined();
    expect(
      groupValueOrder(
        { groupByField: "status", by: "day", order: "items" },
        columns,
      ),
    ).toBeUndefined();
    expect(
      groupValueOrder({ groupByField: "title", order: "items" }, columns),
    ).toBeUndefined();
  });
});

let app: App | undefined;

function useGroupedRowsRuntime() {
  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("useI18n", () => ({
      t: (key: string, params?: Record<string, string>) =>
        params ? `${key}:${JSON.stringify(params)}` : key,
      locale: ref("en-GB"),
    }));
    vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
    vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });
}

describe("useGroupedRows", () => {
  useGroupedRowsRuntime();

  it("counts the groups listed, with the rows' own filters, and heads them", async () => {
    const asked: unknown[] = [];
    const rows = computed(() => [
      { _id: "1", status: "open" },
      { _id: "2", status: "open" },
      { _id: "3", status: null },
      { _id: "4", status: "closed" },
    ]);
    let grouped: ReturnType<typeof useGroupedRows> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          grouped = useGroupedRows({
            grouped: { groupByField: "status", count: true, collapsible: true },
            isActive: computed(() => true),
            columns: [tableViewColumn("status", { header: "Status" })],
            rows,
            countQuery: (filter) => ({
              search: "late",
              [`filter_${filter.accessorKey}`]: `${filter.mode}:${String(filter.value)}`,
            }),
            countBatch: async (queries) => {
              asked.push(queries);
              return { open: 12, closed: 4 };
            },
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
    await nextTick();
    await nextTick();

    expect(asked).toEqual([
      [
        { id: "open", query: { search: "late", filter_status: "is:open" } },
        { id: "closed", query: { search: "late", filter_status: "is:closed" } },
      ],
    ]);
    const grouping = defined(defined(grouped).grouping.value);
    expect(grouping.collapsible).toBe(true);
    expect(grouping.keyOf(defined(rows.value[0]))).toBe("open");
    expect(grouping.countOf?.("open")).toBe(12);
    const noValue = grouping.header(NO_GROUP_KEY, defined(rows.value[2]));
    expect(noValue).toHaveProperty("children", "dms.table.grouped.none");
  });

  it("shows a failed count request and keeps the counts it read before", async () => {
    const toast = { add: vi.fn(() => ({ id: "failure" })), remove: vi.fn() };
    vi.stubGlobal("useToast", () => toast);
    const source = ref([{ _id: "1", status: "open" }]);
    const rows = computed(() => source.value);
    let requests = 0;
    let grouped: ReturnType<typeof useGroupedRows> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          grouped = useGroupedRows({
            grouped: { groupByField: "status", count: true },
            isActive: computed(() => true),
            columns: [tableViewColumn("status", { header: "Status" })],
            rows,
            countQuery: () => ({}),
            countBatch: async () => {
              requests++;
              if (requests > 1) throw new Error("count failed");
              return { open: 12 };
            },
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
    await nextTick();
    await nextTick();
    source.value = [...source.value, { _id: "2", status: "closed" }];
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(requests).toBe(2);
    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: "dms.table.load_error_title" }),
    );
    expect(grouped?.grouping.value?.countOf?.("open")).toBe(12);
  });
});

describe("group counts that answer out of order", () => {
  useGroupedRowsRuntime();

  it("keeps the counts of the latest search (fails when an older answer lands last)", async () => {
    const search = ref("a");
    const answers: Array<(counts: Record<string, number>) => void> = [];
    let grouped: ReturnType<typeof useGroupedRows> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          grouped = useGroupedRows({
            grouped: { groupByField: "status", count: true },
            isActive: computed(() => true),
            columns: [tableViewColumn("status", { header: "Status" })],
            rows: computed(() => [{ _id: "1", status: "open" }]),
            countQuery: () => ({ search: search.value }),
            countBatch: () => new Promise((resolve) => answers.push(resolve)),
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
    await nextTick();
    search.value = "ab";
    await nextTick();
    defined(answers[1])({ open: 3 });
    await nextTick();
    defined(answers[0])({ open: 40 });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(answers).toHaveLength(2);
    expect(grouped?.grouping.value?.countOf?.("open")).toBe(3);
  });
});
