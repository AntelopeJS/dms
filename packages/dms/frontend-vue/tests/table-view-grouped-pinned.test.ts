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
import { PINNED_GROUP_KEY } from "../layers/dms-ui/app/entries/composables/table-view/utils/groupedRows";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import { defined } from "./helpers/defined";

describe("useGroupedRows: pinned group", () => {
  let app: App | undefined;

  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("ref", ref);
    vi.stubGlobal("watch", watch);
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
      locale: ref("en-GB"),
    }));
    vi.stubGlobal("useDataTypes", () => ({ getDataType: () => undefined }));
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (text: string) => `i18n:${text}`,
    }));
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });

  it("heads the pinned rows with their own group, counted over the rows listed and left out of the count requests (fails when pinnedRows is ignored)", async () => {
    const asked: unknown[] = [];
    const rows = computed(() => [
      { _id: "1", status: "open", late: true },
      { _id: "2", status: "closed", late: true },
      { _id: "3", status: "open" },
    ]);
    const mount = (pinnedLabel?: string) => {
      let grouped: ReturnType<typeof useGroupedRows> | undefined;
      app?.unmount();
      app = createApp(
        defineComponent({
          setup() {
            grouped = useGroupedRows({
              grouped: {
                groupByField: "status",
                count: true,
                pinned: true,
                pinnedLabel,
              },
              isActive: computed(() => true),
              columns: [tableViewColumn("status", { header: "Status" })],
              rows,
              countQuery: (filter) => ({
                [`filter_${filter.accessorKey}`]: String(filter.value),
              }),
              countBatch: async (queries) => {
                asked.push(queries.map((query) => query.id));
                return { open: 7 };
              },
              pinnedRows: { field: "late", equals: true },
            });
            return () => h("div");
          },
        }),
      );
      app.mount(document.createElement("div"));
      return () => defined(defined(grouped).grouping.value);
    };

    const grouping = mount();
    await nextTick();
    await nextTick();
    expect(asked).toEqual([["open"]]);
    expect(grouping().keyOf(defined(rows.value[1]))).toBe(PINNED_GROUP_KEY);
    expect(grouping().keyOf(defined(rows.value[2]))).toBe("open");
    expect(grouping().countOf?.(PINNED_GROUP_KEY)).toBe(2);
    expect(grouping().countOf?.("open")).toBe(7);
    expect(
      grouping().header(PINNED_GROUP_KEY, defined(rows.value[0])),
    ).toHaveProperty("children", "dms.table.grouped.pinned");

    const labelled = mount("Overdue");
    expect(
      labelled().header(PINNED_GROUP_KEY, defined(rows.value[0])),
    ).toHaveProperty("children", "i18n:Overdue");
  });

  it("pins nothing without grouped.pinned, though the table has pinnedRows", () => {
    let grouped: ReturnType<typeof useGroupedRows> | undefined;
    app = createApp(
      defineComponent({
        setup() {
          grouped = useGroupedRows({
            grouped: { groupByField: "status" },
            isActive: computed(() => true),
            columns: [tableViewColumn("status")],
            rows: computed(() => []),
            countQuery: () => ({}),
            countBatch: async () => ({}),
            pinnedRows: { field: "late", equals: true },
          });
          return () => h("div");
        },
      }),
    );
    app.mount(document.createElement("div"));
    const grouping = defined(defined(grouped).grouping.value);
    expect(grouping.keyOf({ _id: "1", status: "open", late: true })).toBe(
      "open",
    );
  });
});
