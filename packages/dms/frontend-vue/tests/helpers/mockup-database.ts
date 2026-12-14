import { vi } from "vitest";
import { defineComponent, h } from "vue";
import type { CanvasView } from "../../layers/dms-ui/app/components/flow-canvas/canvasCamera";
import type {
  MockupEntityState,
  MockupState,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import type { FakeDesign } from "./mockup-design-backend";
import { CUSTOMERS, ORDERS } from "./mockup-entities";
import {
  flush,
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";
import { flushLoaded } from "./mockup-viewer-parts";

export const PAGES = [
  mockupPage(),
  mockupPage({ id: "dashboard", title: "Dashboard" }),
  mockupPage({ id: "customers", title: "Customers" }),
];
export const ENTITIES = [CUSTOMERS, ORDERS];

/** An entity of `count` rows, to page through. */
export function partsOf(count: number): MockupEntityState {
  return {
    name: "parts",
    fields: [
      { name: "id", type: "number" },
      { name: "label", type: "string" },
    ],
    rows: Array.from({ length: count }, (_, at) => ({
      id: at + 1,
      label: `part ${at + 1}`,
    })),
    pages: [],
  };
}

interface TabItem {
  value: string;
  label: string;
  badge?: number;
}

/** Nuxt UI's tabs as a button per item, the badge in the `trailing` slot. */
const UTabs = defineComponent({
  props: { modelValue: String, items: { type: Array<TabItem>, default: [] } },
  emits: ["update:modelValue"],
  setup(props, { emit, slots, attrs }) {
    return () =>
      h(
        "div",
        { ...attrs, role: "tablist" },
        props.items.map((item) =>
          h(
            "button",
            {
              type: "button",
              role: "tab",
              "aria-selected": String(item.value === props.modelValue),
              "data-value": item.value,
              onClick: () => emit("update:modelValue", item.value),
            },
            [item.label, slots.trailing?.({ item })],
          ),
        ),
      );
  },
});

let mountedRuntime: MockupRuntime | undefined;
let mountedViewer: MountedViewer | undefined;

/** The fake backend of the viewer mounted by the last {@link mount}. */
export function runtime(): MockupRuntime {
  if (!mountedRuntime) throw new Error("No viewer is mounted");
  return mountedRuntime;
}

/** The viewer mounted by the last {@link mount}. */
export function viewer(): MountedViewer {
  if (!mountedViewer) throw new Error("No viewer is mounted");
  return mountedViewer;
}

/** Unmounts the viewer, and the globals the tests stubbed. */
export function unmount(): void {
  mountedViewer?.unmount();
  mountedViewer = undefined;
  mountedRuntime = undefined;
  vi.unstubAllGlobals();
}

/** The Database segment of the top bar's Pages / Database switch. */
export const DATABASE_SEGMENT =
  '[data-dms-mockup-view] [aria-label="dms.mockup.view_database"]';
export const PAGES_SEGMENT =
  '[data-dms-mockup-view] [aria-label="dms.mockup.view_pages"]';
export const DATA_VIEW =
  '[data-dms-mockup-database-view] [aria-label="dms.mockup.database_view_data"]';
export const DIAGRAM_VIEW =
  '[data-dms-mockup-database-view] [aria-label="dms.mockup.database_view_diagram"]';

export const find = (selector: string) =>
  viewer().host.querySelector<HTMLElement>(selector);
export const all = (selector: string) => [
  ...viewer().host.querySelectorAll<HTMLElement>(selector),
];
export const text = (selector: string) => find(selector)?.textContent?.trim();

export async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
  await flushLoaded();
}

/** A double-click as a browser sends it: two clicks, then the double-click. */
export async function doubleClick(selector: string): Promise<void> {
  const target = find(selector);
  target?.click();
  target?.click();
  target?.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true, cancelable: true }),
  );
  await flush();
}

/** Presses a key on the page, as the browser does: from the body, up through the document to the window. */
export async function press(
  key: string,
  init: KeyboardEventInit = {},
): Promise<void> {
  document.body.dispatchEvent(
    new KeyboardEvent("keydown", {
      ...init,
      key,
      bubbles: true,
      cancelable: true,
    }),
  );
  await flush();
}

export async function typeInto(selector: string, value: string): Promise<void> {
  const input = find(selector);
  if (!(input instanceof HTMLInputElement)) throw new Error("No input");
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await flush();
}

export async function pickSize(index: number): Promise<void> {
  const select = find("[data-dms-mockup-database-size]");
  if (!(select instanceof HTMLSelectElement)) throw new Error("No select");
  select.selectedIndex = index;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  await flush();
}

const VIEWPORT =
  /translate\(([-\d.e]+)(?:px)?,\s*([-\d.e]+)(?:px)?\)\s*scale\(([-\d.e]+)\)/;

/** Where the diagram's Vue Flow looks from. */
export function diagramView(): CanvasView {
  const style = find(".vue-flow__transformationpane")?.style.transform ?? "";
  const [, x, y, zoom] = VIEWPORT.exec(style) ?? [];
  return { x: Number(x), y: Number(y), zoom: Number(zoom) };
}

/** The tables the diagram draws, by name. */
export const drawnTables = () =>
  all("[data-dms-mockup-database-node]").map(
    (node) => node.dataset.dmsMockupDatabaseNode,
  );

/** The relations the diagram draws, as "source → target" and the column's name. */
export const drawnEdges = () =>
  all(".vue-flow__edge").map((edge) => [
    edge.getAttribute("aria-label"),
    edge.querySelector("[data-dms-mockup-database-edge-label]")?.textContent,
  ]);

/** The handles a table's node draws. */
export const handlesOf = (table: string) =>
  all(`.vue-flow__node[data-id="${table}"] [data-handleid]`).map(
    (handle) => handle.dataset.handleid,
  );

/** The tables the Data view lists, by name. */
export const listedTables = () =>
  all("[data-dms-mockup-database-table]").map(
    (item) => item.dataset.dmsMockupDatabaseTable,
  );

export const rowCount = () => all("[data-dms-mockup-database-row]").length;

/** The cells of a row of a grid or of a node, as text, the icons' empty ones left out. */
export const cellsOf = (row: Element | null | undefined) =>
  [...(row?.querySelectorAll("td, span") ?? [])]
    .map((cell) => cell.textContent?.trim() ?? "")
    .filter((cell) => cell !== "");

export async function mount(
  state: Partial<MockupState>,
  design?: FakeDesign,
): Promise<void> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mountedRuntime = stubMockupRuntime({
    spec: mockupSpec(),
    blocks: [],
    ...(design && { design }),
  });
  mountedViewer = await mountViewer({ UTabs });
  await viewer().publish("state", mockupState({ pages: PAGES, ...state }));
  await viewer().say({ type: "ready" });
}

/** Waits for the diagram's pane, which Vue Flow reports a timer after it draws it, and which the shared toolbar waits for. */
export async function diagramReady(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 10));
  await flush();
}

export async function openExplorer(
  state: Partial<MockupState>,
  design?: FakeDesign,
): Promise<void> {
  await mount(state, design);
  await click(DATABASE_SEGMENT);
  await diagramReady();
}

export async function openData(state: Partial<MockupState>): Promise<void> {
  await openExplorer(state);
  await click(DATA_VIEW);
}
