// @vitest-environment jsdom
import type { TableViewDisplayContext } from "../layers/dms-ui/app/composables/table-view/types/display";
import "./helpers/table-runtime";
import {
  computed,
  createApp,
  defineComponent,
  h,
  ref,
  type App,
  type ExtractPropTypes,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CardsDisplay from "../layers/dms-ui/app/entries/components/table-view/CardsDisplay";
import {
  buildCardProps,
  cardAvatar,
  cardFieldColumns,
  cardIdentity,
  cardSubtitle,
} from "../layers/dms-ui/app/entries/composables/table-view/utils/card";
import type { TableViewColumn } from "../layers/dms-ui/app/composables/table-view/types/column";
import { displayContext } from "./fixtures/displayContext";
import { tableViewColumn } from "./fixtures/tableViewColumn";
import { defined } from "./helpers/defined";
import { markInternalComponent } from "../layers/dms-ui/app/entries/utils/pageComponents";

type DisplayRow = TableViewDisplayContext["items"][number];

type Row = {
  _id: string;
  name: string;
  email?: string;
  photo?: { key: string };
};

const rows: Row[] = [
  { _id: "t1", name: "Write the docs" },
  { _id: "t2", name: "Ship it" },
];

function createContext() {
  const selected = ref<string[]>(["t2"]);
  const opened: DisplayRow[] = [];
  const context = displayContext<DisplayRow>({
    items: rows,
    labelKey: "name",
    options: { card: { component: { componentName: "TaskCard" } } },
    pagination: { total: 2 },
    selection: {
      ids: selected.value,
      isSelected: (id: string) => selected.value.includes(id),
      toggle: (id: string, value?: boolean) => {
        const on = value ?? !selected.value.includes(id);
        selected.value = on
          ? [...selected.value, id]
          : selected.value.filter((entry) => entry !== id);
      },
    },
    actions: { open: (item) => opened.push(item) },
  });
  return { context, selected, opened };
}

describe("table view card props", () => {
  it("hands a card its row, selection and default action", () => {
    const { context, selected, opened } = createContext();
    const props = buildCardProps(defined(rows[0]), context);
    expect(props).toMatchObject({
      row: rows[0],
      rowId: "t1",
      labelKey: "name",
      selected: false,
    });
    props.select(true);
    expect(selected.value).toContain("t1");
    props.open();
    expect(opened).toEqual([rows[0]]);
    expect(buildCardProps(defined(rows[1]), context).selected).toBe(true);
  });
});

describe("cards display with a custom card", () => {
  let app: App | undefined;
  const cardProps = {
    row: Object,
    rowId: String,
    columns: Array,
    labelKey: String,
    actions: Object,
    selected: Boolean,
    select: Function,
    open: Function,
  };
  const received: ExtractPropTypes<typeof cardProps>[] = [];

  const TaskCard = defineComponent({
    props: cardProps,
    setup: (props) => () => {
      received.push({ ...props });
      return h(
        "button",
        {
          onClick: () => {
            props.open?.();
          },
        },
        props.rowId,
      );
    },
  });

  beforeEach(() => {
    received.length = 0;
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("h", h);
    vi.stubGlobal("useI18n", () => ({
      locale: ref("en"),
      t: (key: string) => key,
    }));
    vi.stubGlobal("resolveDmsComponent", (name: string) =>
      name === "TaskCard" ? TaskCard : undefined,
    );
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });

  it("draws every row with the card component and its props", () => {
    const { context, opened } = createContext();
    app = createApp({ render: () => h(CardsDisplay, { context }) });
    const container = document.createElement("div");
    app.mount(container);

    const buttons = [...container.querySelectorAll("button")];
    expect(buttons.map((button) => button.textContent)).toEqual(["t1", "t2"]);
    expect(received.map((props) => props.selected)).toEqual([false, true]);
    defined(buttons[0]).click();
    expect(opened).toEqual([rows[0]]);
  });

  it("draws an issue in place of an internal component the card names (fails when the card draws any registered component)", () => {
    markInternalComponent("TaskCard", TaskCard);
    const { context } = createContext();
    app = createApp({ render: () => h(CardsDisplay, { context }) });
    app.component("UAlert", {
      props: { title: String },
      setup:
        (props: { title?: string }) =>
        () =>
          h("p", { "data-dms-preview-issue": "" }, props.title),
    });
    const container = document.createElement("div");
    app.mount(container);

    expect(received).toEqual([]);
    expect(
      [...container.querySelectorAll("[data-dms-preview-issue]")].map(
        (issue) => issue.textContent,
      ),
    ).toEqual([
      "dms.block_preview.unknown_component",
      "dms.block_preview.unknown_component",
    ]);
  });
});

describe("the default cards", () => {
  let app: App | undefined;

  beforeEach(() => {
    vi.stubGlobal("computed", computed);
    vi.stubGlobal("useI18n", () => ({
      locale: ref("en"),
      t: (key: string) => key,
    }));
  });

  afterEach(() => {
    app?.unmount();
    app = undefined;
    vi.unstubAllGlobals();
  });

  it("open from the keyboard, but not through their checkbox", () => {
    const { context, opened } = createContext();
    context.options = {};
    app = createApp({ render: () => h(CardsDisplay, { context }) });
    app.component(
      "UCheckbox",
      defineComponent({ render: () => h("button", { type: "button" }) }),
    );
    const container = document.createElement("div");
    app.mount(container);

    const cards = [...container.querySelectorAll("article")];
    expect(cards.map((card) => card.tabIndex)).toEqual([0, 0]);
    const enter = () =>
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    defined(cards[1]).dispatchEvent(enter());
    expect(opened).toEqual([rows[1]]);
    defined(defined(cards[0]).querySelector("button")).dispatchEvent(enter());
    expect(opened).toEqual([rows[1]]);
  });

  it("show the title column's subtitle and avatar, never the database id", async () => {
    const { context } = createContext();
    context.options = {};
    app = createApp({ render: () => h(CardsDisplay, { context }) });
    app.component("UCheckbox", { render: () => null });
    app.component(
      "UAvatar",
      defineComponent({
        props: { src: String },
        setup: (props) => () => h("img", { src: props.src }),
      }),
    );
    const container = document.createElement("div");
    app.mount(container);
    expect(container.textContent).not.toContain("t1");
    expect(container.querySelector("img")).toBeNull();
    app.unmount();

    context.columns = [
      tableViewColumn("name", {
        display: {
          type: "identity",
          options: { subtitleField: "email", avatarField: "photo" },
        },
      }),
    ];
    context.items = [
      {
        ...defined(rows[0]),
        email: "ann@example.com",
        photo: { key: "ann.png" },
      },
      defined(rows[1]),
    ];
    app = createApp({ render: () => h(CardsDisplay, { context }) });
    app.component("UCheckbox", { render: () => null });
    app.component(
      "UAvatar",
      defineComponent({
        props: { src: String },
        setup: (props) => () => h("img", { src: props.src }),
      }),
    );
    const next = document.createElement("div");
    app.mount(next);
    await new Promise((resolve) => setTimeout(resolve));
    const [first, second] = [...next.querySelectorAll("article")];
    expect(defined(first).textContent).toContain("ann@example.com");
    expect(defined(first).querySelector("img")?.getAttribute("src")).toBe(
      "/files/ann.png",
    );

    expect(defined(second).querySelector("img")).toBeNull();
    expect(defined(second).textContent).toContain("SI");
  });
});

describe("card subtitle and avatar", () => {
  const identityColumn = tableViewColumn("name", {
    display: {
      type: "identity",
      options: { subtitleField: "email", avatarField: "avatar", storage: "s" },
    },
  });

  it("reads them off the title column's identity display", () => {
    expect(cardIdentity([identityColumn], "name")).toEqual({
      subtitleField: "email",
      avatarField: "avatar",
      storage: "s",
    });
    expect(cardIdentity([identityColumn], undefined)).toEqual({});
    expect(
      cardIdentity([{ ...identityColumn, display: { type: "mono" } }], "name"),
    ).toEqual({});
  });

  it("never shows the database id, but a key the table names its rows by", () => {
    const row = { _id: "proj-074", code: "CH-0155", name: "Roof" };
    const byId = { labelKey: "name", rowIdKey: "_id" };
    expect(cardSubtitle(row, {}, byId)).toBeUndefined();
    expect(cardSubtitle(row, {}, { labelKey: "name", rowIdKey: "code" })).toBe(
      "CH-0155",
    );

    expect(
      cardSubtitle(
        { code: "CH-0155" },
        {},
        { labelKey: "name", rowIdKey: "code" },
      ),
    ).toBeUndefined();
    expect(
      cardSubtitle(
        { ...row, email: "a@b.c" },
        { subtitleField: "email" },
        byId,
      ),
    ).toBe("a@b.c");
  });

  it("takes an image value or a URL as the avatar", () => {
    const identity = { avatarField: "avatar" };
    expect(cardAvatar({ avatar: { key: "k" } }, identity)).toEqual({
      key: "k",
    });
    expect(cardAvatar({ avatar: "https://x/a.png" }, identity)).toBe(
      "https://x/a.png",
    );
    expect(cardAvatar({ avatar: "" }, identity)).toBeUndefined();
    expect(cardAvatar({ avatar: { key: "k" } }, {})).toBeUndefined();
  });
});

describe("card fields", () => {
  const columns = [
    "_id",
    "name",
    "status",
    "owner",
    "due",
    "hidden",
    "size",
    "tags",
  ].map((key) => tableViewColumn(key, { listable: key !== "hidden" }));
  const keys = (picked: TableViewColumn[]) =>
    picked.map((column) => column.accessorKey);

  it("shows the declared fields, in their order", () => {
    expect(
      keys(
        cardFieldColumns(columns, ["due", "name", "gone"], { rowIdKey: "_id" }),
      ),
    ).toEqual(["due", "name"]);
  });

  it("falls back to the first listable columns besides the title and the id, on the board too", () => {
    const shown = { labelKey: "name", rowIdKey: "_id" };
    expect(keys(cardFieldColumns(columns, undefined, shown))).toEqual([
      "status",
      "owner",
      "due",
      "size",
    ]);

    expect(
      keys(
        cardFieldColumns(columns, undefined, { ...shown, others: ["status"] }),
      ),
    ).toEqual(["owner", "due", "size", "tags"]);
  });
});
