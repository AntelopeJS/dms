import { expect } from "chai";
import {
  acquired,
  joined,
  lockRefusals,
  MISSING_SPEC,
  NO_PRESENCE,
  parseViewerId,
} from "../../../mockup";
import {
  NESTED,
  compiled,
  customPage,
  describeIssueText,
  pages,
  plain,
  refused,
  refusedText,
  settingsPage,
  spec,
  table,
  withModules,
} from "../../helpers/mockup-issues";

describeIssueText(
  "[unit] mockup issue text: the spec, its pages, modules and layouts",
  [
    ["a spec that is not JSON", () => refusedText("{")],
    ["a spec nested too deep", () => refusedText(NESTED)],
    [
      "a spec whose pages are not a list",
      () => refused({ version: 1, pages: 1 }),
    ],
    ["a version no spec has", () => refused({ version: 2, pages: [] })],
    [
      "a key a spec does not take",
      () => refused({ version: 1, pages: [], bogus: 1 }),
    ],
    ["a page id with the wrong format", () => refused(pages(plain("Bad Id")))],
    ["a page id that is empty", () => refused(pages(plain("")))],
    [
      "a module entry of no form",
      () => refused({ version: 1, modules: [1], pages: [] }),
    ],
    [
      "a custom page that holds blocks",
      () =>
        refused(
          pages(
            customPage({
              custom: true,
              html: "<p>x</p>",
              tree: [{ type: "Section" }],
            }),
          ),
        ),
    ],
    [
      "a custom page with no html",
      () => refused(pages(customPage({ custom: true }))),
    ],
    [
      "a page of blocks that holds a custom page's html",
      () => refused(pages(plain("a", { html: "<p>x</p>" }))),
    ],
    [
      "a route with no parent",
      () => refused(pages(plain("a", { route: ":id" }))),
    ],
    [
      "a parent no page has",
      () => refused(pages(plain("a", { parent: "ghost" }))),
    ],
    [
      "parents that lead back to the page",
      () =>
        refused(
          pages(plain("a", { parent: "b" }), plain("b", { parent: "a" })),
        ),
    ],
    [
      "two categories with one id",
      () =>
        refused({
          version: 1,
          categories: [
            { id: "c", title: "C" },
            { id: "c", title: "D" },
          ],
          pages: [],
        }),
    ],
    [
      "two sidebar widgets with one id",
      () =>
        refused({
          version: 1,
          sidebar: {
            widgets: [
              { id: "w", html: "<p>a</p>" },
              { id: "w", html: "<p>b</p>" },
            ],
          },
          pages: [],
        }),
    ],
    ["two pages with one id", () => refused(pages(plain("a"), plain("a")))],
    [
      "a category no spec category has",
      () => refused(pages(plain("a", { category: "ghost" }))),
    ],
    [
      "a module listed twice",
      () => refused({ version: 1, modules: ["media", "media"], pages: [] }),
    ],
    [
      "a settings page that takes a category",
      () => refused(pages(settingsPage({ category: "c" }))),
    ],
    [
      "a page whose module no spec lists",
      () => refused(pages(plain("a", { module: "media" }))),
    ],
    [
      "a page that sets a module and extends",
      () =>
        refused({
          version: 1,
          modules: ["media"],
          pages: [plain("a", { module: "media", extends: "x.y" })],
        }),
    ],
    [
      "a module page that sets a category",
      () =>
        refused({
          version: 1,
          modules: ["media"],
          categories: [{ id: "c", title: "C" }],
          pages: [plain("a", { module: "media", category: "c" })],
        }),
    ],
    [
      "a placement with no extends",
      () => refused(pages(plain("a", { before: "tabel" }))),
    ],
    [
      "an extension with two anchors",
      () =>
        refused(pages(plain("a", { extends: "x.y", before: "a", after: "b" }))),
    ],
    [
      "an extension of a page of the spec",
      () => refused(pages(plain("a"), plain("b", { extends: "a" }))),
    ],
    [
      "two layouts with one id",
      () =>
        refused({
          version: 1,
          layouts: [
            { id: "k", title: "K", header: { html: "<p>h</p>" } },
            { id: "k", title: "K", header: { html: "<p>h</p>" } },
          ],
          pages: [],
        }),
    ],
    [
      "a layout that draws nothing",
      () =>
        refused({ version: 1, layouts: [{ id: "k", title: "K" }], pages: [] }),
    ],
    [
      "a page whose layout no spec layout has",
      () =>
        refused(pages(plain("a", { layout: { type: "custom", id: "ghost" } }))),
    ],
    [
      "a generated field of an unknown kind",
      () =>
        refused(
          spec([], { people: { $generate: { fields: { bad: "phone" } } } }),
        ),
    ],
    [
      "a generated range that runs backwards",
      () =>
        refused(
          spec([], {
            people: { $generate: { fields: { back: { money: [5, 1] } } } },
          }),
        ),
    ],
    [
      "a tab with a key no tab has",
      () =>
        compiled(
          spec([table({ tabs: [{ id: "all", label: "All", color: "x" }] })]),
        ),
    ],
    [
      "a module no catalog lists",
      () => withModules({ version: 1, modules: ["dms-members"], pages: [] }),
    ],
    [
      "a custom module on a catalog id",
      () =>
        withModules({
          version: 1,
          modules: [{ id: "media", title: "Media" }],
          pages: [],
        }),
    ],
    [
      "a block another viewer is editing",
      () => {
        const ada = parseViewerId("11111111-1111-4111-8111-111111111111");
        if (!ada) throw new Error("the viewer id is invalid");
        const file = spec([{ id: "b-aaaaaaaa", type: "Section" }]);
        const joinedTable = joined(NO_PRESENCE, ada, {
          userId: "u1",
          name: "Ada",
        });
        const taken =
          joinedTable &&
          acquired(joinedTable, {
            viewer: ada,
            anchor: { block: "b-aaaaaaaa", steps: [] },
            tree: {
              pages: [
                { id: "home", tree: [{ id: "b-aaaaaaaa", children: [] }] },
              ],
            },
            now: 1,
          });
        if (taken?.kind !== "granted")
          throw new Error("the lock was not granted");
        return lockRefusals(taken.table, {
          viewer: undefined,
          file,
          next: spec([]),
          now: 2,
        });
      },
    ],
    ["a mockup whose spec file is gone", () => [MISSING_SPEC]],
  ],
);

describe("[unit] mockup issue text: a module the catalog lacks", () => {
  it("names the module in the title and keeps the sentence that lists every module (fails when the title is the backend's sentence)", async () => {
    const [issue] = await withModules({
      version: 1,
      modules: ["dms-members"],
      pages: [],
    });

    expect(issue.title).to.equal('No module has the id "dms-members"');
    expect(issue.message).to.contain("the modules are");
  });
});

describe("[unit] mockup issue text: a value the spec leaves out", () => {
  const titleAt = (issues: ReturnType<typeof refused>, path: string) =>
    issues.find((issue) => issue.path === path)?.title;

  it("says a missing page title, version, sketch markup and generated fields are missing (fails when the zod code of an absent value is worded as a wrong value)", () => {
    expect(
      titleAt(
        refused({ version: 1, pages: [{ id: "a", tree: [] }] }),
        "/pages/0/title",
      ),
    ).to.equal('"title" is missing');
    expect(titleAt(refused({ pages: [] }), "/version")).to.equal(
      '"version" is missing',
    );
    expect(
      titleAt(
        compiled(spec([{ type: "sketch", options: { height: 120 } }])),
        "/pages/0/tree/0/options/html",
      ),
    ).to.equal('"html" is missing');
    expect(
      titleAt(
        refused(spec([], { people: { $generate: { count: 2 } } })),
        "/pages/0/fixtures/people/$generate/fields",
      ),
    ).to.equal('"fields" is missing');
  });

  it("still says a written title of the wrong kind and an unknown version are wrong, null among them (fails when every refused value is read as absent)", () => {
    for (const title of [5, null]) {
      expect(
        titleAt(
          refused({ version: 1, pages: [{ id: "a", title, tree: [] }] }),
          "/pages/0/title",
        ),
      ).to.equal('Wrong kind of value for "title"');
    }
    expect(titleAt(refused({ version: 2, pages: [] }), "/version")).to.equal(
      '"version" is not an allowed value',
    );
  });
});

describe("[unit] mockup issue text: a money bound with a fraction", () => {
  it("shows the hint whole, its example included (fails when the hint is longer than the Problems row and is cut)", () => {
    const [issue] = refused(
      spec([], {
        people: { $generate: { fields: { paid: { money: [1.5, 5] } } } },
      }),
    );

    expect(issue.title).to.equal("A money bound has a fraction");
    expect(issue.hint).to.match(/1000 for 10\.00$/);
  });
});
