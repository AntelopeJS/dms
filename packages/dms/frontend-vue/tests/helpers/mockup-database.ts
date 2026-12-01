import { vi } from "vitest";
import type {
  MockupEntityState,
  MockupState,
} from "../../layers/dms-ui/app/entries/utils/mockup";
import type { ExplorerTable } from "../../layers/dms-ui/app/entries/utils/mockupSchema";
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

/** The tables of a connected database, as `GET /api/mockup/demo/database` answers them. */
export const CONNECTED: ExplorerTable[] = [
  {
    name: "public.customers",
    badges: [],
    columns: [
      { name: "id", type: "uuid", role: "key" },
      { name: "name", type: "text", role: "plain" },
    ],
  },
  {
    name: "public.orders",
    badges: [],
    columns: [
      { name: "id", type: "uuid", role: "key" },
      {
        name: "customer_id",
        type: "public.customers",
        role: "relation",
        to: "public.customers",
      },
    ],
  },
];

/** Tables the diagram must tie with handles the nodes draw: a table with no key that is pointed at, a self-reference, and a key that is also a foreign key. */
export const AWKWARD: ExplorerTable[] = [
  {
    name: "tags",
    badges: [],
    columns: [{ name: "label", type: "string", role: "plain" }],
  },
  {
    name: "post_tags",
    badges: [],
    columns: [
      { name: "id", type: "string", role: "key" },
      { name: "tag", type: "tags", role: "relation", to: "tags" },
    ],
  },
  {
    name: "nodes",
    badges: [],
    columns: [
      { name: "id", type: "string", role: "key" },
      { name: "parent", type: "nodes", role: "relation", to: "nodes" },
    ],
  },
  {
    name: "node_details",
    badges: [],
    columns: [{ name: "node", type: "integer", role: "key", to: "nodes" }],
  },
];

export const DATABASE_URL = "/api/mockup/demo/database";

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
}

export async function press(key: string): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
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

let answerOfDatabase: () => Promise<object> = async () => ({
  tables: CONNECTED,
});

/** Answers the introspection of the connected database from now on, in place of the answer before. */
export function answerDatabase(answer: () => Promise<object>): void {
  answerOfDatabase = answer;
}

/** The cells of a row of a grid or of a node, as text, the icons' empty ones left out. */
export const cellsOf = (row: Element | null | undefined) =>
  [...(row?.querySelectorAll("td, span") ?? [])]
    .map((cell) => cell.textContent?.trim() ?? "")
    .filter((cell) => cell !== "");

export const databaseReads = () =>
  runtime().authFetch.mock.calls.filter(([url]) => url === DATABASE_URL).length;

export async function mount(state: Partial<MockupState>): Promise<void> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mountedRuntime = stubMockupRuntime({ spec: mockupSpec(), blocks: [] });
  answerDatabase(async () => ({ tables: CONNECTED }));
  runtime().intercept((url) =>
    url === DATABASE_URL ? answerOfDatabase() : undefined,
  );
  mountedViewer = await mountViewer();
  await viewer().publish("state", mockupState({ pages: PAGES, ...state }));
  await viewer().say({ type: "ready" });
}

export async function openExplorer(state: Partial<MockupState>): Promise<void> {
  await mount(state);
  await click(DATABASE_SEGMENT);
}

export async function openData(state: Partial<MockupState>): Promise<void> {
  await openExplorer(state);
  await click(DATA_VIEW);
}
