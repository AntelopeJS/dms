// @vitest-environment jsdom
/**
 * A row's actions are named after the row: a custom action's label fills its
 * `{field}` braces from the row ("Translate {name}"), and the ⋯ button opening
 * the row's menu has an accessible name — "Actions for <label>" by default,
 * or the table's own `rowActions.menuLabel`. An action whose rule keeps it off
 * the row says why when it declares a `disabledReason`, and is hidden
 * otherwise.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, nextTick, type VNode } from "vue";
import { useTableColumns } from "../layers/dms-ui/app/entries/composables/table/useTableColumns";
import type { CustomRowAction } from "../layers/dms-ui/app/types/row-action";
import { TABLE_STYLE_SLOTS } from "./fixtures/tableStyleSlots";
import { defined } from "./helpers/defined";
import {
  actionsCellOf,
  renderCell,
  stubTableColumns,
  unmountCells,
} from "./helpers/table-columns";

type Row = { _id: string; name: string; code: string };

const ROW = { _id: "fr", name: "Français", code: "fr" };

const translateKey = (key: string, params: Record<string, string> = {}) =>
  Object.keys(params).length > 0 ? `${key}(${JSON.stringify(params)})` : key;

beforeEach(() => {
  stubTableColumns({
    useI18n: () => ({ t: translateKey }),
    useTranslation: () => ({
      processI18n: (
        key: string,
        params?: Parameters<typeof translateKey>[1],
      ) =>
        key.startsWith("$") ? translateKey(key.slice(1), params ?? {}) : key,
    }),
  });
});

afterEach(() => {
  unmountCells();
  vi.unstubAllGlobals();
});

interface ActionsCellOptions {
  custom: CustomRowAction[];
  menuLabel?: string;
  labelKey?: string;
}

function actionsCell({ custom, menuLabel, labelKey }: ActionsCellOptions) {
  const { columns } = useTableColumns<Row>({
    data: computed(() => [ROW]),
    columns: [{ accessorKey: "name", header: "Name" }],
    rowIdKey: "_id",
    rowActions: {
      add: false,
      copyLink: false,
      delete: false,
      details: false,
      duplicate: false,
      edit: false,
      custom,
      menuLabel,
    },
    labelKey,
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
  });
  return defined(actionsCellOf(ROW, columns.value));
}

function menuButtonProps(cell: VNode) {
  const button = renderCell(cell).querySelector('[aria-haspopup="menu"]');
  expect(button).not.toBeNull();
  return { "aria-label": button?.getAttribute("aria-label") };
}

const MENU_ACTION = {
  label: "Remove",
  target: { type: "api", url: "/x", successMessage: "Removed" },
} satisfies CustomRowAction;

it("names the ⋯ button after the row's label field by default", () => {
  const cell = actionsCell({ custom: [MENU_ACTION], labelKey: "name" });
  expect(menuButtonProps(cell)["aria-label"]).toBe(
    'dms.table.row_actions_for({"label":"Français"})',
  );
});

it("names the ⋯ button generically without a label field", () => {
  const cell = actionsCell({ custom: [MENU_ACTION] });
  expect(menuButtonProps(cell)["aria-label"]).toBe("dms.table.row_actions");
});

it("names the ⋯ button with menuLabel, filled from the row", () => {
  const literal = actionsCell({
    custom: [MENU_ACTION],
    menuLabel: "Actions for {name} ({code})",
  });
  expect(menuButtonProps(literal)["aria-label"]).toBe(
    "Actions for Français (fr)",
  );
  const key = actionsCell({
    custom: [MENU_ACTION],
    menuLabel: "$dms_lang.languages.menu",
  });
  expect(menuButtonProps(key)["aria-label"]).toContain(
    'dms_lang.languages.menu({"_id":"fr","name":"Français"',
  );
});

it("fills a custom action's label from the row, inline and in the menu", async () => {
  const cell = actionsCell({
    custom: [
      {
        label: "Translate {name}",
        isVisible: true,
        showLabel: true,
        target: { type: "page", url: "/lang?locale={code}" },
      },
      {
        label: "$dms_lang.languages.remove",
        target: { type: "api", url: "/x", successMessage: "Removed" },
      },
      {
        label: "Keep {unknown} as written",
        target: { type: "api", url: "/y", successMessage: "Kept" },
      },
    ],
  });
  const host = renderCell(cell);
  const inline = host.querySelector('[aria-label="Translate Français"]');
  expect(inline?.textContent).toBe("Translate Français");
  const menu = defined(host.querySelector('[aria-haspopup="menu"]'));
  menu.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  const items = [...document.querySelectorAll('[role="menuitem"]')];
  expect(items.map((item) => item.textContent?.trim())).toEqual([
    expect.stringContaining('dms_lang.languages.remove({"_id":"fr"'),
    "Keep {unknown} as written",
  ]);
});

const LOCKED = { field: "code", notEquals: "fr" } as const;

async function openMenu(cell: VNode) {
  const host = renderCell(cell);
  defined(host.querySelector('[aria-haspopup="menu"]')).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  return [...document.querySelectorAll('[role="menuitem"]')];
}

it("keeps a rule-blocked action in the menu, disabled, with its reason filled from the row", async () => {
  const items = await openMenu(
    actionsCell({
      custom: [
        MENU_ACTION,
        {
          label: "Rename",
          rule: LOCKED,
          disabledReason: "{name} is the default language",
          target: { type: "api", url: "/rename", successMessage: "Renamed" },
        },
      ],
    }),
  );
  const rename = items.find((item) => item.textContent?.includes("Rename"));
  expect(rename?.getAttribute("aria-disabled")).toBe("true");
  expect(rename?.textContent).toContain("Français is the default language");
});

it("keeps a rule-blocked inline action on the row, disabled, its reason shown on focus", async () => {
  const host = renderCell(
    actionsCell({
      custom: [
        {
          label: "Rename",
          isVisible: true,
          showLabel: true,
          rule: LOCKED,
          disabledReason: "Locked",
          target: { type: "api", url: "/rename", successMessage: "Renamed" },
        },
      ],
    }),
  );
  const rename = host.querySelector<HTMLButtonElement>('[aria-label="Rename"]');
  expect(rename?.disabled).toBe(true);
  const wrapper = rename?.parentElement;
  expect(wrapper?.getAttribute("tabindex")).toBe("0");
  wrapper?.dispatchEvent(new FocusEvent("focus"));
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  expect(document.body.textContent).toContain("Locked");
});

it("hides a rule-blocked action that gives no reason", async () => {
  const items = await openMenu(
    actionsCell({
      custom: [
        MENU_ACTION,
        {
          label: "Rename",
          rule: LOCKED,
          target: { type: "api", url: "/rename", successMessage: "Renamed" },
        },
      ],
    }),
  );
  expect(items.map((item) => item.textContent?.trim())).toEqual(["Remove"]);
});

it("opens the ⋯ menu by keyboard on its first entry, then by click, and gives the focus back to its button on Escape (fails when the first opening skips the entry or drops the focus)", async () => {
  const host = renderCell(actionsCell({ custom: [MENU_ACTION] }));
  const button = () =>
    defined(
      host.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]'),
    );
  const isExpanded = () => button().getAttribute("aria-expanded");
  const press = (key: string) =>
    document.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
    );

  expect(isExpanded()).toBe("false");
  button().focus();
  press("Enter");
  await vi.waitFor(() => {
    expect(isExpanded()).toBe("true");
    expect(document.activeElement?.textContent?.trim()).toBe("Remove");
  });
  press("Escape");
  await vi.waitFor(() => {
    expect(isExpanded()).toBe("false");
    expect(document.activeElement).toBe(button());
  });

  button().click();
  await vi.waitFor(() => expect(isExpanded()).toBe("true"));
});
