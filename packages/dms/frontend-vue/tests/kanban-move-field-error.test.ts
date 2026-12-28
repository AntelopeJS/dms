// @vitest-environment jsdom
/**
 * A card dropped on a column the server refuses (a deal moved to "Lost"
 * without its mandatory reason, or a read-only demo) toasts the refusal as a
 * warning and goes back to its column.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./helpers/table-runtime";
import { useRealDataEngine } from "./fixtures/dataEngine";
import Sortable from "sortablejs";
import {
  readOnlyFailure,
  installReadOnlyRefusal,
} from "./helpers/read-only-refusal";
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

const flushPromises = () => new Promise((resolve) => setTimeout(resolve));

/** Lets every request under way answer, and the board draw it. */
const settle = async () => {
  for (let round = 0; round < 6; round += 1) await flushPromises();
  await nextTick();
};

const DEAL = { _id: "d1", stage: "lead", lostReason: null };

const STAGE_COLUMN: TableViewColumn = {
  id: "stage",
  accessorKey: "stage",
  header: "Stage",
  listable: true,
  type: {
    id: "select",
    compareModes: [],
    filterComponents: {},
    inputComponent: {
      options: {
        items: [
          { value: "lead", label: "Lead" },
          { value: "lost", label: "Lost" },
        ],
      },
    },
  },
};
const LOST_REASON_COLUMN: TableViewColumn = {
  id: "lostReason",
  accessorKey: "lostReason",
  header: "Loss reason",
  listable: true,
  type: {
    id: "select",
    compareModes: [],
    filterComponents: {},
    inputComponent: {},
  },
};

const refusal = Object.assign(
  new Error('[PUT] "/deals/edit?id=d1": 400 Bad Request'),
  {
    name: "FetchError",
    statusCode: 400,
    data: { code: "missing_mandatory_fields", fields: ["lostReason"] },
  },
);
let isReadOnly = false;

const authFetch = vi.fn(
  async (url: string, options: { query?: Record<string, string> } = {}) => {
    if (url.endsWith("/edit")) throw isReadOnly ? readOnlyFailure() : refusal;
    if (url.endsWith("/get")) return { ...DEAL };
    const stage = options.query?.filter_stage?.replace("is:", "");
    const results = stage === DEAL.stage ? [{ ...DEAL }] : [];
    return { results, total: results.length };
  },
);

const addToast = vi.fn(() => ({ id: "failure" }));

const translate = (
  key: string,
  params?: Parameters<
    (typeof import("../layers/dms-ui/app/entries/composables/confirm/confirmDialogTexts"))["resolveConfirmText"]
  >[1],
) =>
  key === "dms.field_errors.named_required"
    ? `${String(params?.field)} est obligatoire.`
    : key;

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubEnv("SSR", false);
  isReadOnly = false;
  addToast.mockClear();
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    h,
    inject,
    useAuthFetch: () => ({ $authFetch: authFetch }),
    useI18n: () => ({ locale: ref("fr"), t: translate }),
    useToast: () => ({ add: addToast }),
    resolveDmsComponent: () => undefined,
    Color: { error: "error", success: "success" },
    CONTENT_LANGUAGE_HEADER: "x-content-language",
    AccessMode: { ReadOnly: 1, WriteOnly: 2, ReadWrite: 3 },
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
  /** Stands in for the table's routes, in place of the ones refusing each move. */
  fetch?: (
    url: string,
    options: { query: DealQuery; body?: object },
  ) => Promise<object>;
  columnPageSize?: number;
}

type DealQuery = Record<string, string | string[] | number>;

async function mountBoard({ fetch, ...setup }: BoardSetup = {}) {
  if (fetch) vi.stubGlobal("useAuthFetch", () => ({ $authFetch: fetch }));
  const { default: KanbanBoard } =
    await import("../layers/dms-ui/app/components/table-view/KanbanBoard.vue");
  const board = ref<{ refresh: () => Promise<void> } | null>(null);
  const groupByField = ref("stage");
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(KanbanBoard, {
            groupByField: groupByField.value,
            location: "/deals",
            columns: [STAGE_COLUMN, LOST_REASON_COLUMN],
            baseQuery: {},
            ref: board,
            ...setup,
          }),
      }),
  });
  for (const name of ["UButton", "UIcon", "USkeleton"]) {
    app.component(name, defineComponent({ setup: () => () => h("span") }));
  }
  app.mount(host);
  await flushPromises();
  await nextTick();
  return {
    groupThereAndBack: async () => {
      groupByField.value = "lostReason";
      await nextTick();
      groupByField.value = "stage";
      await settle();
    },
    refresh: async () => {
      await defined(board.value).refresh();
      await settle();
    },
  };
}

/** The event Sortable hands its handlers for the card it drags. */
class CardDragEvent extends Event implements Sortable.SortableEvent {
  readonly clone: HTMLElement;
  readonly from: HTMLElement;
  readonly items: HTMLElement[];
  readonly target: HTMLElement;
  readonly to: HTMLElement;
  readonly oldDraggableIndex = undefined;
  readonly newDraggableIndex = undefined;
  readonly pullMode = undefined;
  readonly oldIndicies = [];
  readonly newIndicies = [];
  readonly swapItem = null;

  constructor(
    readonly item: HTMLElement,
    readonly oldIndex: number | undefined,
    readonly newIndex: number | undefined,
  ) {
    super("sortable");
    this.clone = item;
    this.from = item;
    this.items = [item];
    this.target = item;
    this.to = item;
  }
}

const columnLists = () =>
  [...host.querySelectorAll("div")]
    .map((element) => Sortable.get(element))
    .filter((list) => list !== undefined);

/** The titles of the cards each column shows. */
const shownCards = () =>
  columnLists().map((list) =>
    [...list.el.children].map((card) =>
      card.querySelector("p")?.textContent?.trim(),
    ),
  );

/** Drags the first card of the column at `from` to the top of the one at `to`. */
function dragFirstCard(from: number, to: number) {
  const lists = columnLists();
  const [source, target] = [defined(lists[from]), defined(lists[to])];
  const item = source.el.children[0];
  if (!(item instanceof HTMLElement)) throw new Error("the board has no card");
  defined(source.option("onStart"))(new CardDragEvent(item, 0, undefined));
  target.el.prepend(item);
  defined(target.option("onAdd"))(new CardDragEvent(item, undefined, 0));
  defined(source.option("onRemove"))(new CardDragEvent(item, 0, undefined));
  defined(source.option("onEnd"))(
    new CardDragEvent(item, undefined, undefined),
  );
}

describe("a card dropped on a column the server refuses", () => {
  it.each([false, true])(
    "keeps the refusal visible and rolls back when read-only=%s",
    async (marked) => {
      isReadOnly = marked;
      if (marked) installReadOnlyRefusal();
      await mountBoard();
      expect(shownCards()).toEqual([["d1"], []]);
      dragFirstCard(0, 1);
      await flushPromises();
      await flushPromises();

      const expected = marked
        ? { title: "error.read_only_demo", color: "warning" }
        : {
            color: "warning",
            title: "dms.action_error.fields",
          };
      expect(addToast).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining(expected),
      );
      expect(shownCards()).toEqual([["d1"], []]);
    },
  );
});

/**
 * The routes of a server that saves each move, once `gate` lets it. It lists
 * the "lead" deals last, so one moved to "lost" comes after those there.
 */
function savingRoutes(
  ids: { lead: string[]; lost: string[] },
  gate: (id: string) => Promise<void> = async () => undefined,
) {
  const deals = [
    ...ids.lost.map((_id) => ({ _id, stage: "lost" })),
    ...ids.lead.map((_id) => ({ _id, stage: "lead" })),
  ];
  return async (
    url: string,
    { query, body }: { query: DealQuery; body?: object },
  ): Promise<object> => {
    if (url.endsWith("/list")) return answerList(deals, query);
    const deal = defined(deals.find(({ _id }) => _id === query.id));
    if (url.endsWith("/get")) return { ...deal };
    await gate(deal._id);
    return Object.assign(deal, body);
  };
}

describe("a card dropped on a column the server accepts", () => {
  it("is loaded once with the rest of its new column (fails when Load more counts it among the cards already read, and skips one)", async () => {
    await mountBoard({
      fetch: savingRoutes({ lead: ["d1"], lost: ["w1", "w2", "w3", "w4"] }),
      columnPageSize: 2,
    });
    dragFirstCard(0, 1);
    await settle();
    expect(shownCards()).toEqual([[], ["d1", "w1", "w2"]]);

    defined(
      host.querySelector<HTMLElement>(
        '[label="dms.table.kanban.load_more_count"]',
      ),
    ).click();
    await settle();

    expect(shownCards()).toEqual([[], ["w1", "w2", "w3", "w4", "d1"]]);
  });

  it("stays there when the board read its rows before the move was saved (fails when that read puts it back in its old column for good)", async () => {
    const saved = Promise.withResolvers<undefined>();
    const { groupThereAndBack } = await mountBoard({
      fetch: savingRoutes({ lead: ["d1"], lost: [] }, () => saved.promise),
    });
    dragFirstCard(0, 1);
    await settle();
    await groupThereAndBack();
    saved.resolve(undefined);
    await settle();

    expect(shownCards()).toEqual([[], ["d1"]]);
  });

  it("stays there when a read that began before the drop answers after the save (fails when only the reads begun during a move are asked again)", async () => {
    const answered = Promise.withResolvers<undefined>();
    const routes = savingRoutes({ lead: ["d1"], lost: [] });
    let isHeld = false;
    const { refresh } = await mountBoard({
      fetch: async (url, options) => {
        const answer = await routes(url, options);
        if (isHeld && url.endsWith("/list")) await answered.promise;
        return answer;
      },
    });
    isHeld = true;
    const read = refresh();
    dragFirstCard(0, 1);
    await settle();
    answered.resolve(undefined);
    await read;

    expect(shownCards()).toEqual([[], ["d1"]]);
  });

  it("stays there when another card's move was refused meanwhile, which goes back (fails when the refusal reads the board before the other move is saved)", async () => {
    const moves = {
      d1: Promise.withResolvers<undefined>(),
      d2: Promise.withResolvers<undefined>(),
    };
    await mountBoard({
      fetch: savingRoutes({ lead: ["d1", "d2"], lost: [] }, (id) =>
        id === "d1" ? moves.d1.promise : moves.d2.promise,
      ),
    });
    dragFirstCard(0, 1);
    await settle();
    dragFirstCard(0, 1);
    await settle();
    moves.d1.reject(refusal);
    await settle();
    moves.d2.resolve(undefined);
    await settle();

    expect(shownCards()).toEqual([["d1"], ["d2"]]);
  });
});

describe("the save of a moved card", () => {
  it("leaves alone what another member changed on the card meanwhile (fails when the move sends the record it read)", async () => {
    const deal = { _id: "d1", stage: "lead", lostReason: "price" };
    await mountBoard({
      fetch: async (url, { query, body }) => {
        if (url.endsWith("/list")) return answerList([deal], query);
        if (url.endsWith("/get")) return { ...deal };
        deal.lostReason = "timing";
        return Object.assign(deal, body);
      },
    });
    dragFirstCard(0, 1);
    await settle();

    expect(deal).toEqual({ _id: "d1", stage: "lost", lostReason: "timing" });
  });

  async function mountSavingBoard() {
    const saved = Promise.withResolvers<undefined>();
    const fetch = vi.fn(
      savingRoutes({ lead: ["d1", "d2"], lost: ["w1"] }, () => saved.promise),
    );
    const board = await mountBoard({ fetch });
    dragFirstCard(0, 1);
    await settle();
    fetch.mockClear();
    return {
      ...board,
      listed: () => fetch.mock.calls.filter(([url]) => url.endsWith("/list")),
      save: async () => {
        saved.resolve(undefined);
        await settle();
      },
    };
  }

  it("keeps the card in its new column when the board is asked again meanwhile (fails when a read under the save puts it back)", async () => {
    const { refresh } = await mountSavingBoard();
    await refresh();

    expect(shownCards()).toEqual([["d2"], ["d1", "w1"]]);
  });

  it("is followed by one read of each column for all that was asked meanwhile (fails when that read is forgotten, or comes on top of others)", async () => {
    const { refresh, listed, save } = await mountSavingBoard();
    await refresh();
    await refresh();
    await save();

    expect(listed()).toHaveLength(columnLists().length);
    expect(shownCards()).toEqual([["d2"], ["w1", "d1"]]);
  });

  it("does not hold back a board emptied by another grouping (fails when it stays empty until the save ends)", async () => {
    const { groupThereAndBack } = await mountSavingBoard();
    await groupThereAndBack();

    expect(shownCards().flat()).toHaveLength(3);
  });
});
