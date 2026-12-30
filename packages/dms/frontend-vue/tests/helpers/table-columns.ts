import {
  computed,
  createApp,
  h,
  isVNode,
  nextTick,
  ref,
  shallowRef,
  watch,
  watchEffect,
  type App,
  type VNode,
} from "vue";
import { vi } from "vitest";
import {
  createTable,
  getCoreRowModel,
  type ColumnDef,
} from "@tanstack/vue-table";
import UApp from "@nuxt/ui/components/App.vue";
import UTooltip from "@nuxt/ui/components/Tooltip.vue";
import * as ruleEvaluator from "../../layers/dms-core/app/utils/row-action-rule-evaluator";
import * as colors from "../../layers/dms-core/app/types/color";
import * as buttons from "../../layers/dms-core/app/types/button";
import * as sizes from "../../layers/dms-core/app/types/size";
import {
  isFunction,
  isString,
} from "../../layers/dms-core/app/utils/type-check";

const mounted: App[] = [];

export interface TableColumnGlobals {
  useI18n?: () => object;
  useTranslation?: () => object;
  useDmsAppConfig?: () => object;
  defineShortcuts?: () => void;
  resolveDmsComponent?: () => undefined;
}

/** Stubs the auto-imported globals `useTableColumns` and `useTable` read, with caller overrides. */
export function stubTableColumns(overrides?: TableColumnGlobals): void {
  const globals = {
    ...ruleEvaluator,
    ...colors,
    ...buttons,
    ...sizes,
    computed,
    ref,
    watch,
    watchEffect,
    shallowRef,
    h,
    isString,
    useI18n: () => ({ t: (key: string) => key }),
    useDmsRouter: () => ({ push: vi.fn() }),
    useToast: () => ({ add: vi.fn() }),
    useDmsAppConfig: () => ({
      ui: { icons: { ellipsis: "i-ellipsis" } },
    }),
    useTranslation: () => ({
      processI18n: (key: string) => key,
    }),
    useConfirm: () => ({ confirm: vi.fn() }),
    useAuthFetch: () => ({ $authFetch: vi.fn() }),
    useDataTypes: () => ({ getDataType: () => undefined }),
    ...overrides,
  };
  for (const [name, value] of Object.entries(globals)) {
    vi.stubGlobal(name, value);
  }
}

/** Renders the `"actions"` cell VNode for `row` using `columns`. */
export function actionsCellOf<Row extends { _id: string }>(
  row: Row,
  columns: ColumnDef<Row>[],
): VNode | null {
  const table = createTable<Row>({
    data: [row],
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (entry) => entry._id,
    state: {},
    onStateChange: () => undefined,
    renderFallbackValue: null,
  });
  const context = table
    .getRowModel()
    .rows[0]?.getAllCells()
    .find((entry) => entry.column.id === "actions")
    ?.getContext();
  const cell = columns.find((entry) => entry.id === "actions")?.cell;
  if (!context || !isFunction(cell))
    throw new Error("the table has no actions cell");
  const rendered: unknown = cell(context);
  if (rendered === null) return null;
  if (!isVNode(rendered)) throw new Error("the actions cell is not a VNode");
  return rendered;
}

/** Mounts a cell VNode inside `UApp` with `UTooltip` registered. */
export function renderCell(cell: VNode | null): HTMLElement {
  const app = createApp({ render: () => h(UApp, null, () => cell) });
  app.component("UTooltip", UTooltip);
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  mounted.push(app);
  return host;
}

/** Opens the ⋯ actions menu inside `host` and returns its rendered menu items. */
export async function openMenuItems(host: HTMLElement): Promise<Element[]> {
  const trigger = host.querySelector('[aria-haspopup="menu"]');
  if (trigger === null) return [];
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  return [...document.querySelectorAll('[role="menuitem"]')];
}

/** Unmounts every cell rendered with {@link renderCell} and clears the document body. */
export function unmountCells(): void {
  mounted.splice(0).forEach((app) => app.unmount());
  document.body.replaceChildren();
}
