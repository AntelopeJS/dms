import { expect } from "chai";
import {
  diffState,
  mockupNameSchema,
  stateDigestOf,
  type MockupName,
  type MockupPageState,
  type MockupState,
  type MockupStatePatch,
} from "../../../mockup";

const NAME: MockupName = mockupNameSchema.parse("desk");

function page(id: string, title = id, tree: MockupPageState["tree"] = []) {
  const state: MockupPageState = {
    id,
    title,
    place: { kind: "app" },
    options: {},
    links: [],
    tree,
    paths: {},
  };
  return state;
}

function stateOf(
  pages: MockupPageState[],
  rest: Partial<MockupState> = {},
): MockupState {
  return {
    name: NAME,
    revision: 1,
    pages,
    issues: [],
    warnings: [],
    ...rest,
  };
}

function patchBetween(previous: MockupState, next: MockupState) {
  return diffState(stateDigestOf(previous), stateDigestOf(next));
}

describe("[unit] mockup state patches: what changed between two states", () => {
  const home = page("home");
  const orders = page("orders", "Orders", [{ type: "KpiCard" }]);
  const report = page("report");

  it("sends only the revision when nothing but the revision changed (fails when a patch repeats what the viewer holds)", () => {
    const previous = stateOf([home, orders]);

    const patch = patchBetween(previous, {
      ...previous,
      revision: 2,
      pages: [{ ...home }, { ...orders }],
    });

    expect(patch).to.deep.equal({ from: 1, revision: 2 });
  });

  it("names the revision of the state it was diffed against, however far the revisions are apart (fails when a patch names its own revision, or the one before it, as its base)", () => {
    const previous = stateOf([home], { revision: 7 });

    const patch = patchBetween(previous, { ...previous, revision: 12 });

    expect(patch.from).to.equal(7);
    expect(patch.revision).to.equal(12);
  });

  it("sends the one page that changed and none of the others, and no order (fails when a change to one page sends every page, or the order)", () => {
    const previous = stateOf([home, orders, report]);
    const retitled = page("orders", "Orders, retitled", orders.tree);

    const patch = patchBetween(previous, {
      ...stateOf([home, retitled, report]),
      revision: 2,
    });

    expect(patch).to.deep.equal({
      from: 1,
      revision: 2,
      pages: { changed: [retitled], removed: [] },
    });
  });

  it("sends a page that came whole, and the order it came in (fails when a new page is sent by its id alone, or lands at the end whatever its place)", () => {
    const previous = stateOf([home]);

    const patch = patchBetween(previous, {
      ...stateOf([home, orders]),
      revision: 2,
    });

    expect(patch.pages).to.deep.equal({
      changed: [orders],
      removed: [],
      order: ["home", "orders"],
    });
  });

  it("sends the id of a page that went, and the order of those left (fails when a removed page stays on the viewer)", () => {
    const previous = stateOf([home, orders, report]);

    const patch = patchBetween(previous, {
      ...stateOf([home, report]),
      revision: 2,
    });

    expect(patch.pages).to.deep.equal({
      changed: [],
      removed: ["orders"],
      order: ["home", "report"],
    });
  });

  it("sends the new order of pages that only changed places, with no page (fails when a reorder is lost, or resends the pages)", () => {
    const previous = stateOf([home, orders, report]);

    const patch = patchBetween(previous, {
      ...stateOf([report, home, orders]),
      revision: 2,
    });

    expect(patch.pages).to.deep.equal({
      changed: [],
      removed: [],
      order: ["report", "home", "orders"],
    });
  });

  it("sends the fields that changed and the ones that went, and not the ones that stayed (fails when a dropped field is left on the viewer, or every field is resent)", () => {
    const previous = stateOf([home], {
      title: "Desk",
      connection: "crm",
      categories: [{ id: "a", title: "A" }],
    });

    const patch: MockupStatePatch = patchBetween(previous, {
      ...stateOf([home], {
        title: "Desk, renamed",
        categories: [{ id: "a", title: "A" }],
        issues: [
          {
            path: "/pages/0",
            message: "wrong",
            title: "Wrong",
            hint: "Fix it",
          },
        ],
      }),
      revision: 2,
    });

    expect(patch).to.deep.equal({
      from: 1,
      revision: 2,
      set: {
        title: "Desk, renamed",
        issues: [
          {
            path: "/pages/0",
            message: "wrong",
            title: "Wrong",
            hint: "Fix it",
          },
        ],
      },
      unset: ["connection"],
    });
  });

  it("compares what a page holds, not the object: a page rebuilt equal is not sent, and a change deep in its tree is (fails when pages are compared by reference, or only their top level)", () => {
    const previous = stateOf([orders]);
    const rebuilt = structuredClone(orders);
    const deeper = page("orders", "Orders", [
      { type: "KpiCard", options: { title: "Revenue" } },
    ]);

    expect(patchBetween(previous, stateOf([rebuilt])).pages).to.equal(
      undefined,
    );
    expect(
      patchBetween(previous, stateOf([deeper])).pages?.changed,
    ).to.deep.equal([deeper]);
  });
});
