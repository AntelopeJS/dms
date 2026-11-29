// @vitest-environment jsdom
import { h, type FunctionalComponent } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MockupState } from "../layers/dms-ui/app/entries/utils/mockup";
import type { SchemaExplorerSource } from "../layers/dms-ui/app/entries/utils/mockupSchema";
import { CUSTOMERS, ORDERS } from "./helpers/mockup-entities";
import {
  flush,
  mockupPage,
  mockupSpec,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const EXPLORER = "DmsDatabaseSchemaExplorer";

/** The sources the explorer stub was given, oldest first. */
const received: SchemaExplorerSource[] = [];

/** Stands in for dms-database's explorer: it keeps what it was given and raises the updates the real one raises. */
const Explorer: FunctionalComponent<
  {
    source: SchemaExplorerSource;
    view?: string;
    table?: string;
    hideViewSwitch?: boolean;
  },
  { "update:view": [string]; "update:table": [string] }
> = (props, { emit }) => {
  received.push(props.source);
  return h(
    "div",
    {
      "data-explorer": "",
      "data-view": props.view,
      "data-table": props.table ?? "",
      "data-hide-view-switch": String(props.hideViewSwitch === true),
    },
    [
      h(
        "button",
        {
          type: "button",
          "data-explorer-table": "orders",
          onClick: () => emit("update:table", "orders"),
        },
        "orders",
      ),
      h(
        "button",
        {
          type: "button",
          "data-explorer-view": "diagram",
          onClick: () => emit("update:view", "diagram"),
        },
        "diagram",
      ),
    ],
  );
};
Explorer.props = ["source", "view", "table", "hideViewSwitch"];
Explorer.emits = ["update:view", "update:table"];

const PAGES = [
  mockupPage(),
  mockupPage({ id: "dashboard", title: "Dashboard" }),
  mockupPage({ id: "customers", title: "Customers" }),
];
const ENTITIES = [CUSTOMERS, ORDERS];

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const all = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await flush();
}

async function press(key: string): Promise<void> {
  window.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  await flush();
}

/** What the explorer stub was last given, or undefined while it is not drawn. */
function given(): SchemaExplorerSource | undefined {
  return find("[data-explorer]") ? received.at(-1) : undefined;
}

async function mount(
  state: Partial<MockupState>,
  options: { isInstalled?: boolean } = {},
): Promise<void> {
  received.length = 0;
  runtime = stubMockupRuntime({ spec: mockupSpec(), blocks: [] });
  vi.stubGlobal("resolveDmsComponent", (name?: string) =>
    options.isInstalled !== false && name === EXPLORER ? Explorer : undefined,
  );
  viewer = await mountViewer();
  await viewer.publish("state", mockupState({ pages: PAGES, ...state }));
  await viewer.say({ type: "ready" });
}

async function openExplorer(
  state: Partial<MockupState>,
  options: { isInstalled?: boolean } = {},
): Promise<void> {
  await mount(state, options);
  await click("[data-dms-mockup-database-toggle]");
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Database button of the top bar", () => {
  it("shows while the state has entities or a connection, and not otherwise (fails when it shows for a mockup with no data model, or hides for a connection with no entities)", async () => {
    await mount({});
    expect(find("[data-dms-mockup-database-toggle]")).toBeNull();

    await viewer.publish(
      "state",
      mockupState({ pages: PAGES, entities: ENTITIES }),
    );
    expect(find("[data-dms-mockup-database-toggle]")).not.toBeNull();

    await viewer.publish(
      "state",
      mockupState({ pages: PAGES, connection: "crm" }),
    );
    expect(find("[data-dms-mockup-database-toggle]")).not.toBeNull();
  });

  it("opens and closes the explorer over the canvas, and the explorer's own ✕ closes it too (fails when the button only opens)", async () => {
    await mount({ entities: ENTITIES });
    expect(find("[data-dms-mockup-database]")).toBeNull();

    await click("[data-dms-mockup-database-toggle]");
    expect(find("[data-dms-mockup-database]")).not.toBeNull();

    await click("[data-dms-mockup-database-toggle]");
    expect(find("[data-dms-mockup-database]")).toBeNull();

    await click("[data-dms-mockup-database-toggle]");
    await click("[data-dms-mockup-database-close]");
    expect(find("[data-dms-mockup-database]")).toBeNull();
  });

  it("closes the explorer when the state on screen loses its data model (fails when the explorer stays over a mockup with nothing to explore)", async () => {
    await openExplorer({ entities: ENTITIES });

    await viewer.publish("state", mockupState({ pages: PAGES }));

    expect(find("[data-dms-mockup-database]")).toBeNull();
    expect(find("[data-dms-mockup-database-toggle]")).toBeNull();
  });
});

describe("the DB explorer's tabs", () => {
  it("mounts the explorer registered as DmsDatabaseSchemaExplorer on the diagram, with the spec's entities as a static source (fails when the source is not the entities' schema and rows, or the component is resolved under another name)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(
      all("[data-dms-mockup-database-tab]").map(
        (tab) => tab.dataset.dmsMockupDatabaseTab,
      ),
    ).toEqual(["diagram", "data", "json"]);
    expect(find("[data-explorer]")?.dataset.view).toBe("diagram");
    const source = given();
    expect(source?.kind).toBe("static");
    if (source?.kind !== "static") return;
    expect(source.schema.tables.map((table) => table.name)).toEqual([
      "customers",
      "orders",
    ]);
    expect(source.rows.orders).toHaveLength(3);
  });

  it("hides the explorer's own Diagram/Data switch, which the tabs replace (fails when the viewer shows two switches)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find("[data-explorer]")?.dataset.hideViewSwitch).toBe("true");
  });

  it("passes the view both ways: a tab sets the explorer's view, and the explorer's own switch moves the tab (fails when v-model:view is one way)", async () => {
    await openExplorer({ entities: ENTITIES });
    const pressed = (tab: string) =>
      find(`[data-dms-mockup-database-tab=${tab}]`)?.getAttribute(
        "aria-pressed",
      );

    await click("[data-dms-mockup-database-tab=data]");
    expect(find("[data-explorer]")?.dataset.view).toBe("data");
    expect(pressed("data")).toBe("true");

    await click("[data-explorer-view=diagram]");
    expect(find("[data-explorer]")?.dataset.view).toBe("diagram");
    expect(pressed("diagram")).toBe("true");
    expect(pressed("data")).toBe("false");
  });

  it("prints the spec's entities as spec.json writes them, pretty-printed and read-only, with no explorer (fails when the JSON is the state's flat list, not indented, or an editable field)", async () => {
    await openExplorer({ entities: [CUSTOMERS] });

    await click("[data-dms-mockup-database-tab=json]");

    const json = find("[data-dms-mockup-database-json]");
    expect(json?.tagName).toBe("PRE");
    expect(json?.textContent).toBe(
      JSON.stringify(
        {
          customers: {
            fields: {
              id: { type: "string" },
              name: { type: "string" },
              email: { type: "email" },
            },
          },
        },
        null,
        2,
      ),
    );
    expect(find("[data-explorer]")).toBeNull();
    expect(
      viewer.host.querySelector(
        "[data-dms-mockup-database] textarea, [data-dms-mockup-database] input",
      ),
    ).toBeNull();
  });
});

describe("the DB explorer's data bar", () => {
  it("counts the rows of the table the explorer has open and lists the pages that use it, above Data alone (fails when the bar shows on the diagram or with no table, or counts another entity's rows)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click("[data-dms-mockup-database-tab=data]");
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();

    await click("[data-explorer-table=orders]");
    expect(find("[data-explorer]")?.dataset.table).toBe("orders");
    expect(find("[data-dms-mockup-database-rows]")?.textContent).toContain("3");
    expect(find("[data-dms-mockup-database-bar]")?.textContent).toContain(
      "dms.mockup.database_used_by",
    );
    expect(
      all("[data-dms-mockup-database-page]").map((page) => [
        page.dataset.dmsMockupDatabasePage,
        page.textContent?.trim(),
      ]),
    ).toEqual([
      ["orders", "Orders"],
      ["dashboard", "Dashboard"],
    ]);

    await click("[data-dms-mockup-database-tab=diagram]");
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();
  });

  it("opens a page of the list in the viewer and closes the explorer (fails when the page is not opened, or the explorer stays over it)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click("[data-dms-mockup-database-tab=data]");
    await click("[data-explorer-table=orders]");

    await click("[data-dms-mockup-database-page=dashboard]");

    expect(runtime.pushes.at(-1)).toEqual({ name: "demo", page: "dashboard" });
    expect(find("[data-dms-mockup-database]")).toBeNull();
  });

  it("lists no page for an entity no fixture points to, and still counts its rows (fails when an empty list prints the heading)", async () => {
    await openExplorer({
      entities: [{ ...ORDERS, pages: [], rows: [] }],
    });
    await click("[data-dms-mockup-database-tab=data]");
    await click("[data-explorer-table=orders]");

    expect(find("[data-dms-mockup-database-rows]")?.textContent).toContain("0");
    expect(find("[data-dms-mockup-database-bar]")?.textContent).not.toContain(
      "dms.mockup.database_used_by",
    );
    expect(find("[data-dms-mockup-database-page]")).toBeNull();
  });
});

describe("the DB explorer's source", () => {
  it("offers no toggle with entities alone, and reads them (fails when a toggle shows for one source)", async () => {
    await openExplorer({ entities: ENTITIES });

    expect(find("[data-dms-mockup-database-source]")).toBeNull();
    expect(given()?.kind).toBe("static");
  });

  it("offers only the introspected DB with a connection and no entities, with no Entities JSON tab (fails when a toggle or a tab shows for what the spec does not have)", async () => {
    await openExplorer({ connection: "crm" });

    expect(given()).toEqual({ kind: "connection", connection: "crm" });
    expect(find("[data-dms-mockup-database-source]")).toBeNull();
    expect(
      all("[data-dms-mockup-database-tab]").map(
        (tab) => tab.dataset.dmsMockupDatabaseTab,
      ),
    ).toEqual(["diagram", "data"]);
  });

  it("starts on the introspected DB when the spec has a connection, and the toggle goes to the spec's entities and back (fails when it starts on the entities, or the toggle does not switch the source)", async () => {
    await openExplorer({ entities: ENTITIES, connection: "crm" });

    expect(
      all("[data-dms-mockup-database-source]").map(
        (source) => source.dataset.dmsMockupDatabaseSource,
      ),
    ).toEqual(["spec", "connection"]);
    expect(given()).toEqual({ kind: "connection", connection: "crm" });

    await click("[data-dms-mockup-database-source=spec]");
    expect(given()?.kind).toBe("static");

    await click("[data-dms-mockup-database-source=connection]");
    expect(given()).toEqual({ kind: "connection", connection: "crm" });
  });

  it("forgets the open table when the source changes, and shows no rows bar over an introspected table (fails when a table of one source stays open on the other)", async () => {
    await openExplorer({ entities: ENTITIES, connection: "crm" });
    await click("[data-dms-mockup-database-tab=data]");
    await click("[data-explorer-table=orders]");
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();

    await click("[data-dms-mockup-database-source=spec]");

    expect(find("[data-explorer]")?.dataset.table).toBe("");
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();

    await click("[data-explorer-table=orders]");
    expect(find("[data-dms-mockup-database-bar]")).not.toBeNull();
  });

  it("forgets the open table when the state on screen no longer has its entity (fails when the explorer keeps a table its schema lacks)", async () => {
    await openExplorer({ entities: ENTITIES });
    await click("[data-dms-mockup-database-tab=data]");
    await click("[data-explorer-table=orders]");
    expect(find("[data-explorer]")?.dataset.table).toBe("orders");

    await viewer.publish(
      "state",
      mockupState({ pages: PAGES, entities: [CUSTOMERS] }),
    );

    expect(find("[data-explorer]")?.dataset.table).toBe("");
    expect(find("[data-dms-mockup-database-bar]")).toBeNull();
  });
});

describe("the DB explorer without dms-database", () => {
  it("draws a notice naming @antelopejs/dms-database in place of the diagram and the data, and keeps Entities JSON (fails when the tabs draw nothing, or the JSON goes with them)", async () => {
    await openExplorer({ entities: ENTITIES }, { isInstalled: false });

    for (const tab of ["diagram", "data"]) {
      await click(`[data-dms-mockup-database-tab=${tab}]`);
      expect(find("[data-explorer]")).toBeNull();
      expect(find("[data-dms-mockup-database-missing]")?.textContent).toContain(
        "@antelopejs/dms-database",
      );
    }

    await click("[data-dms-mockup-database-tab=json]");
    expect(find("[data-dms-mockup-database-missing]")).toBeNull();
    expect(find("[data-dms-mockup-database-json]")?.textContent).toContain(
      '"orders"',
    );
  });
});

describe("the keyboard under the DB explorer", () => {
  it("keeps the page's keys from the page behind it, and Escape closes it (fails when C arms the Comment tool under the explorer, or Escape does not close it)", async () => {
    await openExplorer({ entities: ENTITIES });
    const comment = () =>
      find("[data-dms-mockup-comment]")?.getAttribute("aria-pressed");

    await press("c");
    expect(comment()).toBe("false");

    await press("Escape");
    expect(find("[data-dms-mockup-database]")).toBeNull();

    await press("c");
    expect(comment()).toBe("true");
  });
});
