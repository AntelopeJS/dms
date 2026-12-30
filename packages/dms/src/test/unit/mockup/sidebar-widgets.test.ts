import { expect } from "chai";
import { compileSpec, type Json, type JsonObject } from "../../../mockup";
import { DEMO, parsed, refused } from "../../helpers/mockup-issues";
import { validateMockupSpec } from "../../helpers/mockup-spec-schema";

const PLAN: JsonObject = {
  id: "plan",
  title: "Your plan",
  html: '<div class="plan">Pro, 3 seats left</div>',
  css: ".plan { padding: 8px; }",
};

function specWith(widgets: Json[]): JsonObject {
  return {
    version: 1,
    sidebar: { widgets },
    pages: [{ id: "home", title: "Home", tree: [] }],
  };
}

const compiled = (spec: JsonObject) => compileSpec(DEMO, parsed(spec));

const issuesOf = (spec: JsonObject): string[] =>
  refused(spec).map((issue) => issue.path);

describe("[unit] mockup sidebar widgets", () => {
  it("carries each widget into the compiled state, its markup checked and its height set (fails when the widgets are dropped or a widget has no height)", () => {
    const { sidebar, issues } = compiled(
      specWith([PLAN, { id: "help", html: "<p>Need help?</p>", height: 200 }]),
    );

    expect(issues).to.deep.equal([]);
    expect(sidebar).to.deep.equal({
      widgets: [
        {
          id: "plan",
          title: "Your plan",
          html: '<div class="plan">Pro, 3 seats left</div>',
          css: ".plan { padding: 8px; }",
          height: 120,
        },
        { id: "help", html: "<p>Need help?</p>", height: 200 },
      ],
    });
  });

  it("leaves the state without a sidebar when the spec adds none (fails when every mockup gets an empty widget list)", () => {
    expect(compiled(specWith([])).sidebar).to.equal(undefined);
    const { sidebar: _sidebar, ...bare } = specWith([]);
    expect(compiled(bare).sidebar).to.equal(undefined);
  });

  it("links a widget to a page of the spec, and refuses a link to a page it lacks at the widget's html (fails when a widget takes no page link)", () => {
    const linked = compiled(
      specWith([
        { id: "plan", html: '<a href="page:home">Home</a>' },
        { id: "help", html: '<a href="page:gone">Gone</a>' },
      ]),
    );

    expect(linked.sidebar?.widgets[0]?.html).to.equal(
      '<a href="/studio/demo?page=home" target="_top">Home</a>',
    );
    expect(linked.issues.map((issue) => issue.path)).to.deep.equal([
      "/sidebar/widgets/1/html",
    ]);
  });

  it("refuses markup a sketch may not hold, at the widget's field, and draws none of it (fails when a script reaches the sidebar)", () => {
    const { sidebar, issues } = compiled(
      specWith([
        { id: "plan", html: "<p>Plan</p><script>alert(1)</script>" },
        {
          id: "help",
          html: "<p>Help</p>",
          css: "p { background: url(https://example.com/x.png); }",
        },
      ]),
    );

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/sidebar/widgets/0/html",
      "/sidebar/widgets/1/css",
    ]);
    expect(sidebar?.widgets.map((widget) => widget.html)).to.deep.equal([
      "",
      "",
    ]);
    expect(sidebar?.widgets[1]?.css).to.equal(undefined);
  });

  it("refuses a widget id given twice, a height outside the sketch bounds and an unknown field, each at its pointer (fails when two widgets share an id)", () => {
    expect(
      issuesOf(specWith([PLAN, { ...PLAN, title: "Again" }])),
    ).to.deep.equal(["/sidebar/widgets/1/id"]);
    expect(
      issuesOf(
        specWith([
          { id: "plan", html: "", height: 40 },
          { id: "help", html: "", color: "red" },
        ]),
      ),
    ).to.deep.equal(["/sidebar/widgets/0/height", "/sidebar/widgets/1"]);
  });

  it("validates sidebar widgets and workspace in the shipped JSON Schema, accepting valid specs and refusing missing required fields, bad heights, or unknown keys (fails when the schema drops sidebar rules)", () => {
    expect(
      validateMockupSpec({
        version: 1,
        sidebar: {
          workspace: { name: "Atelier Lumen", plan: "PRO" },
          widgets: [
            PLAN,
            { id: "help", html: "<p>Need help?</p>", height: 200 },
          ],
        },
        pages: [{ id: "home", title: "Home", tree: [] }],
      }),
    ).to.equal(true);
    for (const bad of [
      specWith([{ id: "plan" }]),
      specWith([{ html: "<p>x</p>" }]),
      specWith([{ id: "plan", html: "", height: 40 }]),
      specWith([{ id: "plan", html: "", color: "red" }]),
      { version: 1, sidebar: { workspace: { plan: "PRO" } }, pages: [] },
      {
        version: 1,
        sidebar: { workspace: { name: "A", color: "red" } },
        pages: [],
      },
    ]) {
      expect(validateMockupSpec(bad), JSON.stringify(bad)).to.equal(false);
    }
  });
});

describe("[unit] mockup sidebar workspace", () => {
  it("carries the sidebar's workspace name and plan into the compiled state, with no widget needed, and none when the spec names none (fails when the workspace is dropped, needs a widget, or appears unasked)", () => {
    const named = compiled({
      version: 1,
      sidebar: { workspace: { name: "Atelier Lumen", plan: "PRO" } },
      pages: [{ id: "home", title: "Home", tree: [] }],
    });
    expect(named.issues).to.deep.equal([]);
    expect(named.sidebar).to.deep.equal({
      widgets: [],
      workspace: { name: "Atelier Lumen", plan: "PRO" },
    });

    const unnamed = compiled(specWith([PLAN]));
    expect(unnamed.sidebar?.workspace).to.equal(undefined);
  });

  it("refuses a workspace with no name or an unknown field (fails when an empty name or a stray key passes)", () => {
    const withWorkspace = (workspace: Json): JsonObject => ({
      version: 1,
      sidebar: { workspace },
      pages: [{ id: "home", title: "Home", tree: [] }],
    });
    expect(issuesOf(withWorkspace({ name: "" }))).to.not.deep.equal([]);
    expect(issuesOf(withWorkspace({ plan: "PRO" }))).to.not.deep.equal([]);
    expect(
      issuesOf(withWorkspace({ name: "A", color: "red" })),
    ).to.not.deep.equal([]);
  });
});
