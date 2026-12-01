import { expect } from "chai";
import { z } from "zod";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  type MockupNode,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";

const DEMO = mockupNameSchema.parse("demo");

function section(title: string): JsonObject {
  return { type: "Section", options: { title } };
}

function extension(
  id: string,
  target: string,
  extra: JsonObject = {},
  tree: JsonObject[] = [section(id)],
): JsonObject {
  return { id, title: `${id} title`, extends: target, tree, ...extra };
}

function specOf(pages: JsonObject[], modules: Json[] = []): JsonObject {
  return { version: 1, modules, pages };
}

function compiled(spec: JsonObject): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec);
}

const text = z.string().optional();

function titleOf(node: MockupNode): string | undefined {
  return text.parse(node.options?.title);
}

function htmlOf(node: MockupNode | undefined): string | undefined {
  return text.parse(node?.options?.html);
}

const MEMBERS = "settings.workspace.members";

describe("[unit] mockup page extensions", () => {
  it("draws the extending pages around a placeholder for the target's own blocks, before first, after, then the rest (fails when the placeholder is missing or any group is out of place)", () => {
    const result = compiled(
      specOf([
        extension("tail", MEMBERS),
        extension("after", MEMBERS, { after: "table" }),
        extension("before", MEMBERS, { before: "table" }),
      ]),
    );

    expect(result.issues).to.deep.equal([]);
    expect(result.pages).to.have.length(1);
    const [state] = result.pages;
    expect(
      state.tree.map((node) =>
        node.type === "sketch" ? "own" : titleOf(node),
      ),
    ).to.deep.equal(["before", "own", "after", "tail"]);
    expect(htmlOf(state.tree[1])).to.contain(MEMBERS);
  });

  it("draws the target once, as the first extending page in the spec, with its title and menu place (fails when every extending page gets a page of its own or the lead is the first in draw order)", () => {
    const result = compiled(
      specOf([
        { id: "home", title: "Home", tree: [] },
        extension("late", MEMBERS, { before: "table" }),
        extension("early", MEMBERS),
      ]),
    );

    expect(result.pages.map((state) => state.id)).to.deep.equal([
      "home",
      "late",
    ]);
    const lead = result.pages[1];
    expect(lead?.title).to.equal("late title");
    expect(lead?.place).to.deep.equal({
      kind: "extension",
      target: MEMBERS,
      menu: "settings",
    });
  });

  it("points each extension's nodes at its own spec page and names the frame's roots by their place in the merged tree (fails when two extensions share a layout path or a pointer reads the lead's page)", () => {
    const result = compiled(
      specOf([
        extension("first", MEMBERS, { before: "table" }, [
          section("a"),
          section("b"),
        ]),
        extension("second", MEMBERS, { after: "table" }),
      ]),
    );

    const [state] = result.pages;
    expect(state.paths).to.deep.equal({
      "block-0": "/pages/0/tree/0",
      "block-1": "/pages/0/tree/1",
      "block-3": "/pages/1/tree/0",
    });
    expect(state.paths).not.to.have.property("block-2");
  });

  it("lists no spec pointer for the placeholder, so nothing edits or comments it (fails when the placeholder maps to a spec node)", () => {
    const result = compiled(specOf([extension("only", MEMBERS)]));

    const [state] = result.pages;
    expect(Object.keys(state.paths)).to.deep.equal(["block-1"]);
  });
});

describe("[unit] mockup page extension fixtures, menus and links", () => {
  it("compiles each extension on its own fixtures (fails when a fixture of one extension is read by another or by the lead)", () => {
    const table = (fixture: string): JsonObject => ({
      type: "TableView",
      options: { fetchUrl: `fixture:${fixture}` },
    });
    const result = compiled(
      specOf([
        extension("one", MEMBERS, { fixtures: { rows: [{ _id: "a" }] } }, [
          table("rows"),
        ]),
        extension("two", MEMBERS, { fixtures: { rows: [{ _id: "b" }] } }, [
          table("rows"),
        ]),
      ]),
    );

    expect(result.fixtures.get("one")?.rows).to.deep.equal([{ _id: "a" }]);
    expect(result.fixtures.get("two")?.rows).to.deep.equal([{ _id: "b" }]);
    const urls = result.pages[0]?.tree
      .filter((node) => node.type === "TableView")
      .map((node) => JSON.stringify(node.options));
    expect(urls?.[0]).to.contain("/pages/one/");
    expect(urls?.[1]).to.contain("/pages/two/");
  });

  it("lists an extended page under the lead's category in the app's menu, and under none in Settings or a module (fails when a settings page keeps an app section)", () => {
    const withCategory = (id: string, target: string) =>
      extension(id, target, { category: "ops" });
    const spec: JsonObject = {
      ...specOf(
        [
          withCategory("orders-x", "orders.list"),
          withCategory("members-x", MEMBERS),
          withCategory("billing-x", "saas.billing"),
        ],
        ["saas"],
      ),
      categories: [{ id: "ops", title: "Ops" }],
    };

    const result = compiled(spec);

    expect(
      result.pages.map((state) => [state.place, state.category]),
    ).to.deep.equal([
      [{ kind: "extension", target: "orders.list", menu: "app" }, "ops"],
      [{ kind: "extension", target: MEMBERS, menu: "settings" }, undefined],
      [
        { kind: "extension", target: "saas.billing", menu: { module: "saas" } },
        undefined,
      ],
    ]);
  });

  it("keeps the generated form pages of an extension's table under the lead and its place (fails when a form page opened from an extension leaves the extended page's menu)", () => {
    const table: JsonObject = {
      type: "TableView",
      options: {
        fetchUrl: "fixture:rows",
        rowIdKey: "_id",
        columns: { name: { name: "Name", type: "string" } },
        forms: { create: { mode: "page" } },
      },
    };
    const result = compiled(
      specOf([
        extension("lead", MEMBERS, {}, [section("x")]),
        extension("with-table", MEMBERS, { fixtures: { rows: [] } }, [table]),
      ]),
    );

    for (const state of result.pages.filter((entry) => entry.generated)) {
      expect(state.parent).to.equal("lead");
      expect(state.place).to.deep.equal({
        kind: "extension",
        target: MEMBERS,
        menu: "settings",
      });
    }
  });
});

describe("[unit] mockup page extension custom pages and links", () => {
  it("draws a custom page that extends as its one sketch among the others (fails when a custom extension is dropped or counted as no root)", () => {
    const custom: JsonObject = {
      id: "banner",
      title: "Banner",
      extends: MEMBERS,
      before: "table",
      custom: true,
      html: "<p>Hello</p>",
      tree: [],
    };
    const result = compiled(
      specOf([custom, extension("after", MEMBERS, { after: "table" })]),
    );

    const [state] = result.pages;
    expect(state.tree.map((node) => node.type)).to.deep.equal([
      "sketch",
      "sketch",
      "Section",
    ]);
    expect(state.custom).to.equal(undefined);
    expect(Object.keys(state.paths)).to.deep.equal(["block-2"]);
  });

  it("hangs a sub-page of a page merged into the lead from the lead, the page the viewer draws, and leaves any other parent (fails when the sub-page keeps a parent the state has no page for)", () => {
    const result = compiled(
      specOf([
        extension("lead", MEMBERS),
        extension("merged", MEMBERS),
        { id: "detail", title: "Detail", parent: "merged", tree: [] },
        { id: "home", title: "Home", tree: [] },
        { id: "other", title: "Other", parent: "home", tree: [] },
      ]),
    );

    expect(result.issues).to.deep.equal([]);
    const parents = Object.fromEntries(
      result.pages.map((page) => [page.id, page.parent]),
    );
    expect(parents).to.deep.equal({
      lead: undefined,
      detail: "lead",
      home: undefined,
      other: "home",
    });
  });

  it("links to the page the viewer draws and to no page merged into another (fails when a link goes to an extension the viewer has no page for)", () => {
    const link = (id: string): JsonObject => ({
      id: `from-${id}`,
      title: "From",
      tree: [
        {
          type: "sketch",
          options: { html: `<a href="page:${id}">go</a>` },
        },
      ],
    });
    const lead = compiled(specOf([link("lead"), extension("lead", MEMBERS)]));
    const merged = compiled(
      specOf([
        extension("lead", MEMBERS),
        extension("merged", MEMBERS),
        link("merged"),
      ]),
    );

    expect(lead.issues).to.deep.equal([]);
    expect(merged.issues.map((issue) => issue.path)).to.deep.equal([
      "/pages/2/tree/0/options/html",
    ]);
  });
});
