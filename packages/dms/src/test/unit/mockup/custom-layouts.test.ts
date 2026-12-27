import Ajv2020 from "ajv/dist/2020";
import { expect } from "chai";
import {
  compileSpec,
  type JsonObject,
  mockupNameSchema,
  parseSpec,
} from "../../../mockup";
import { MOCKUP_SPEC_SCHEMA } from "../../helpers/mockup-spec-schema";

const NAME = mockupNameSchema.parse("kiosk");

const validate = new Ajv2020({ validateFormats: false }).compile(
  MOCKUP_SPEC_SCHEMA,
);

const KIOSK: JsonObject = {
  id: "kiosk",
  title: "Kiosk",
  dashboard: false,
  header: {
    html: '<div class="bar">Store 12 · Counter</div>',
    css: ".bar{padding:16px;font-weight:600}",
    height: 64,
  },
  footer: {
    html: '<div class="bar">Need help? Call 555-0100</div>',
    css: ".bar{padding:12px}",
    height: 48,
  },
};

const KPI = { type: "KpiCard", options: { title: "Queue", staticValue: 7 } };

const EXAMPLE: JsonObject = {
  version: 1,
  title: "Settings and layouts",
  modules: ["saas", "mailing"],
  layouts: [KIOSK],
  pages: [
    { id: "home", title: "Home", tree: [KPI] },
    { id: "new-order", title: "New order", layout: "form-page", tree: [KPI] },
    {
      id: "counter",
      title: "Counter",
      layout: { type: "custom", id: "kiosk" },
      tree: [KPI],
    },
    {
      id: "notifications",
      title: "Notifications",
      icon: "i-ph-bell",
      settings: true,
      tree: [KPI],
    },
  ],
};

const COUNTER: JsonObject = {
  id: "counter",
  title: "Counter",
  layout: { type: "custom", id: "kiosk" },
  tree: [],
};

function specWith(
  layouts: JsonObject[],
  pages: JsonObject[] = [COUNTER],
): JsonObject {
  return { version: 1, layouts, pages };
}

function issuesOf(spec: JsonObject): Array<{ path: string; message: string }> {
  const read = parseSpec(JSON.stringify(spec));
  return read.ok ? [] : read.issues;
}

function pathsOf(spec: JsonObject): string[] {
  return issuesOf(spec).map((issue) => issue.path);
}

/** The first page's layout once `layouts` is compiled, which must be a custom one, and the issues of the compile. */
function compiled(layouts: JsonObject[]) {
  const read = parseSpec(JSON.stringify(specWith(layouts)));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  const result = compileSpec(NAME, read.spec);
  const layout = result.pages[0]?.layout;
  if (layout?.type !== "custom")
    throw new Error("the page has no custom layout");
  return { layout, issues: result.issues, warnings: result.warnings };
}

describe("[unit] mockup custom layouts, as the viewer draws them", () => {
  it("reads the example spec, its settings page and its custom layout, in the zod model and in the JSON Schema alike (fails when either model lags the other)", () => {
    expect(issuesOf(EXAMPLE)).to.deep.equal([]);
    expect(validate(EXAMPLE)).to.equal(true);
  });

  it("hands the page that names a layout its resolved state: the title, whether the dashboard stays and each region (fails when the page keeps the bare reference)", () => {
    const { layout, issues } = compiled([KIOSK]);

    expect(issues).to.deep.equal([]);
    expect(layout).to.deep.equal({
      type: "custom",
      id: "kiosk",
      title: "Kiosk",
      dashboard: false,
      header: {
        html: '<div class="bar">Store 12 · Counter</div>',
        css: ".bar{padding:16px;font-weight:600}",
        height: 64,
      },
      footer: {
        html: '<div class="bar">Need help? Call 555-0100</div>',
        css: ".bar{padding:12px}",
        height: 48,
      },
    });
  });

  it("links a region to a page of the spec and warns of a literal colour in its css, as any sketch does (fails when a region is checked by rules of its own)", () => {
    const { layout, issues, warnings } = compiled([
      {
        id: "kiosk",
        title: "Kiosk",
        aside: {
          html: '<a href="page:counter">Counter</a>',
          css: "a{color:#c10007}",
        },
      },
    ]);

    expect(issues).to.deep.equal([]);
    expect(layout.aside?.html).to.equal(
      '<a href="/studio/kiosk?page=counter" target="_top">Counter</a>',
    );
    expect(warnings.map(({ path }) => path)).to.include("/layouts/0/aside/css");
  });

  it("keeps the dashboard, and gives each region its height and the aside its width and side, when the layout names none (fails when a default is missing, or the header and the footer share one height)", () => {
    const { layout } = compiled([
      {
        id: "kiosk",
        title: "Kiosk",
        header: { html: "<p>h</p>" },
        aside: { html: "<p>a</p>" },
        footer: { html: "<p>f</p>" },
      },
    ]);

    expect(layout).to.deep.equal({
      type: "custom",
      id: "kiosk",
      title: "Kiosk",
      dashboard: true,
      header: { html: "<p>h</p>", height: 64 },
      aside: { html: "<p>a</p>", height: 480, width: 280, side: "end" },
      footer: { html: "<p>f</p>", height: 48 },
    });
  });

  it("keeps the width, the side and the height the aside names, and a region the layout lacks stays absent (fails when the aside's own values are overwritten, or an absent region is drawn empty)", () => {
    const { layout } = compiled([
      {
        id: "kiosk",
        title: "Kiosk",
        aside: { html: "<p>a</p>", width: 200, side: "start", height: 300 },
      },
    ]);

    expect(layout).to.deep.equal({
      type: "custom",
      id: "kiosk",
      title: "Kiosk",
      dashboard: true,
      aside: { html: "<p>a</p>", height: 300, width: 200, side: "start" },
    });
  });

  it("draws no markup a sketch may not hold, and lists it at the region's field, as a sidebar widget's is (fails when a script reaches the page's frame)", () => {
    const { layout, issues } = compiled([
      {
        id: "kiosk",
        title: "Kiosk",
        header: { html: "<p>Hi</p><script>alert(1)</script>" },
        aside: {
          html: "<p>a</p>",
          css: "p { background: url(https://example.com/x.png); }",
        },
      },
    ]);

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/layouts/0/header/html",
      "/layouts/0/aside/css",
    ]);
    expect(layout.header?.html).to.equal("");
    expect(layout.aside?.css).to.equal(undefined);
  });
});

describe("[unit] mockup custom layouts, what the spec refuses", () => {
  it("refuses a second layout of one id, at its id, and a layout that draws nothing, at the layout (fails when two layouts share an id, or one with no header, aside or footer passes)", () => {
    const spec = specWith([
      KIOSK,
      { id: "kiosk", title: "Again", header: { html: "<p>h</p>" } },
      { id: "bare", title: "Bare", dashboard: false },
    ]);

    expect(pathsOf(spec)).to.deep.equal(["/layouts/1/id", "/layouts/2"]);
  });

  it("refuses a layout that draws nothing in the JSON Schema too, so an editor flags it as the spec does (fails when the rule is only the schema's description)", () => {
    expect(
      validate(specWith([{ id: "bare", title: "Bare", dashboard: false }])),
    ).to.equal(false);
    expect(validate(specWith([KIOSK]))).to.equal(true);
  });

  it("refuses a page that names a layout the spec lacks, at the layout's id, listing the ones it has (fails when a typo in a layout id passes)", () => {
    const typo = {
      ...COUNTER,
      layout: { type: "custom", id: "kioks" },
    };
    const issues = issuesOf(specWith([KIOSK], [typo]));

    expect(issues.map((issue) => issue.path)).to.deep.equal([
      "/pages/0/layout/id",
    ]);
    expect(issues[0]?.message).to.contain("kiosk");
    expect(issuesOf({ version: 1, pages: [typo] })[0]?.message).to.contain(
      "no layouts",
    );
  });

  it("takes a custom layout only as the object, with no options, and a name only for the DMS's own layouts (fails when `custom` or a layout's id is read as a layout name, or `options` is taken)", () => {
    const named = (layout: JsonObject | string) =>
      pathsOf(specWith([KIOSK], [{ ...COUNTER, layout }]));

    expect(named("custom")).to.deep.equal(["/pages/0/layout"]);
    expect(named("kiosk")).to.deep.equal(["/pages/0/layout"]);
    const malformed: JsonObject[] = [
      { type: "custom" },
      { type: "custom", id: "kiosk", options: {} },
      { type: "custom", id: "Kiosk" },
    ];
    for (const layout of malformed) {
      const paths = named(layout);
      expect(paths, JSON.stringify(layout)).to.not.deep.equal([]);
      for (const path of paths) {
        expect(path, JSON.stringify(layout)).to.match(/^\/pages\/0\/layout/);
      }
    }
  });

  it("leaves the check of which layouts a page names to the spec, so the JSON Schema takes a name the spec then refuses (fails when the JSON Schema claims to know the spec's layout ids)", () => {
    const typo = specWith(
      [KIOSK],
      [{ ...COUNTER, layout: { type: "custom", id: "x" } }],
    );

    expect(validate(typo)).to.equal(true);
    expect(pathsOf(typo)).to.deep.equal(["/pages/0/layout/id"]);
  });
});

describe("[unit] mockup custom layouts, the bounds both models keep", () => {
  const withLayout = (layout: JsonObject) =>
    specWith([{ id: "kiosk", title: "Kiosk", ...layout }]);

  it("takes a region's height from 32 to 1200, the aside's width from 120 to 480 and its side start or end (fails when a bound of the zod model or the JSON Schema drifts)", () => {
    const accepted: JsonObject[] = [
      { header: { html: "", height: 32 } },
      { footer: { html: "", height: 1200 } },
      { aside: { html: "", width: 120, side: "start" } },
      { aside: { html: "", width: 480, height: 1200 } },
    ];
    for (const layout of accepted) {
      const spec = withLayout(layout);
      expect(issuesOf(spec), JSON.stringify(layout)).to.deep.equal([]);
      expect(validate(spec), JSON.stringify(layout)).to.equal(true);
    }
  });

  it("refuses a height or width outside them, a side the page has not, an unknown field, a missing html, a layout field that is no boolean and too much markup, in both models (fails when either model lets one through)", () => {
    const refused: JsonObject[] = [
      { header: { html: "", height: 31 } },
      { footer: { html: "", height: 1201 } },
      { header: { html: "", height: 64.5 } },
      { aside: { html: "", width: 119 } },
      { aside: { html: "", width: 481 } },
      { aside: { html: "", side: "left" } },
      { header: { html: "", color: "red" } },
      { header: { css: ".a{}" } },
      { dashboard: "no", header: { html: "" } },
      { header: { html: "x".repeat(512 * 1024 + 1) } },
    ];
    for (const layout of refused) {
      const spec = withLayout(layout);
      expect(
        issuesOf(spec),
        JSON.stringify(layout).slice(0, 80),
      ).to.not.deep.equal([]);
      expect(validate(spec), JSON.stringify(layout).slice(0, 80)).to.equal(
        false,
      );
    }
  });

  it("takes ten layouts and refuses an eleventh, at the list (fails when the limit is dropped from either model)", () => {
    const many = (count: number) =>
      specWith(
        Array.from({ length: count }, (_, index) => ({
          id: `l${index}`,
          title: "L",
          header: { html: "" },
        })),
        [],
      );

    expect(issuesOf(many(10))).to.deep.equal([]);
    expect(validate(many(10))).to.equal(true);
    expect(pathsOf(many(11))).to.deep.equal(["/layouts"]);
    expect(validate(many(11))).to.equal(false);
  });
});
