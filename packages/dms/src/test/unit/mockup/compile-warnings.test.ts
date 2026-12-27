import { expect } from "chai";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CompiledSpec,
  compileSpec,
  type Json,
  type MockupIssue,
  mockupNameSchema,
  MockupStore,
  parseSpec,
} from "../../../mockup";
import { livePages, registeredPage } from "../../helpers/mockup-modules";
import {
  answer,
  mockupTool,
  NAME,
  useWorkspace,
  writeAnswerSchema,
} from "../../helpers/mockup-mcp";

const DEMO = mockupNameSchema.parse("demo");

function onePage(tree: Json[], fixtures: Json = {}): Json {
  return {
    version: 1,
    pages: [
      { id: "home", title: "Home", description: "Home.", fixtures, tree },
      { id: "other", title: "Other", description: "Other.", tree: [] },
    ],
  };
}

function compile(
  spec: Json,
  live?: NonNullable<Parameters<typeof compileSpec>[2]>["live"],
): CompiledSpec {
  const read = parseSpec(JSON.stringify(spec));
  if (!read.ok) throw new Error(JSON.stringify(read.issues));
  return compileSpec(DEMO, read.spec, { live });
}

function pathsOf(issues: readonly Pick<MockupIssue, "path">[]): string[] {
  return issues.map((issue) => issue.path);
}

const ROWS = { rows: [{ _id: "1", net: 2, site: "North" }] };

function table(options: Record<string, Json>): Json {
  return {
    type: "TableView",
    options: {
      caption: "Lines",
      fetchUrl: "fixture:rows",
      columns: { net: { name: "Net", type: "number" } },
      ...options,
    },
  };
}

describe("mockup compiler warnings: a row action a table does not draw", () => {
  it("warns at delete, duplicate and copyLink turned on, and at none turned off (fails when the action vanishes in silence)", () => {
    const { issues, warnings } = compile(
      onePage(
        [
          table({
            rowActions: { delete: true, duplicate: {}, copyLink: true },
          }),
          table({
            rowActions: {
              delete: false,
              duplicate: { isEnabled: false },
              details: true,
            },
          }),
        ],
        ROWS,
      ),
    );

    expect(issues).to.deep.equal([]);
    expect(pathsOf(warnings).sort()).to.deep.equal(
      ["copyLink", "delete", "duplicate"].map(
        (key) => `/pages/0/tree/0/options/rowActions/${key}`,
      ),
    );
  });
});

describe("mockup compiler warnings: a key a block does not know", () => {
  it("warns of a key a block's schema drops, naming the key and the block, and still compiles (fails when the key passes in silence or turns into an error)", () => {
    const { issues, warnings } = compile(
      onePage([
        { type: "KpiCard", options: { title: "Open", to: "page:other" } },
      ]),
    );

    expect(issues).to.deep.equal([]);
    expect(warnings).to.have.length(1);
    expect(warnings[0].path).to.equal("/pages/0/tree/0/options/to");
    expect(warnings[0].message).to.contain("KpiCard").and.contain('"to"');
  });

  it("warns of a nested key at its own pointer: a form's confirm and a field's placeholder (fails when only top-level keys are compared)", () => {
    const { issues, warnings } = compile(
      onePage([
        {
          type: "Form",
          options: {
            confirm: { title: "Sure?" },
            fields: [{ id: "ref", type: "string", placeholder: "Set later" }],
          },
        },
      ]),
    );

    expect(issues).to.deep.equal([]);
    expect(pathsOf(warnings)).to.deep.equal([
      "/pages/0/tree/0/options/confirm",
      "/pages/0/tree/0/options/fields/0/placeholder",
    ]);
    expect(warnings[1].message).to.contain('"fields.0.placeholder"');
  });

  it("warns of a TableView option the table drops, such as footer.totals (fails when the table's options are not compared)", () => {
    const { issues, warnings } = compile(
      onePage(
        [
          table({
            footer: {
              countLabel: "{count} lines",
              totals: [{ label: "Total", field: "net", op: "sum" }],
            },
          }),
        ],
        ROWS,
      ),
    );

    expect(issues).to.deep.equal([]);
    expect(pathsOf(warnings)).to.deep.equal([
      "/pages/0/tree/0/options/footer/totals",
    ]);
    expect(warnings[0].message).to.contain("TableView");
  });

  it("warns of a ResourceForm mode it has not, and takes a mode it has as known (fails when mode is read as a Form key or a wrong mode passes)", () => {
    const form = (mode: string): Json => ({
      type: "ResourceForm",
      options: {
        fetchUrl: "fixture:record",
        mode,
        fields: [{ id: "name", type: "string" }],
      },
    });
    const fixtures = { record: { name: "North" } };

    const wrong = compile(onePage([form("voir")], fixtures));
    const right = compile(onePage([form("view")], fixtures));

    expect(wrong.issues).to.deep.equal([]);
    expect(pathsOf(wrong.warnings)).to.deep.equal([
      "/pages/0/tree/0/options/mode",
    ]);
    expect(wrong.warnings[0].message)
      .to.contain('"voir"')
      .and.contain('"view"');
    expect(right.warnings).to.deep.equal([]);
  });

  it("takes a form written as its component reads it as known: a field's component, the schema and a section's fieldIds (fails when the factory's keys alone are known)", () => {
    const { issues, warnings } = compile(
      onePage([
        {
          type: "Form",
          options: {
            schema: { type: "object" },
            fields: [
              {
                id: "name",
                type: "string",
                component: { componentName: "dms-input-text" },
              },
            ],
            sections: [{ id: "main", label: "Main", fieldIds: ["name"] }],
          },
        },
      ]),
    );

    expect(issues).to.deep.equal([]);
    expect(warnings).to.deep.equal([]);
  });

  it("compiles the same spec with no warning once the key is gone (fails when a known key warns)", () => {
    const { warnings } = compile(
      onePage([{ type: "KpiCard", options: { title: "Open" } }]),
    );

    expect(warnings).to.deep.equal([]);
  });
});

describe("mockup compiler warnings: what the real block logs", () => {
  it("warns at the quick filter whose column has no values to pick, which the backend only logged (fails when the warning stays in the log)", () => {
    const { issues, warnings } = compile(
      onePage(
        [
          table({
            columns: {
              site: { name: "Site", type: "string", filterable: true },
            },
            quickFilters: [{ field: "site", label: "Site" }],
          }),
        ],
        ROWS,
      ),
    );

    expect(issues).to.deep.equal([]);
    expect(pathsOf(warnings)).to.deep.equal([
      "/pages/0/tree/0/options/quickFilters/0/field",
    ]);
    expect(warnings[0].message).to.contain('"site"').and.contain("no values");
  });

  it("does not warn of a quick filter on a column with values (fails when every quick filter warns)", () => {
    const { warnings } = compile(
      onePage(
        [
          table({
            columns: {
              active: { name: "Active", type: "boolean", filterable: true },
            },
            quickFilters: [{ field: "active", label: "Active" }],
          }),
        ],
        { rows: [{ _id: "1", active: true }] },
      ),
    );

    expect(warnings).to.deep.equal([]);
  });
});

describe("mockup compiler warnings: a page with no description", () => {
  const ADD_DESCRIPTION =
    'add one sentence saying what the page is for, { "op": "add", "path": "/pages/1/description", "value": "<what the page is for>" }';

  it("warns at a page with no description or a blank one, with the patch that adds it (fails when the page passes in silence)", () => {
    const { issues, warnings } = compile({
      version: 1,
      pages: [
        { id: "home", title: "Home", description: "Home.", tree: [] },
        { id: "bare", title: "Bare", tree: [] },
        { id: "blank", title: "Blank", description: " ", tree: [] },
      ],
    });

    expect(issues).to.deep.equal([]);
    expect(warnings).to.deep.equal([
      {
        path: "/pages/1",
        message:
          'page "bare" has no description, so the built page\'s menu entry and header show none',
        fix: ADD_DESCRIPTION,
        title: 'Page "bare" has no description',
        hint: "Add a one-sentence description",
      },
      {
        path: "/pages/2",
        message:
          'page "blank" has no description, so the built page\'s menu entry and header show none',
        fix: ADD_DESCRIPTION.replace("/pages/1/", "/pages/2/"),
        title: 'Page "blank" has no description',
        hint: "Add a one-sentence description",
      },
    ]);
  });

  it("does not warn at a page that extends another one, which draws that page's description (fails when every page must write one)", () => {
    const { warnings } = compile(
      {
        version: 1,
        pages: [
          { id: "home", title: "Home", description: "Home.", tree: [] },
          { id: "more", title: "More", extends: "settings.billing", tree: [] },
        ],
      },
      livePages(registeredPage("settings.billing", [])),
    );

    expect(warnings).to.deep.equal([]);
  });

  it("does not warn at a page copied from a built page, which has that page's description (fails when the AI must describe every built page a mockup copies)", () => {
    const { warnings } = compile({
      version: 1,
      pages: [
        {
          id: "home",
          title: "Home",
          livePage: { ref: "/home", version: "0123456789abcdef" },
          tree: [],
        },
      ],
    });

    expect(warnings).to.deep.equal([]);
  });
});

describe("mockup compiler warnings: the write tools answer done once none is left", () => {
  const workspace = useWorkspace();
  const write = mockupTool("mockup_write_spec");
  const patch = mockupTool("mockup_patch_spec");

  it("answers done: false with the fix while a page has no description, then done: true once the patch applies it (fails when a warning leaves the write done)", async () => {
    const first = await answer(
      write,
      {
        mockup: NAME,
        spec: { version: 1, pages: [{ id: "home", title: "Home", tree: [] }] },
      },
      writeAnswerSchema,
    );

    expect(first.ok).to.equal(true);
    expect(first.done).to.equal(false);
    expect(
      first.warnings.map(({ path, fix }) => ({ path, fix })),
    ).to.deep.equal([
      {
        path: "/pages/0",
        fix: 'add one sentence saying what the page is for, { "op": "add", "path": "/pages/0/description", "value": "<what the page is for>" }',
      },
    ]);
    expect(await workspace.specBytes()).to.contain('"home"');

    const fixed = await answer(
      patch,
      {
        mockup: NAME,
        patch: [
          { op: "add", path: "/pages/0/description", value: "The home page." },
        ],
      },
      writeAnswerSchema,
    );

    expect(fixed).to.deep.equal({
      ok: true,
      done: true,
      errors: [],
      warnings: [],
    });
  });
});

describe("mockup compiler warnings: where they reach the author", () => {
  const workspace = useWorkspace();
  const write = mockupTool("mockup_write_spec");
  const spec = onePage([
    { type: "KpiCard", options: { title: "Open", to: "page:other" } },
  ]);

  it("answers them on a write, which they do not refuse (fails when the write answer drops them or refuses the spec)", async () => {
    const result = await answer(
      write,
      { mockup: NAME, spec },
      writeAnswerSchema,
    );

    expect(result.ok).to.equal(true);
    expect(result.errors).to.deep.equal([]);
    expect(pathsOf(result.warnings)).to.deep.equal([
      "/pages/0/tree/0/options/to",
    ]);
    expect(JSON.parse(await workspace.specBytes())).to.deep.equal(spec);
  });

  it("puts them in the state the viewer reads (fails when the state carries the issues alone)", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dms-mockup-warnings-"));
    try {
      await mkdir(join(dir, "demo"));
      await writeFile(join(dir, "demo", "spec.json"), JSON.stringify(spec));
      const store = new MockupStore(dir);
      const state = await store.state(DEMO);
      store.close();

      expect(state?.issues).to.deep.equal([]);
      expect(pathsOf(state?.warnings ?? [])).to.deep.equal([
        "/pages/0/tree/0/options/to",
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
