// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./helpers/table-runtime";
import { useRealDataEngine } from "./fixtures/dataEngine";
import type { TableViewColumn } from "../layers/dms-ui/app/composables/table-view/types";
import { defined } from "./helpers/defined";
import { markInternalComponent } from "../layers/dms-ui/app/entries/utils/pageComponents";
import {
  type App,
  type Component,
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

const flushPromises = () => new Promise((resolve) => setTimeout(resolve));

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
      options: { items: [{ value: "lead", label: "Lead" }] },
    },
  },
};

const ModuleCard = defineComponent({
  setup: () => () => h("article", { class: "module-card" }),
});
const InternalCard = defineComponent({
  setup: () => () => h("article", { class: "internal-card" }),
});
markInternalComponent("DmsKanbanInternalCard", InternalCard);

const CARDS = new Map<string, Component>([
  ["DmsKanbanModuleCard", ModuleCard],
  ["DmsKanbanInternalCard", InternalCard],
]);

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  vi.stubEnv("SSR", false);
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    h,
    inject,
    useAuthFetch: () => ({
      $authFetch: async () => ({
        results: [{ _id: "d1", stage: "lead" }],
        total: 1,
      }),
    }),
    useI18n: () => ({ locale: ref("en"), t: String }),
    useToast: () => ({ add: vi.fn() }),
    resolveDmsComponent: (name: string) => CARDS.get(name),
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
  vi.unstubAllEnvs();
});

interface BoardSetup {
  cardComponent?: { componentName: string };
  deleteAction?: boolean;
  onCardClick?: (deal: { _id: string }) => void;
}

async function mountBoard(setup: BoardSetup) {
  const { default: KanbanBoard } =
    await import("../layers/dms-ui/app/components/table-view/KanbanBoard.vue");
  app = createApp({
    render: () =>
      h(Suspense, null, {
        default: () =>
          h(KanbanBoard, {
            groupByField: "stage",
            location: "/deals",
            columns: [STAGE_COLUMN],
            baseQuery: {},
            ...setup,
          }),
      }),
  });
  for (const name of ["UButton", "UIcon", "USkeleton"]) {
    app.component(name, defineComponent({ setup: () => () => h("span") }));
  }
  app.component("UAlert", {
    props: { title: String },
    setup: (props: { title?: string }) => () =>
      h("p", { "data-dms-preview-issue": "" }, props.title),
  });
  app.mount(host);
  await flushPromises();
  await nextTick();
}

describe("the card component a board names", () => {
  it("draws a module's card (fails when every named card is refused)", async () => {
    await mountBoard({
      cardComponent: { componentName: "DmsKanbanModuleCard" },
    });
    expect(host.querySelector(".module-card")).not.toBeNull();
    expect(host.querySelector("[data-dms-preview-issue]")).toBeNull();
  });

  it("draws an issue in place of an internal component (fails when the board draws any registered component)", async () => {
    await mountBoard({
      cardComponent: { componentName: "DmsKanbanInternalCard" },
    });
    expect(host.querySelector(".internal-card")).toBeNull();
    expect(host.querySelector("[data-dms-preview-issue]")?.textContent).toBe(
      "dms.block_preview.unknown_component",
    );
  });
});

describe("the card a board draws itself", () => {
  it("takes the focus and opens on Enter, and leaves Enter on its delete button to it (fails when only a click opens a card)", async () => {
    const opened: string[] = [];
    await mountBoard({
      deleteAction: true,
      onCardClick: (deal) => opened.push(deal._id),
    });
    const enter = () =>
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    defined(
      host.querySelector('[aria-label="dms.button.delete"]'),
    ).dispatchEvent(enter());
    expect(opened).toEqual([]);

    const card = defined(host.querySelector<HTMLElement>("[tabindex='0']"));
    card.focus();
    expect(document.activeElement).toBe(card);
    card.dispatchEvent(enter());
    expect(opened).toEqual(["d1"]);
  });
});
