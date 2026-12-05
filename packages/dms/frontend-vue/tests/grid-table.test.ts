// @vitest-environment jsdom
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { compile } from "tailwindcss";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defineComponent, h, type App } from "vue";
import GridTable from "../layers/dms-ui/app/components/grid-table/GridTable.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;
const require = createRequire(import.meta.url);

/**
 * Compiles the Tailwind classes of `elements` into a stylesheet on the
 * document, each class renamed to a plain alias on the elements and in the
 * rules, since jsdom matches no escaped Tailwind selector.
 */
async function applyTailwind(elements: Element[]): Promise<void> {
  const compiler = await compile(
    '@import "tailwindcss/theme.css"; @import "tailwindcss/utilities.css";',
    {
      base: process.cwd(),
      loadStylesheet: async (id: string, base: string) => {
        const path = require.resolve(id);
        return { path, base, content: await readFile(path, "utf8") };
      },
    },
  );
  const classes = [
    ...new Set(elements.flatMap((element) => [...element.classList])),
  ];
  let css = compiler.build(classes);
  classes.forEach((name, index) => {
    css = css.replaceAll(
      `.${name.replaceAll(/[^\w-]/g, (char) => `\\${char}`)}`,
      `.tw${index}`,
    );
    for (const element of elements) {
      if (element.classList.contains(name))
        element.classList.replace(name, `tw${index}`);
    }
  });
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
}

interface RowProps {
  "data-asset-id"?: string;
  tabindex?: number;
  "aria-selected"?: boolean;
  draggable?: boolean;
  onClick?: (event: MouseEvent) => void;
  onDblclick?: (event: MouseEvent) => void;
  onDragstart?: (event: Event) => void;
  onDragend?: (event: Event) => void;
  onKeydown?: (event: KeyboardEvent) => void;
}

interface TableProps {
  role?: string;
  "aria-label"?: string;
  class?: string;
  onKeydown?: (event: KeyboardEvent) => void;
}

interface GridMount {
  table?: TableProps;
  row?: RowProps;
  thead?: boolean;
  thClass?: string;
}

function mount({ table = {}, row = {}, thead = false, thClass }: GridMount) {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp(
    defineComponent({
      setup: () => () =>
        h(GridTable, table, {
          thead: thead
            ? () =>
                h("tr", [h("th", { class: thClass }, "Name"), h("th", "Size")])
            : undefined,
          tbody: () => h("tr", row, [h("td", "photo.png")]),
        }),
    }),
  );
  app.mount(host);
  return host;
}

beforeEach(() => {
  vi.stubGlobal("useDmsAppConfig", () => ({}));
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
  document.head.replaceChildren();
  vi.unstubAllGlobals();
});

describe("DmsGridTable", () => {
  it("carries the static gridTable atom marker the design-system lint reads", () => {
    const table = defined(mount({}).querySelector("table"));

    expect(table.getAttribute("data-dms-atom")).toBe("gridTable");
  });

  it("draws a thead only when the thead slot is given", () => {
    expect(mount({}).querySelector("thead")).toBeNull();
    app?.unmount();

    const host = mount({ thead: true });
    expect(host.querySelector("thead th")?.textContent).toBe("Name");
    expect(host.querySelector("tbody tr td")?.textContent).toBe("photo.png");
  });

  it("draws the caller's rows as given, with their native attributes and listeners", () => {
    const handlers = {
      onClick: vi.fn(),
      onDblclick: vi.fn(),
      onDragstart: vi.fn(),
      onDragend: vi.fn(),
      onKeydown: vi.fn(),
    };
    const row = defined(
      mount({
        row: {
          "data-asset-id": "a1",
          tabindex: 0,
          "aria-selected": true,
          draggable: true,
          ...handlers,
        },
      }).querySelector("table > tbody > tr"),
    );

    expect(row.getAttribute("data-asset-id")).toBe("a1");
    expect(row.getAttribute("tabindex")).toBe("0");
    expect(row.getAttribute("aria-selected")).toBe("true");
    expect(row.getAttribute("draggable")).toBe("true");

    row.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    row.dispatchEvent(new Event("dragstart", { bubbles: true }));
    row.dispatchEvent(new Event("dragend", { bubbles: true }));
    row.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );

    for (const handler of Object.values(handlers)) {
      expect(handler).toHaveBeenCalledTimes(1);
    }
  });

  it("falls the table's own attributes and listeners through to the table", () => {
    const onKeydown = vi.fn();
    const table = defined(
      mount({
        table: { role: "grid", "aria-label": "Files", onKeydown },
      }).querySelector("table"),
    );
    table.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown" }));

    expect(table.getAttribute("role")).toBe("grid");
    expect(table.getAttribute("aria-label")).toBe("Files");
    expect(onKeydown).toHaveBeenCalledTimes(1);
  });

  it("lets a caller's class replace the root classes it conflicts with", () => {
    const table = defined(
      mount({ table: { class: "w-1/2 text-sm" } }).querySelector("table"),
    );

    expect(table.classList.contains("w-1/2")).toBe(true);
    expect(table.classList.contains("w-full")).toBe(false);
    expect(table.classList.contains("text-sm")).toBe(true);
    expect(table.classList.contains("text-md")).toBe(false);
  });

  it("starts a header cell semibold at the start, and lets a caller's alignment and weight on it win", async () => {
    const host = mount({ thead: true, thClass: "text-end font-normal" });
    const [styled, plain] = [...host.querySelectorAll("th")].map(defined);
    await applyTailwind([defined(host.querySelector("thead")), styled]);

    expect(getComputedStyle(plain).textAlign).toBe("start");
    expect(getComputedStyle(plain).fontWeight).toBe(
      "var(--font-weight-semibold)",
    );
    expect(getComputedStyle(styled).textAlign).toBe("end");
    expect(getComputedStyle(styled).fontWeight).toBe(
      "var(--font-weight-normal)",
    );
  });

  it("styles its head and body through ui.gridTable", () => {
    vi.stubGlobal("useDmsAppConfig", () => ({
      ui: { gridTable: { slots: { thead: "x-head", tbody: "x-body" } } },
    }));
    const host = mount({ thead: true });

    expect(host.querySelector("thead")?.classList.contains("x-head")).toBe(
      true,
    );
    expect(host.querySelector("tbody")?.classList.contains("x-body")).toBe(
      true,
    );
  });
});
