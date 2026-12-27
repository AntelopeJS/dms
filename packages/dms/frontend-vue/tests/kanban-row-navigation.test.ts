// @vitest-environment jsdom
/**
 * A board reads its rows column by column, apart from the table's list: it
 * hands the cards it shows to the table view (`rows-shown`, then the display
 * context's `setShownRows`) in the order the user reads them, so a card's
 * drawer steps through them ("3 of 5", previous / next, J and K).
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./helpers/table-runtime";
import { useRealDataEngine } from "./fixtures/dataEngine";
import type { TableViewColumn } from "../layers/dms-ui/app/composables/table-view/types";
import {
  type App,
  Suspense,
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  ref,
  watch,
} from "vue";
import { defined } from "./helpers/defined";
import { answerList } from "./fixtures/listRoute";

const press = (label: string) =>
  defined(host.querySelector<HTMLElement>(`[label="${label}"]`)).click();

/** Lets every read under way answer, and the board draw it. */
const settle = async () => {
  for (let round = 0; round < 3; round += 1)
    await new Promise((resolve) => setTimeout(resolve));
  await nextTick();
};

interface Deal {
  _id: string;
  stage?: string;
  isActive?: boolean;
  isFeatured?: boolean;
}

type ListQuery = Record<string, string | string[] | number>;

const DEALS: Deal[] = [
  { _id: "d1", stage: "lead" },
  { _id: "d2", stage: "won" },
  { _id: "d3", stage: "lead" },
  { _id: "d4", stage: "proposal" },
  { _id: "d5", stage: "won" },
];

const STAGE_COLUMN: TableViewColumn = {
  id: "stage",
  header: "Stage",
  accessorKey: "stage",
  listable: true,
  type: {
    id: "select",
    compareModes: [],
    filterComponents: {},
    inputComponent: {
      options: {
        items: [
          { value: "lead", label: "Lead" },
          { value: "proposal", label: "Proposal" },
          { value: "won", label: "Won" },
        ],
      },
    },
  },
};

let app: App | undefined;
let host: HTMLDivElement;

/** What the list route answers, set by a test that reads other rows. */
let answer: (query: ListQuery) => ReturnType<typeof answerList<Deal>>;

const authFetch = vi.fn(async (_url: string, { query }: { query: ListQuery }) =>
  answer(query),
);

beforeEach(() => {
  answer = (query) => answerList(DEALS, query);
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    h,
    inject,
    useAuthFetch: () => ({ $authFetch: authFetch }),
    useI18n: () => ({ locale: ref("en"), t: (key: string) => key }),
    useToast: () => ({ add: vi.fn() }),
    resolveDmsComponent: () => undefined,
  })) {
    vi.stubGlobal(name, value);
  }
  useRealDataEngine();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  host.remove();
  vi.unstubAllGlobals();
});

interface BoardSetup {
  groupByField?: string;
  columns?: TableViewColumn[];
  baseQuery?: Record<string, string>;
  columnPageSize?: number;
}

/** Mounts a board; `shown` reads the ids of the cards it last said it shows, column by column. */
async function mountBoard(setup: BoardSetup = {}) {
  const { default: KanbanBoard } =
    await import("../layers/dms-ui/app/components/table-view/KanbanBoard.vue");
  const state = ref({
    groupByField: "stage",
    columns: [STAGE_COLUMN],
    baseQuery: {},
    ...setup,
  });
  const board = ref<{ refresh: () => Promise<void> } | null>(null);
  let rows: Deal[] = [];
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(KanbanBoard, {
            ref: board,
            location: "/deals",
            ...state.value,
            onRowsShown: (next: Deal[]) => {
              rows = next;
            },
          }),
      }),
  });
  for (const name of ["UButton", "UIcon", "USkeleton"]) {
    app.component(name, defineComponent({ setup: () => () => h("span") }));
  }
  app.mount(host);
  await settle();
  return {
    state,
    shown: () => rows.map((deal) => deal._id),
    refresh: async () => {
      await defined(board.value).refresh();
      await settle();
    },
  };
}

describe("a board's rows for its drawers", () => {
  it("hands the cards it shows, column by column", async () => {
    const { shown } = await mountBoard();
    expect(shown()).toEqual(["d1", "d3", "d4", "d2", "d5"]);
  });
});

const flagColumn = (field: string): TableViewColumn => ({
  id: field,
  header: field,
  accessorKey: field,
  listable: true,
  type: {
    id: "boolean",
    compareModes: [],
    filterComponents: {},
    inputComponent: {},
  },
});

describe("what a board reads", () => {
  it("groups the cards again by another field whose columns have the same values (fails when the cards stay grouped by the first field)", async () => {
    const deals: Deal[] = [
      { _id: "active", isActive: true, isFeatured: false },
      { _id: "featured", isActive: false, isFeatured: true },
    ];
    answer = (query) => answerList(deals, query);
    const { state, shown } = await mountBoard({
      groupByField: "isActive",
      columns: [flagColumn("isActive"), flagColumn("isFeatured")],
    });
    expect(shown()).toEqual(["featured", "active"]);

    state.value.groupByField = "isFeatured";
    await settle();

    expect(shown()).toEqual(["active", "featured"]);
  });

  it("keeps the table's own filter on the field it groups by (fails when a column's filter replaces it and the board shows rows the table excludes)", async () => {
    const { shown } = await mountBoard({
      baseQuery: { filter_stage: "is:won" },
    });
    expect(shown()).toEqual(["d2", "d5"]);
  });

  it("keeps the cards loaded with Load more when it reads again, past the size the route caps a page to, until the page size changes (fails when a refresh goes back to the first page, or asks for all of them in one page)", async () => {
    const deals = ["d1", "d2", "d3", "d4", "d5"].map((_id) => ({
      _id,
      stage: "lead",
    }));
    answer = (query) => answerList(deals, query, 3);
    const { state, shown, refresh } = await mountBoard({ columnPageSize: 2 });
    press("dms.table.kanban.load_more_count");
    await settle();
    expect(shown()).toEqual(["d1", "d2", "d3", "d4"]);

    await refresh();
    expect(shown()).toEqual(["d1", "d2", "d3", "d4"]);

    state.value.columnPageSize = 1;
    await settle();
    expect(shown()).toEqual(["d1"]);
  });

  it("says so when it cannot load, in place of empty columns, and loads on a retry (fails when a failed board looks like one with no rows)", async () => {
    answer = () => {
      throw new Error("500");
    };
    const { shown } = await mountBoard();
    const failure = () => host.querySelector("[role=alert]")?.textContent;
    expect(failure()).toContain("dms.table.load_error_title");
    expect(host.textContent).not.toContain("Lead");

    answer = (query) => answerList(DEALS, query);
    press("dms.table.load_error_retry");
    await settle();

    expect(failure()).toBeUndefined();
    expect(host.textContent).toContain("Lead");
    expect(shown()).toHaveLength(DEALS.length);
  });

  it("keeps the cards and says so when Load more fails (fails when the failure only reaches the console)", async () => {
    const { shown } = await mountBoard({ columnPageSize: 1 });
    expect(shown()).toEqual(["d1", "d4", "d2"]);
    answer = () => {
      throw new Error("500");
    };
    press("dms.table.kanban.load_more_count");
    await settle();

    expect(host.querySelector("[role=alert]")).not.toBeNull();
    expect(shown()).toEqual(["d1", "d4", "d2"]);
  });
});
