// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  cellAt,
  COLUMNS,
  fakeRoute,
  matrixColumn,
  matrixRuntime,
  matrixTeardown,
  mountMatrix,
  press,
  ROWS,
  settle,
  words,
  type FakeRoute,
} from "./helpers/matrix-runtime";
import { saveBarOf } from "./helpers/matrix-assertions";

let route: FakeRoute;
const apps: { unmount: () => void }[] = [];

async function mount(overrides: Parameters<typeof mountMatrix>[0] = {}) {
  const mounted = await mountMatrix(overrides);
  apps.push(mounted.app);
  return mounted.container;
}

async function setUp(locale?: string) {
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  document.cookie = "dms-preferences=; path=/; max-age=0";
  route = fakeRoute();
  await matrixRuntime(route, locale);
}

function clickButton(host: HTMLElement, selector: string) {
  const button = host.querySelector(selector);
  if (!(button instanceof HTMLElement)) throw new Error(`Missing ${selector}`);
  button.click();
}

const editorOf = (host: HTMLElement) =>
  host.querySelector("[data-cell-editor]");

afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount());
  document.body.replaceChildren();
  matrixTeardown();
});

describe("the values a Matrix draws", () => {
  it("writes each value through its DataType in the user's language (fails when a cell shows the raw value or ignores the locale)", async () => {
    await setUp("en-GB");
    const english = await mount();
    expect(cellAt(english, "r1", "price").textContent).toBe("€649.00");
    expect(cellAt(english, "r1", "added").textContent).toBe("12 Mar 2026");
    apps.pop()?.unmount();
    await setUp("fr-FR");
    const french = await mount();
    expect(cellAt(french, "r1", "price").textContent).toMatch(/^649,00\s€$/);
    expect(cellAt(french, "r1", "added").textContent).toBe("12 mars 2026");
  });

  it("names each cell by its column, its row and the value it shows (fails when a screen reader gets no value or no row)", async () => {
    await setUp();
    const host = await mount();
    expect(cellAt(host, "r1", "price").getAttribute("aria-label")).toBe(
      words("dms.matrix.cell_value", {
        column: "Price",
        row: "Oak standing desk",
        value: "€649.00",
      }),
    );
  });

  it("names a select cell by its option's label, which its pill draws (fails when a pill's label reads as no text and the stored value is named)", async () => {
    await setUp();
    route.rows = [{ ...ROWS[0], state: "on" }];
    const host = await mount({
      columns: [
        ...COLUMNS,
        matrixColumn("state", "select", "dms-input-select", {
          header: "State",
          options: {
            items: [{ value: "on", label: "On sale", textColor: "success" }],
          },
        }),
      ],
    });
    expect(cellAt(host, "r1", "state").getAttribute("aria-label")).toBe(
      words("dms.matrix.cell_value", {
        column: "State",
        row: "Oak standing desk",
        value: "On sale",
      }),
    );
  });

  it("tints a cell by the tone its row gives it and no other cell (fails when $cells tones are ignored or leak to the row)", async () => {
    await setUp();
    route.rows = [
      { ...ROWS[0], $cells: { stock: { tone: "warning" } } },
      { ...ROWS[1] },
    ];
    const host = await mount();
    expect(cellAt(host, "r1", "stock").className).toContain("bg-warning/12");
    expect(cellAt(host, "r1", "name").className).not.toContain("bg-warning/12");
    expect(cellAt(host, "r2", "stock").className).not.toContain(
      "bg-warning/12",
    );
  });
});

describe("the cells a Matrix does not edit", () => {
  it("opens no editor on a cell the route shuts, nor in a column marked editable: false (fails when $cells readOnly or the column's editable flag is ignored)", async () => {
    await setUp();
    route.rows = [
      { ...ROWS[0], $cells: { price: { readOnly: true } } },
      { ...ROWS[1] },
    ];
    const host = await mount();
    const shut = cellAt(host, "r1", "price");
    expect(shut.getAttribute("aria-disabled")).toBe("true");
    press(shut, "Enter");
    shut.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await settle();
    expect(editorOf(host)).toBeNull();
    const column = cellAt(host, "r2", "stock");
    expect(column.getAttribute("aria-disabled")).toBe("true");
    press(column, "F2");
    await settle();
    expect(editorOf(host)).toBeNull();
    expect(
      cellAt(host, "r2", "price").getAttribute("aria-disabled"),
    ).toBeNull();
  });

  it("is read-only for a role without the edit grant: no saveUrl opens no editor on Enter or a double-click and draws no save bar (fails when the editor opens without a saveUrl)", async () => {
    await setUp();
    const host = await mount({ saveUrl: undefined, saveMode: "staged" });
    const name = cellAt(host, "r1", "name");
    expect(name.getAttribute("aria-disabled")).toBe("true");
    press(name, "Enter");
    name.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    await settle();
    expect(editorOf(host)).toBeNull();
    expect(saveBarOf(host)).toBeNull();
    expect(name.textContent).toBe("Oak standing desk");
  });
});

describe("what a Matrix keeps of its table", () => {
  it("sends the toolbar search to the list route (fails when the table's search is not wired through)", async () => {
    await setUp();
    const host = await mount();
    clickButton(host, 'button[aria-label="dms.table.search_open"]');
    await settle();
    const search = host.querySelector("input");
    if (!(search instanceof HTMLInputElement))
      throw new Error("No search field");
    search.value = "oak";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 700));
    await settle();
    expect(route.listQueries().at(-1)).toMatchObject({ search: "oak" });
  });

  it("sends a status tab's filter to the list route (fails when the table's tabs are not wired through)", async () => {
    await setUp();
    const host = await mount({
      tabs: [
        { id: "all", label: "All" },
        {
          id: "low",
          label: "Low stock",
          filter: { accessorKey: "stock", mode: "is", value: "2" },
        },
      ],
    });
    const tab = [...host.querySelectorAll("button, a")].find((element) =>
      element.textContent?.trim().startsWith("Low stock"),
    );
    if (!(tab instanceof HTMLElement)) throw new Error("No Low stock tab");
    tab.click();
    await settle();
    expect(route.listQueries().at(-1)).toMatchObject({ filter_stock: "is:2" });
  });
});
