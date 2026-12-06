import { expect } from "chai";
import { z } from "zod";
import type { LiveChild, RegisteredPage } from "../../../types";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type JsonObject,
  type MockupNode,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import {
  liveBlock,
  livePages,
  registeredPage,
} from "../../helpers/mockup-modules";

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

const MEMBERS = "settings.workspace.members";

/** The members page as a module registers it: a header, a table and a content block with two children. */
const MEMBERS_PAGE: RegisteredPage = registeredPage(
  MEMBERS,
  [
    liveBlock("header"),
    liveBlock("table"),
    liveBlock("content", [liveBlock("tasks"), liveBlock("notes")]),
  ],
  {
    title: "$page.settings.members.title",
    icon: "i-ph-users",
    description: "$page.settings.members.description",
  },
);

function compiled(
  spec: JsonObject,
  pages: readonly RegisteredPage[] = [MEMBERS_PAGE],
): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec, undefined, livePages(...pages));
}

const text = z.string().optional();

/** What a drawn node is: a real block by its key, a mockup block by its title. */
function labelOf(node: MockupNode): string | undefined {
  return node.live ? `live:${node.live.key}` : text.parse(node.options?.title);
}

function drawn(result: CompiledSpec): Array<string | undefined> {
  return result.pages[0]?.tree.map(labelOf) ?? [];
}

describe("[unit] mockup page extensions", () => {
  it("draws the target's real blocks with the extending pages around them, each before its anchor and each after it, the unanchored ones last (fails when the target is a placeholder, an anchor is read as its place in the spec, or a group lands out of place)", () => {
    const result = compiled(
      specOf([
        extension("tail", MEMBERS),
        extension("after-table", MEMBERS, { after: "table" }),
        extension("before-table", MEMBERS, { before: "table" }),
        extension("before-header", MEMBERS, { before: "header" }),
      ]),
    );

    expect(result.issues).to.deep.equal([]);
    expect(result.warnings).to.deep.equal([]);
    expect(result.pages).to.have.length(1);
    expect(drawn(result)).to.deep.equal([
      "before-header",
      "live:header",
      "before-table",
      "live:table",
      "after-table",
      "live:content",
      "tail",
    ]);
  });

  it("orders pages on one anchor by ascending order, then by page id, never by their place in the spec (fails when the spec order wins or a missing order sorts last)", () => {
    const result = compiled(
      specOf([
        extension("b-late", MEMBERS, { before: "table", order: 5 }),
        extension("zeta", MEMBERS, { before: "table" }),
        extension("alpha", MEMBERS, { before: "table" }),
        extension("first", MEMBERS, { before: "table", order: -1 }),
      ]),
    );

    expect(drawn(result)).to.deep.equal([
      "live:header",
      "first",
      "alpha",
      "zeta",
      "b-late",
      "live:table",
      "live:content",
    ]);
  });

  it("draws a page anchored on a dotted path among the children of that real block, before or after the child (fails when a nested anchor lands at the top of the page or inside the wrong child)", () => {
    const result = compiled(
      specOf([
        extension("above-tasks", MEMBERS, { before: "content.tasks" }),
        extension("below-notes", MEMBERS, { after: "content.notes" }),
      ]),
    );

    expect(result.warnings).to.deep.equal([]);
    expect(drawn(result)).to.deep.equal([
      "live:header",
      "live:table",
      "live:content",
    ]);
    const content = result.pages[0]?.tree[2];
    expect(content?.children?.map(labelOf)).to.deep.equal([
      "above-tasks",
      "live:tasks",
      "live:notes",
      "below-notes",
    ]);
    expect(result.pages[0]?.paths).to.deep.equal({
      "block-2.ext-above-tasks-0": "/pages/0/tree/0",
      "block-2.ext-below-notes-0": "/pages/1/tree/0",
    });
  });
});

describe("[unit] mockup page extension anchors", () => {
  const injected = (id: string): LiveChild => ({
    ...liveBlock(id),
    injected: true,
  });

  it("resolves anchors against the blocks the target declares, never the ones another module injected: an anchor on an injected block is unknown, at the end for a top-level one and dropped by a running page for a nested one, while an anchor on a declared block sits next to it inside what others inject there (fails when an injected block can be named, a nested injected anchor draws silently, or the page lands outside the injected blocks around its anchor)", () => {
    const page = registeredPage(MEMBERS, [
      liveBlock("header"),
      injected("banner"),
      liveBlock("content", [liveBlock("tasks"), injected("badge")]),
      injected("footer"),
    ]);
    const result = compiled(
      specOf([
        extension("on-banner", MEMBERS, { before: "banner" }),
        extension("on-badge", MEMBERS, { after: "content.badge" }),
        extension("beside", MEMBERS, { before: "content" }),
        extension("after-header", MEMBERS, { after: "header" }),
      ]),
      [page],
    );

    expect(drawn(result)).to.deep.equal([
      "live:header",
      "after-header",
      "live:banner",
      "beside",
      "live:content",
      "live:footer",
      "on-badge",
      "on-banner",
    ]);
    expect(
      result.pages[0]?.tree
        .find((node) => node.live?.key === "content")
        ?.children?.map(labelOf),
    ).to.deep.equal(["live:tasks", "live:badge"]);
    expect(
      result.warnings.map(({ path, message, fix }) => ({ path, message, fix })),
    ).to.deep.equal([
      {
        path: "/pages/1/after",
        message:
          'after "content.badge" names no block settings.workspace.members declares: a running page drops the blocks anchored on a nested block it does not declare, so the built page would not draw them; the viewer draws them at the end of the page. The blocks it declares here are content.tasks',
        fix: 'set after to one of content.tasks, such as { "op": "replace", "path": "/pages/1/after", "value": "content.tasks" }',
      },
      {
        path: "/pages/0/before",
        message:
          'before "banner" names no block settings.workspace.members declares: a running page appends the blocks at its end, where the viewer draws them. The blocks it declares here are header, content',
        fix: 'set before to one of header, content, such as { "op": "replace", "path": "/pages/0/before", "value": "header" }',
      },
    ]);
  });
});

describe("[unit] mockup page extension targets", () => {
  it("draws a page whose anchor the target lacks at the end and warns at its before or after, naming the target's blocks as the fix (fails when the page is dropped, the warning points elsewhere or the fix names no block)", () => {
    const result = compiled(
      specOf([
        extension("lost", MEMBERS, { before: "tabel" }),
        extension("lost-after", MEMBERS, { after: "content.nope" }),
      ]),
    );

    expect(result.issues).to.deep.equal([]);
    expect(drawn(result)).to.deep.equal([
      "live:header",
      "live:table",
      "live:content",
      "lost",
      "lost-after",
    ]);
    expect(
      result.warnings.map(({ path, message, fix }) => ({ path, message, fix })),
    ).to.deep.equal([
      {
        path: "/pages/0/before",
        message:
          'before "tabel" names no block settings.workspace.members declares: a running page appends the blocks at its end, where the viewer draws them. The blocks it declares here are header, table, content',
        fix: 'set before to one of header, table, content, such as { "op": "replace", "path": "/pages/0/before", "value": "header" }',
      },
      {
        path: "/pages/1/after",
        message:
          'after "content.nope" names no block settings.workspace.members declares: a running page drops the blocks anchored on a nested block it does not declare, so the built page would not draw them; the viewer draws them at the end of the page. The blocks it declares here are content.tasks, content.notes',
        fix: 'set after to one of content.tasks, content.notes, such as { "op": "replace", "path": "/pages/1/after", "value": "content.tasks" }',
      },
    ]);
  });

  it("draws a target no running module registers as the extending pages alone, before group, after group, then the rest, and warns at each page's extends (fails when the pages vanish, the target's placeholder returns or the warning is missing)", () => {
    const result = compiled(
      specOf([
        extension("tail", MEMBERS),
        extension("after", MEMBERS, { after: "table" }),
        extension("before", MEMBERS, { before: "table" }),
      ]),
      [],
    );

    expect(drawn(result)).to.deep.equal(["before", "after", "tail"]);
    expect(result.pages[0]?.tree.some((node) => node.live)).to.equal(false);
    expect(
      result.warnings.map(({ path, message }) => ({ path, message })),
    ).to.deep.equal(
      [0, 1, 2].map((index) => ({
        path: `/pages/${index}/extends`,
        message: `extends "${MEMBERS}", which no running module registers: the viewer draws the page's blocks alone`,
      })),
    );
    expect(result.warnings[0]?.fix).to.equal(
      `install the module that registers ${MEMBERS}, or name a page the project has, { "op": "replace", "path": "/pages/0/extends", "value": "<full page id>" }`,
    );
  });

  it("takes the target's registered title, icon and description for the page, and the lead's when no module registers the target (fails when the lead's title is shown over the real page's)", () => {
    const spec = specOf([
      extension("lead", MEMBERS, { icon: "i-ph-star", description: "Lead" }),
    ]);

    const [real] = compiled(spec).pages;
    const [fallback] = compiled(spec, []).pages;

    expect(real).to.include({
      id: "lead",
      title: "$page.settings.members.title",
      icon: "i-ph-users",
      description: "$page.settings.members.description",
    });
    expect(fallback).to.include({
      id: "lead",
      title: "lead title",
      icon: "i-ph-star",
      description: "Lead",
    });
  });

  it("marks each real block with the page that serves it, its API path and its key, and every other node with none (fails when a mockup block is taken for a real one or a real block loses its page)", () => {
    const result = compiled(
      specOf([
        extension("mine", MEMBERS, { before: "content.tasks" }),
        extension("top", MEMBERS, { after: "table" }),
      ]),
    );

    const [state] = result.pages;
    const api = "/dms/pages/settings/workspace/members";
    expect(state?.tree.map((node) => node.live)).to.deep.equal([
      { page: MEMBERS, api, key: "header" },
      { page: MEMBERS, api, key: "table" },
      undefined,
      { page: MEMBERS, api, key: "content" },
    ]);
    expect(state?.tree[3]?.children?.map((node) => node.live)).to.deep.equal([
      undefined,
      { page: MEMBERS, api, key: "tasks" },
      { page: MEMBERS, api, key: "notes" },
    ]);
    expect(state?.tree[0]).to.deep.include({
      componentName: "dms-header",
      options: { title: "header" },
    });
  });

  it("refuses a spec node that carries `live`, so only a registered page makes a real block (fails when a spec can draw a node as another page's real block)", () => {
    const read = parseSpec(
      JSON.stringify(
        specOf([
          {
            id: "home",
            title: "Home",
            tree: [
              {
                type: "Section",
                live: { page: MEMBERS, api: "/dms/pages/x", key: "table" },
              },
            ],
          },
        ]),
      ),
    );

    expect(read.ok).to.equal(false);
  });
});

describe("[unit] mockup page extension pages and paths", () => {
  it("draws the target once, as the first extending page in the spec, with its menu place (fails when every extending page gets a page of its own or the lead is the first in draw order)", () => {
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
    expect(lead?.place).to.deep.equal({
      kind: "extension",
      target: MEMBERS,
      menu: "settings",
    });
  });

  it("points each extension's nodes at its own spec page and names the frame's roots by their place among the real blocks (fails when two extensions share a layout path, a real block takes no root, or a pointer reads the lead's page)", () => {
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
      "block-1": "/pages/0/tree/0",
      "block-2": "/pages/0/tree/1",
      "block-4": "/pages/1/tree/0",
    });
    expect(state.paths).not.to.have.property("block-0");
    expect(state.paths).not.to.have.property("block-3");
  });

  it("lists no spec pointer for a real block, so nothing edits or comments it (fails when a real block maps to a spec node)", () => {
    const result = compiled(specOf([extension("only", MEMBERS)]));

    const [state] = result.pages;
    expect(Object.keys(state.paths)).to.deep.equal(["block-3"]);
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
    expect(
      state.tree.map((node) => node.type ?? `live:${node.live?.key}`),
    ).to.deep.equal([
      "live:header",
      "sketch",
      "live:table",
      "Section",
      "live:content",
    ]);
    expect(state.custom).to.equal(undefined);
    expect(Object.keys(state.paths)).to.deep.equal(["block-3"]);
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
