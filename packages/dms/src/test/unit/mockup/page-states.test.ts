import type { AxiosInstance } from "axios";
import { expect } from "chai";
import {
  type CompiledSpec,
  compileSpec,
  type JsonObject,
  jsonObjectSchema,
  type MockupPageState,
} from "../../../mockup";
import { DEMO, form, parsed, ROWS, table } from "../../helpers/mockup-issues";
import {
  MOCKUP_API as BASE,
  serveMockupRoutes,
} from "../../helpers/mockup-routes";

function compile(page: JsonObject, extra: JsonObject[] = []): CompiledSpec {
  return compileSpec(
    DEMO,
    parsed({
      version: 1,
      pages: [
        {
          id: "orders",
          title: "Orders",
          description: "Every order.",
          fixtures: { orders: ROWS },
          tree: [table()],
          ...page,
        },
        ...extra,
      ],
    }),
  );
}

const ADDED = {
  id: "why",
  type: "KpiCard",
  options: { title: "Refused", staticValue: 3 },
};

const ALL_STATES = {
  empty: {
    title: "No order yet",
    description: "The list is empty and offers the first order.",
    changes: [{ op: "replace", path: "/fixtures/orders", value: [] }],
  },
  refused: {
    title: "Order refused",
    changes: [{ op: "add", path: "/tree/0", value: ADDED }],
  },
  "new-order": {
    title: "New order",
    window: {
      type: "modal",
      title: "New order",
      tree: [{ ...form(), id: "fields" }],
    },
  },
};

function stateOf(page: MockupPageState, name: string) {
  const state = page.states?.find((entry) => entry.name === name);
  if (!state) throw new Error(`no state ${name}`);
  return state;
}

describe("[unit] mockup page states", () => {
  it("draws each state of a page of blocks: an emptied fixture under the state's own route, a block a change adds at its pointer in the change, and a window holding its blocks, the page's own blocks at their own pointers (fails when states are dropped, share the page's fixtures or lose their pointers)", () => {
    const compiled = compile({ states: ALL_STATES });
    const [page] = compiled.pages;

    expect(compiled.issues).to.deep.equal([]);
    expect(
      page.states?.map(({ name, title, description, window }) => ({
        name,
        title,
        description,
        window,
      })),
    ).to.deep.equal([
      {
        name: "empty",
        title: "No order yet",
        description: "The list is empty and offers the first order.",
        window: undefined,
      },
      {
        name: "refused",
        title: "Order refused",
        description: undefined,
        window: undefined,
      },
      {
        name: "new-order",
        title: "New order",
        description: undefined,
        window: { type: "modal", title: "New order" },
      },
    ]);

    const empty = stateOf(page, "empty");
    expect(JSON.stringify(empty.tree)).to.include(
      "/pages/orders~empty/fixtures/orders",
    );
    expect(JSON.stringify(page.tree)).not.to.include("orders~empty");
    expect(compiled.fixtures.get("orders~empty")).to.deep.equal({ orders: [] });
    expect(compiled.fixtures.get("orders")).to.deep.equal({ orders: ROWS });

    expect(stateOf(page, "refused").paths).to.deep.equal({
      "block-0": "/pages/0/states/refused/changes/0/value",
      "block-1": "/pages/0/tree/0",
    });

    const opened = stateOf(page, "new-order");
    expect(opened.tree.at(-1)).to.deep.include({
      type: "window",
      options: { type: "modal", title: "New order" },
    });
    expect(opened.paths).to.deep.equal({
      "block-0": "/pages/0/tree/0",
      "block-1.fields": "/pages/0/states/new-order/window/tree/0",
    });
  });

  it("opens a state from a header button through the viewer's URL of the page in that state, and reports a state the page lacks at the button (fails when the target stays a state or an unknown one passes)", () => {
    const compiled = compile({
      states: ALL_STATES,
      headerActions: [
        { label: "New order", target: { type: "state", state: "new-order" } },
        { label: "Lost", target: { type: "state", state: "nowhere" } },
      ],
    });

    expect(
      compiled.pages[0].headerActions?.map((action) => action.target),
    ).to.deep.equal([
      { type: "page", url: "/studio/demo?page=orders&state=new-order" },
      { type: "page", url: "/studio/demo?page=orders&state=nowhere" },
    ]);
    expect(compiled.issues.map((issue) => issue.path)).to.deep.equal([
      "/pages/0/headerActions/1/target/state",
    ]);
  });
});

describe("[unit] mockup page states: what keeps one from being drawn", () => {
  it("reports what keeps a state from being drawn at that state, each once: a change that does not apply, a change outside the page's tree, fixtures and buttons, markup on a page of blocks, a name a sketch of the page has, a state that changes nothing, and a bad block a change adds at its place in the change, which still draws as a page with a bad block does (fails when one passes, is reported twice or at the page's own block)", () => {
    const sketch = {
      id: "map",
      type: "sketch",
      options: { html: "<p>map</p>", states: { busy: "<p>busy</p>" } },
    };
    const compiled = compile({
      tree: [table(), sketch],
      states: {
        gone: {
          title: "Gone",
          changes: [{ op: "remove", path: "/tree/5" }],
        },
        renamed: {
          title: "Renamed",
          changes: [{ op: "replace", path: "/title", value: "Other" }],
        },
        markup: "<p>x</p>",
        busy: {
          title: "Busy",
          changes: [{ op: "replace", path: "/fixtures/orders", value: [] }],
        },
        idle: { title: "Idle" },
        broken: {
          title: "Broken",
          changes: [
            {
              op: "add",
              path: "/tree/0",
              value: { type: "KpiCard", options: { title: 5 } },
            },
          ],
        },
      },
    });

    const paths = compiled.issues.map((issue) => issue.path);
    expect(paths.filter((path) => !path.includes("/broken/"))).to.have.members([
      "/pages/0/states/gone/changes/0",
      "/pages/0/states/renamed/changes/0/path",
      "/pages/0/states/markup",
      "/pages/0/states/busy",
      "/pages/0/states/idle",
    ]);
    const broken = paths.filter((path) => path.includes("/broken/"));
    expect(broken).to.have.length.greaterThan(0);
    expect(new Set(broken).size).to.equal(broken.length);
    expect(
      broken.every((path) =>
        path.startsWith("/pages/0/states/broken/changes/0/value"),
      ),
    ).to.equal(true);
    expect(compiled.pages[0].states?.map((state) => state.name)).to.deep.equal([
      "broken",
    ]);
  });

  it("names in the fix of a warning on a block a state adds that block where the change holds it (fails when the fix edits the page's own block)", () => {
    const compiled = compile({
      states: {
        refused: {
          title: "Refused",
          changes: [
            {
              op: "add",
              path: "/tree/0",
              value: { ...ADDED, options: { ...ADDED.options, tint: "red" } },
            },
          ],
        },
      },
    });

    const warning = compiled.warnings.find(({ message }) =>
      message.includes('"tint"'),
    );
    const at = "/pages/0/states/refused/changes/0/value/options/tint";
    expect(warning?.path).to.equal(at);
    expect(warning?.fix).to.include(`"${at}"`);
    expect(warning?.fix).not.to.include('"/pages/0/tree/');
  });

  it("reports an issue of the page's own block once, though each state draws the block too (fails when a state repeats the page's issues)", () => {
    const compiled = compile({
      tree: [{ type: "KpiCard", options: { title: 5 } }],
      states: ALL_STATES,
    });

    const paths = compiled.issues.map((issue) => issue.path);
    expect(paths.length).to.be.greaterThan(0);
    expect(new Set(paths).size).to.equal(paths.length);
    expect(paths.every((path) => path.startsWith("/pages/0/tree/0"))).to.equal(
      true,
    );
  });
});

describe("[unit] mockup page states: a mockup written before them", () => {
  it("opens a mockup written before page states unchanged: a custom page's markup states stay its sketch's, and a page with none has no states (fails when the older format gains page states or loses its sketch states)", () => {
    const compiled = compileSpec(
      DEMO,
      parsed({
        version: 1,
        pages: [
          {
            id: "board",
            title: "Board",
            custom: true,
            html: "<p>cards</p>",
            states: { empty: "<p>No card yet.</p>" },
          },
          {
            id: "list",
            title: "List",
            tree: [
              {
                type: "sketch",
                options: { html: "<p>x</p>", states: { error: "<p>y</p>" } },
              },
            ],
          },
        ],
      }),
    );

    expect(compiled.issues).to.deep.equal([]);
    expect(compiled.pages.map((page) => page.states)).to.deep.equal([
      undefined,
      undefined,
    ]);
    expect(compiled.pages[0].tree[0].options?.states).to.deep.equal({
      empty: "<p>No card yet.</p>",
    });
    expect(compiled.pages[1].tree[0].options?.states).to.deep.equal({
      error: "<p>y</p>",
    });
  });

  it("keeps a custom page's markup states on its sketch beside a state written as an object, which changes its html (fails when the object reaches the sketch or the markup becomes a page state)", () => {
    const compiled = compileSpec(
      DEMO,
      parsed({
        version: 1,
        pages: [
          {
            id: "board",
            title: "Board",
            custom: true,
            html: "<p>cards</p>",
            states: {
              empty: "<p>No card yet.</p>",
              closed: {
                title: "Board closed",
                changes: [
                  { op: "replace", path: "/html", value: "<p>closed</p>" },
                ],
              },
            },
          },
        ],
      }),
    );

    const [page] = compiled.pages;
    expect(compiled.issues).to.deep.equal([]);
    expect(page.tree[0].options?.states).to.deep.equal({
      empty: "<p>No card yet.</p>",
    });
    expect(page.states?.map((state) => state.name)).to.deep.equal(["closed"]);
    expect(stateOf(page, "closed").tree[0].options?.html).to.equal(
      "<p>closed</p>",
    );
  });
});

describe("[unit] mockup page states: the fixture batch of a state", () => {
  const served = serveMockupRoutes(
    JSON.stringify({
      version: 1,
      fixtures: {
        tenants: [
          { id: "acme", name: "Acme" },
          { id: "nordic", name: "Nordic" },
        ],
      },
      entities: {
        orders: { tenantScoped: true, fields: { total: { type: "number" } } },
      },
      pages: [
        {
          id: "orders",
          title: "Orders",
          fixtures: {
            orders: {
              entity: "orders",
              rows: [
                { id: "o1", tenantId: "acme", total: 10 },
                { id: "o2", tenantId: "nordic", total: 20 },
              ],
            },
          },
          tree: [
            {
              type: "TableView",
              options: {
                caption: "Orders",
                fetchUrl: "fixture:orders",
                rowIdKey: "id",
                columns: { total: { name: "Total", type: "number" } },
              },
            },
          ],
          states: {
            late: {
              title: "Late orders",
              changes: [
                {
                  op: "replace",
                  path: "/fixtures/orders/rows",
                  value: [
                    { id: "o3", tenantId: "acme", total: 30 },
                    { id: "o4", tenantId: "nordic", total: 40 },
                  ],
                },
              ],
            },
          },
        },
      ],
    }),
  );
  let owner: AxiosInstance;

  before(() => {
    ({ owner } = served());
  });

  it("answers the state's rows under the state's route, and to a tenant its own rows of them (fails when the state reads the page's rows, or a tenant sees another's)", async () => {
    const plain = await owner.get(`${BASE}/desk/pages/orders~late/fixtures`);
    const acme = await owner.get(
      `${BASE}/desk/tenants/acme/pages/orders~late/fixtures`,
    );

    expect(jsonObjectSchema.parse(plain.data)).to.deep.equal({
      [`${BASE}/desk/pages/orders~late/fixtures/orders`]: [
        { id: "o3", tenantId: "acme", total: 30 },
        { id: "o4", tenantId: "nordic", total: 40 },
      ],
    });
    expect(jsonObjectSchema.parse(acme.data)).to.deep.equal({
      [`${BASE}/desk/tenants/acme/pages/orders~late/fixtures/orders`]: [
        { id: "o3", tenantId: "acme", total: 30 },
      ],
    });
  });
});
