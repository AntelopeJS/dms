import * as vue from "vue";
import { vi } from "vitest";
import { engine, mountInBrowser, type ApiAnswer } from "./api-data-runtime";
import { tableViewRuntime, settleTable } from "./table-view-runtime";
import { UButton, UIcon, UInput } from "./mockup-ui-stubs";
import { ULink } from "./mockup-ui-stand-ins";
import type { ConfirmOptions } from "../../layers/dms-ui/app/composables/confirm/types";
import type { JsonValue } from "../../layers/dms-core/app/types/json";
import type { ComponentOptionsData } from "../../layers/dms-core/app/types/component";
import type { MatrixSaveRequest } from "../../layers/dms-ui/app/types/matrix.generated";
import type {
  BlockConflictMode,
  BlockSaveMode,
} from "../../layers/dms-ui/app/types/block-save.generated";
import type { MatrixColumn } from "../../layers/dms-ui/app/entries/composables/matrix/matrixContext";
import type { TableViewTab } from "../../layers/dms-ui/app/composables/table-view/types/config";
import { parse } from "../../layers/dms-core/app/utils/stringTypeParser";
import { resetUnsavedChanges } from "../../layers/dms-ui/app/entries/composables/unsaved-changes/registry";
import { defined } from "./defined";
import { words } from "./block-save-wiring";

export { words };

export const LIST_URL = "/api/inventory";
export const SAVE_URL = "/api/inventory/save";

/** A column of the served options: its DataType, and the input that edits it. */
export function matrixColumn(
  id: string,
  type: string,
  input: string,
  extra: {
    header?: string;
    editable?: boolean;
    isVisible?: boolean;
    options?: ComponentOptionsData;
  } = {},
): MatrixColumn {
  return {
    id,
    accessorKey: id,
    header: extra.header ?? id,
    listable: true,
    enableSorting: true,
    ...(extra.editable !== undefined && { editable: extra.editable }),
    ...(extra.isVisible !== undefined && { isVisible: extra.isVisible }),
    type: {
      id: type,
      compareModes: [],
      filterComponents: {},
      inputComponent: {
        componentName: input,
        ...(extra.options !== undefined && { options: extra.options }),
      },
    },
  };
}

/** The columns of the inventory grid every Matrix test draws. */
export const COLUMNS = [
  matrixColumn("name", "string", "dms-input-text", { header: "Name" }),
  matrixColumn("price", "price", "dms-input-number", {
    header: "Price",
    options: { unit: "major" },
  }),
  matrixColumn("stock", "number", "dms-input-number", {
    header: "Stock",
    editable: false,
  }),
  matrixColumn("added", "date", "dms-date-picker", { header: "Added" }),
];

/** A row the list route answers: values by column id, `$cells` included. */
export type FakeRow = Record<string, JsonValue>;

export const ROWS: FakeRow[] = [
  {
    _id: "r1",
    name: "Oak standing desk",
    price: 649,
    stock: 12,
    added: "2026-03-12",
  },
  {
    _id: "r2",
    name: "Pine bookshelf",
    price: 189,
    stock: 2,
    added: "2026-04-02",
  },
  {
    _id: "r3",
    name: "Walnut stool",
    price: 95,
    stock: 40,
    added: "2026-05-20",
  },
];

/** What a test changes of the served options. */
export interface MatrixProps {
  saveUrl?: string;
  saveMode?: BlockSaveMode;
  review?: boolean;
  conflicts?: BlockConflictMode;
  columns?: MatrixColumn[];
  tabs?: TableViewTab[];
}

/** What the save route answers, as the fetch hands it to the grid. */
export type SaveAnswer = ApiAnswer;

/** A request the fake route received. */
export interface Request {
  url: string;
  query?: Record<string, JsonValue>;
  body?: MatrixSaveRequest & { conflicts?: string };
}

export interface ToastCall {
  title?: string;
  color?: string;
  actions?: { label: string; onClick: () => void }[];
}

/** An `<input>` standing for a DMS input: it emits its text, or its number for a number input. */
const TextInput = vue.defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      vue.h("input", {
        value: props.modelValue,
        onInput: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", event.target.value),
      });
  },
});

const NumberInput = vue.defineComponent({
  props: { modelValue: { type: [String, Number], default: "" } },
  emits: ["update:modelValue"],
  setup(props, { emit }) {
    return () =>
      vue.h("input", {
        value: props.modelValue,
        onInput: (event: Event) =>
          event.target instanceof HTMLInputElement &&
          emit("update:modelValue", Number(event.target.value)),
      });
  },
});

const FormField = vue.defineComponent({
  props: { label: { type: String, default: "" } },
  setup(props, { slots }) {
    return () => vue.h("div", [vue.h("label", props.label), slots.default?.()]);
  },
});

/** The route a Matrix reads and saves through, and what the grid asked of it. */
export interface FakeRoute {
  requests: Request[];
  /** The save requests, in order. */
  saves: () => NonNullable<Request["body"]>[];
  /** What the list route answers. */
  rows: FakeRow[];
  /** What the save route answers; each answer may be a promise. */
  onSave: (
    request: NonNullable<Request["body"]>,
  ) => SaveAnswer | Promise<SaveAnswer>;
  /** The queries sent to the list route. */
  listQueries: () => Record<string, JsonValue>[];
}

export function fakeRoute(): FakeRoute {
  const requests: Request[] = [];
  const route: FakeRoute = {
    requests,
    rows: ROWS.map((row) => ({ ...row })),
    onSave: () => ({}),
    saves: () =>
      requests.flatMap((request) => (request.body ? [request.body] : [])),
    listQueries: () =>
      requests.flatMap((request) =>
        request.url === LIST_URL && request.query ? [request.query] : [],
      ),
  };
  return route;
}

/** Everything a test reads of the toasts, dialogs and shortcuts the block reached. */
export interface Outputs {
  toasts: ToastCall[];
  dialogs: ConfirmOptions[];
  shortcuts: Record<string, { handler: () => void }>[];
}

/** Stubs the globals a Matrix reaches, over the table view's runtime. */
export async function matrixRuntime(
  route: FakeRoute,
  locale = "en-GB",
): Promise<Outputs> {
  const outputs: Outputs = { toasts: [], dialogs: [], shortcuts: [] };
  await tableViewRuntime(
    async (
      url: string,
      options?: { query?: Record<string, JsonValue>; body?: Request["body"] },
    ) => {
      route.requests.push({ url, query: options?.query, body: options?.body });
      if (url === SAVE_URL) return route.onSave(defined(options?.body));
      return { results: route.rows, total: route.rows.length };
    },
  );
  const i18n = {
    t: words,
    te: () => false,
    locale: vue.ref(locale),
  };
  vi.stubGlobal("useDmsApp", () => ({ $i18n: i18n }));
  vi.stubGlobal("useI18n", () => i18n);
  vi.stubGlobal("parse", parse);
  vi.stubGlobal("useToast", () => ({
    add: (toast: ToastCall) => {
      outputs.toasts.push(toast);
      return { id: outputs.toasts.length };
    },
    remove: () => undefined,
  }));
  vi.stubGlobal("useOverlay", () => ({
    create: (
      _component: vue.Component,
      { props }: { props: ConfirmOptions },
    ) => ({
      open: async () => {
        outputs.dialogs.push(props);
        return true;
      },
    }),
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    resolveError: () => ({ message: "request failed", severity: "error" }),
    presentError: () => undefined,
  }));
  vi.stubGlobal(
    "defineShortcuts",
    (config: (typeof outputs.shortcuts)[number]) => {
      outputs.shortcuts.push(config);
    },
  );
  vi.stubGlobal("resolveDmsComponent", (name: string) =>
    name === "dms-input-number" ? NumberInput : TextInput,
  );
  Element.prototype.scrollIntoView = () => undefined;
  return outputs;
}

export function matrixTeardown(): void {
  resetUnsavedChanges();
  vi.unstubAllGlobals();
}

/** The served options of an inventory Matrix, over `overrides`. */
function servedOptions(overrides: MatrixProps) {
  return {
    componentId: "inventory",
    pageId: "stock",
    location: LIST_URL,
    formComponents: {},
    columns: COLUMNS,
    labelKey: "name",
    searchable: true,
    source: {
      fetchUrl: LIST_URL,
      capabilities: { search: true, sort: true, paginate: true, filter: true },
    },
    saveUrl: SAVE_URL,
    ...overrides,
  };
}

/** Mounts `MatrixBlock` as a page does, over its served options. */
export async function mountMatrix(overrides: MatrixProps = {}) {
  const { default: MatrixBlock } =
    await import("../../layers/dms-ui/app/components/blocks/MatrixBlock.vue");
  const { default: TableView } =
    await import("../../layers/dms-ui/app/components/table-view/TableView.vue");
  const { default: SaveBar } =
    await import("../../layers/dms-ui/app/components/save-bar/SaveBar.vue");
  const { default: register } =
    await import("../../layers/dms-ui/app/plugins/register");
  const { default: registerDisplays } =
    await import("../../layers/dms-ui/app/plugins/table-view-displays");
  const registrations: unknown[] = [];
  const mounted = mountInBrowser(
    vue.defineComponent({
      setup: () => () =>
        vue.h(
          vue.Suspense,
          {},
          { default: () => vue.h(MatrixBlock, servedOptions(overrides)) },
        ),
    }),
    (app) =>
      app.runWithContext(() => {
        app
          .component("UButton", UButton)
          .component("ULink", ULink)
          .component("UIcon", UIcon)
          .component("UInput", UInput)
          .component("UFormField", FormField)
          .component("DmsTableView", TableView)
          .component("DmsSaveBar", SaveBar);
        registrations.push(register(engine.useDmsApp()));
        registrations.push(registerDisplays(engine.useDmsApp()));
      }),
  );
  document.body.append(mounted.container);
  await Promise.all(registrations);
  await settle();
  return mounted;
}

/** Lets the list answer, the debounced search fire and the grid draw. */
export async function settle(times = 3): Promise<void> {
  for (let turn = 0; turn < times; turn++) await settleTable();
}

/** The focusable element of the cell at `row` (an id) and `column`. */
export function cellAt(
  host: HTMLElement,
  rowId: string,
  columnId: string,
): HTMLElement {
  const found = host.querySelector(
    `[data-matrix-cell][data-row-id="${rowId}"][data-column-id="${columnId}"]`,
  );
  if (!(found instanceof HTMLElement))
    throw new Error(`No cell at ${rowId}/${columnId}`);
  return found;
}

export function press(
  target: Element,
  key: string,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
}

/** Opens the editor of a cell with a double-click, types `text` in it and presses Enter. */
export async function typeInto(
  host: HTMLElement,
  rowId: string,
  columnId: string,
  text: string,
): Promise<void> {
  cellAt(host, rowId, columnId).dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true }),
  );
  await settle();
  const input = host.querySelector("[data-cell-editor] input");
  if (!(input instanceof HTMLInputElement))
    throw new Error("The editor drew no input");
  input.value = text;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  press(input, "Enter");
  await settle();
}
