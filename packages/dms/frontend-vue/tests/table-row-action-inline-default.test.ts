// @vitest-environment jsdom
/**
 * Where a row's actions sit when `isVisible` is unset: the built-in details
 * and edit, and a custom action with a download target, are icons on the row;
 * every other action is an entry of the ⋯ menu. An explicit `isVisible`, true
 * or false, wins, and the actions column is as wide as the icons it holds.
 *
 * @packageDocumentation
 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, nextTick } from "vue";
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

type Row = { _id: string; name: string };
type RowActions = NonNullable<
  Parameters<typeof useTableColumns<Row>>[0]["rowActions"]
>;

const ROW = { _id: "r1", name: "Row one" };

beforeEach(() => {
  stubTableColumns();
});

afterEach(() => {
  unmountCells();
  vi.unstubAllGlobals();
});

const NONE: RowActions = {
  add: false,
  copyLink: false,
  delete: false,
  details: false,
  duplicate: false,
  edit: false,
};

function columnsFor(rowActions: RowActions) {
  return useTableColumns<Row>({
    data: computed(() => [ROW]),
    columns: [{ accessorKey: "name", header: "Name" }],
    rowIdKey: "_id",
    rowActions: { ...NONE, ...rowActions },
    emits: () => undefined,
    ui: computed(() => TABLE_STYLE_SLOTS),
  }).columns.value;
}

function actionsColumnSize(rowActions: RowActions): number {
  return defined(
    defined(columnsFor(rowActions).find((c) => c.id === "actions")).size,
  );
}

const actionsCell = (rowActions: RowActions) =>
  actionsCellOf(ROW, columnsFor(rowActions));

/** The labels of the icon buttons drawn on the row, not the ⋯ one. */
function rowIcons(host: HTMLElement): (string | null)[] {
  return [...host.querySelectorAll('button[id^="row-action-"]')].map((button) =>
    button.getAttribute("aria-label"),
  );
}

/** The labels of the entries the ⋯ menu lists once opened; none without a ⋯ button. */
async function menuEntries(host: HTMLElement): Promise<string[]> {
  const trigger = host.querySelector('[aria-haspopup="menu"]');
  if (trigger === null) return [];
  trigger.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
  return [...document.querySelectorAll('[role="menuitem"]')].map(
    (item) => item.textContent?.trim() ?? "",
  );
}

const API = { type: "api", url: "/x", successMessage: "Done" } as const;
const DOWNLOAD = { type: "download", url: "/export" } as const;

const SAVE: CustomRowAction = { label: "Save as PDF", target: DOWNLOAD };
const REMOVE: CustomRowAction = { label: "Remove", target: API };

const ICON_STEP = 36;

it("draws details and edit as row icons and keeps duplicate and delete in the menu when none declares isVisible (fails when an unset isVisible puts every action in the menu)", async () => {
  const host = renderCell(
    actionsCell({ details: true, edit: true, duplicate: true, delete: true }),
  );

  expect(rowIcons(host)).toEqual(["dms.button.details", "dms.button.edit"]);
  expect(await menuEntries(host)).toEqual([
    "dms.button.duplicate",
    "dms.button.delete",
  ]);
});

it("keeps copyLink, archive and restore in the menu by default (fails when the default turns every built-in inline)", async () => {
  const host = renderCell(
    actionsCell({ copyLink: true, archive: true, restore: true }),
  );

  expect(rowIcons(host)).toEqual([]);
  expect(await menuEntries(host)).toEqual([
    "dms.button.copy_link",
    "dms.button.archive",
    "dms.button.restore",
  ]);
});

it("puts edit back in the menu with isVisible: false (fails when the default overrides an explicit false)", async () => {
  const host = renderCell(
    actionsCell({ details: true, edit: { isVisible: false } }),
  );

  expect(rowIcons(host)).toEqual(["dms.button.details"]);
  expect(await menuEntries(host)).toEqual(["dms.button.edit"]);
});

it("draws an action inline with isVisible: true, whatever its default (fails when only details and edit can leave the menu)", async () => {
  const host = renderCell(
    actionsCell({ duplicate: { isVisible: true }, delete: true }),
  );

  expect(rowIcons(host)).toEqual(["dms.button.duplicate"]);
  expect(await menuEntries(host)).toEqual(["dms.button.delete"]);
});

it("draws a custom action with a download target inline and any other in the menu (fails when the download rule is missing or matches every target)", async () => {
  const host = renderCell(actionsCell({ custom: [SAVE, REMOVE] }));

  expect(rowIcons(host)).toEqual(["Save as PDF"]);
  expect(await menuEntries(host)).toEqual(["Remove"]);
});

it("keeps a download action in the menu with isVisible: false and lifts another with isVisible: true (fails when the explicit value loses to the target rule)", async () => {
  const host = renderCell(
    actionsCell({
      custom: [
        { ...SAVE, isVisible: false },
        { ...REMOVE, isVisible: true },
      ],
    }),
  );

  expect(rowIcons(host)).toEqual(["Remove"]);
  expect(await menuEntries(host)).toEqual(["Save as PDF"]);
});

it("draws no ⋯ button on a row whose actions are all icons (fails when the menu trigger stays with nothing in it)", () => {
  const host = renderCell(actionsCell({ details: true, edit: true }));

  expect(rowIcons(host)).toEqual(["dms.button.details", "dms.button.edit"]);
  expect(host.querySelector('[aria-haspopup="menu"]')).toBeNull();
});

it("sizes the actions column by the icons it holds, so the defaults and isVisible: false differ by one icon each (fails when the width counts only explicit isVisible: true)", () => {
  const menuOnly = actionsColumnSize({
    details: { isVisible: false },
    edit: { isVisible: false },
  });

  expect(actionsColumnSize({ details: true, edit: { isVisible: false } })).toBe(
    menuOnly + ICON_STEP,
  );
  expect(actionsColumnSize({ details: true, edit: true, delete: true })).toBe(
    menuOnly + 2 * ICON_STEP,
  );
  expect(
    actionsColumnSize({
      details: { isVisible: false },
      edit: { isVisible: false },
      custom: [SAVE, REMOVE],
    }),
  ).toBe(menuOnly + ICON_STEP);
});
