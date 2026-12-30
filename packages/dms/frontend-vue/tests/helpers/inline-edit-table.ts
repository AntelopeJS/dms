import { afterEach, beforeEach, expect, vi } from "vitest";
import { defineComponent } from "vue";
import {
  mountTableView,
  settleTable,
  tableViewRuntime,
} from "./table-view-runtime";
import type { ApiAnswer } from "./api-data-runtime";
import { tableViewColumn } from "../fixtures/tableViewColumn";
import { defined } from "./defined";
import { standInInput } from "./inline-edit-inputs";
import type { FormField } from "../../layers/dms-ui/app/composables/form/types/field";
import type { TableRowActionOptions } from "../../layers/dms-ui/app/types/table/base";

interface Product {
  _id: string;
  name: string;
  price: number;
  active: boolean;
  stock: number;
  title: string;
  category: string;
  status: string;
  locked: boolean;
}

interface Request {
  url: string;
  method?: string;
  query?: { id?: string };
  body?: Partial<Product>;
}

/** The server a mounted inline-edit table talks to, reset before each test. */
interface Backend {
  requests: Request[];
  /** One entry per row the table opened. */
  openedRows: true[];
  rows: Product[];
  /** Thrown by every edit while set. */
  refusal?: Error;
  /** While set, each `get` waits here until the test resolves it. */
  heldReads?: Array<() => void>;
  /** While set, each `list` waits here with the rows of its time. */
  heldLists?: Array<() => void>;
}

export const backend: Backend = { requests: [], openedRows: [], rows: [] };

const apps: Array<{ unmount: () => void }> = [];

const product = (id: string, extra: Partial<Product> = {}): Product => ({
  _id: id,
  name: `Product ${id}`,
  price: 100,
  active: true,
  stock: 4,
  title: "Title",
  category: "Furniture",
  status: "draft",
  locked: false,
  ...extra,
});

export const writes = () =>
  backend.requests.filter((request) => request.method === "PUT");

export const field = (
  id: string,
  componentName: string,
  extra: Partial<FormField> = {},
): FormField => ({
  id,
  type: "string",
  component: { componentName, options: {} },
  ...extra,
});

export const EDIT_FIELDS: FormField[] = [
  field("name", "dms-input-text"),
  field("price", "dms-input-number", { type: "number" }),
  field("active", "dms-input-switch", { type: "boolean" }),
  field("stock", "dms-input-number", {
    type: "number",
    disabledWhen: { field: "active", in: [false] },
  }),
  field("title", "dms-input-text", { localized: true }),
  field("category", "dms-relation-select", { type: "relation" }),
  field("status", "dms-input-select", { type: "select" }),
];

const COLUMNS = [
  "name",
  "price",
  "active",
  "stock",
  "title",
  "category",
  "status",
].map((id) => tableViewColumn(id, { enableSorting: false }, "string"));

export const editForm = (fields: FormField[] = EDIT_FIELDS) => ({
  componentName: "Form",
  options: { componentId: "products-edit", pageId: "products", fields },
});

export const OPEN_ROW_ACTION: TableRowActionOptions = {
  edit: true,
  custom: [
    {
      label: "Open",
      isDefault: true,
      target: {
        type: "drawer",
        direction: "right",
        component: { componentName: "Panel" },
      },
    },
  ],
};

/** An answer, kept in `held` while the test holds the reads of its kind. */
const answerOrHold = (
  answer: ApiAnswer,
  held: Array<() => void> | undefined,
): ApiAnswer | Promise<ApiAnswer> =>
  held
    ? new Promise<ApiAnswer>((resolve) => held.push(() => resolve(answer)))
    : answer;

/**
 * Registers the hooks of a test file that mounts TableViews with
 * `inlineEdit` against {@link backend}: three products, `p2` inactive and
 * `p3` locked.
 */
export function useInlineEditTable(): void {
  beforeEach(async () => {
    backend.requests = [];
    backend.openedRows = [];
    backend.refusal = undefined;
    backend.heldReads = undefined;
    backend.heldLists = undefined;
    backend.rows = [
      product("p1", { price: 120 }),
      product("p2", { price: 35, active: false }),
      product("p3", { price: 80, locked: true }),
    ];
    localStorage.clear();
    await tableViewRuntime(
      async (url: string, options?: Omit<Request, "url">) => {
        backend.requests.push({
          url,
          method: options?.method,
          query: options?.query,
          body: options?.body,
        });
        const row = backend.rows.find(
          (entry) => entry._id === options?.query?.id,
        );
        if (url.endsWith("/list"))
          return answerOrHold(
            {
              results: backend.rows.map((entry) => ({ ...entry })),
              total: backend.rows.length,
              offset: 0,
              limit: 10,
            },
            backend.heldLists,
          );
        if (url.endsWith("/get"))
          return answerOrHold({ ...row }, backend.heldReads);
        if (url.endsWith("/edit")) {
          if (backend.refusal) throw backend.refusal;
          Object.assign(defined(row), options?.body);
        }
        return {};
      },
    );
    vi.stubGlobal(
      "resolveDmsComponent",
      (name: string) =>
        standInInput(name) ?? defineComponent({ render: () => null }),
    );
    vi.stubGlobal("useOverlay", () => ({
      create: () => ({
        open: () => {
          backend.openedRows.push(true);
          return new Promise<void>(() => {});
        },
        close: () => {},
        patch: () => {},
      }),
    }));
    vi.stubGlobal("findPageRoute", () => undefined);
  });

  afterEach(() => {
    apps.splice(0).forEach((app) => app.unmount());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });
}

export async function mount(
  overrides: Parameters<typeof mountTableView>[0] = {},
): Promise<HTMLElement> {
  const { app, container } = await mountTableView({
    location: "/api/products",
    columns: COLUMNS,
    labelKey: "name",
    inlineEdit: true,
    formComponents: { edit: editForm() },
    rowActions: OPEN_ROW_ACTION,
    ...overrides,
  });
  apps.push(app);
  document.body.append(container);
  await import("../../layers/dms-ui/app/entries/components/table/InlineEditCell");
  await settleTable();
  return container;
}

export const cellOf = (host: HTMLElement, rowId: string, columnId: string) =>
  host.querySelector<HTMLElement>(
    `tr[data-row-id="${rowId}"] [data-inline-edit-cell="${columnId}"]`,
  );

export const plainCell = (host: HTMLElement, rowId: string, text: string) =>
  [...host.querySelectorAll(`tr[data-row-id="${rowId}"] td`)].find((cell) =>
    cell.textContent?.includes(text),
  );

export const display = (host: HTMLElement, rowId: string, columnId: string) =>
  defined(
    cellOf(host, rowId, columnId)?.querySelector<HTMLElement>(
      '[data-inline-edit="display"]',
    ),
  );

export const inputOf = (host: HTMLElement, rowId: string, columnId: string) =>
  defined(cellOf(host, rowId, columnId)?.querySelector("input"));

export const textOf = (host: HTMLElement, rowId: string, columnId: string) =>
  cellOf(host, rowId, columnId)?.textContent?.trim();

export const type = async (input: HTMLInputElement, value: string) => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await settleTable();
};

export const press = async (target: HTMLElement, key: string) => {
  target.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  await settleTable();
};

export async function openCell(
  host: HTMLElement,
  rowId: string,
  columnId: string,
) {
  display(host, rowId, columnId).click();
  await settleTable();
  const input = inputOf(host, rowId, columnId);
  await vi.waitFor(() => expect(document.activeElement).toBe(input));
  return input;
}

/** Resolves the held `get` answers in the order given, settling after each. */
export async function release(order: number[]): Promise<void> {
  const held = defined(backend.heldReads);
  for (const index of order) {
    defined(held[index])();
    await settleTable();
  }
}
