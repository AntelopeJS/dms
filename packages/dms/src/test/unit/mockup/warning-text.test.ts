import { expect } from "chai";
import {
  compileSpec,
  compileSpecWithModules,
  type Json,
  type JsonObject,
  type MockupWarning,
  mockupNameSchema,
  parseSpec,
  WARNING_HINT_MAX,
  WARNING_TITLE_MAX,
} from "../../../mockup";
import {
  liveBlock,
  livePages,
  moduleContext,
  registeredPage,
} from "../../helpers/mockup-modules";

const DEMO = mockupNameSchema.parse("demo");

const MEMBERS = "settings.workspace.members";

const LONG_TARGET = `settings.workspace.${"segment-".repeat(6)}members`;

function read(spec: JsonObject) {
  const parsed = parseSpec(JSON.stringify(spec));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.spec;
}

function page(
  tree: Json[],
  fixtures: Json = {},
  extra: JsonObject = {},
): JsonObject {
  return {
    version: 1,
    pages: [
      {
        id: "home",
        title: "Home",
        description: "Home.",
        fixtures,
        tree,
        ...extra,
      },
    ],
  };
}

function warningsOf(
  spec: JsonObject,
  pages = [
    registeredPage(MEMBERS, [
      liveBlock("header"),
      liveBlock("content", [liveBlock("tasks")]),
    ]),
  ],
): MockupWarning[] {
  return compileSpec(DEMO, read(spec), { live: livePages(...pages) }).warnings;
}

const kpi = (fixture: Json): [JsonObject, Json] => [
  page(
    [
      {
        type: "KpiCard",
        options: { title: "Revenue", fetchUrl: "fixture:revenue" },
      },
    ],
    { revenue: fixture },
  ),
  fixture,
];

const extension = (id: string, extra: JsonObject): JsonObject => ({
  id,
  title: id,
  extends: MEMBERS,
  tree: [{ type: "Section", options: { title: id } }],
  ...extra,
});

function modulesWarnings(
  state: "missing" | "unreadable" | "disabled" | "stopped",
): Promise<MockupWarning[]> {
  const declared = {
    key: "media",
    package: "@antelopejs/dms-media",
    range: "^1.0.0",
    disabled: state === "disabled",
  };
  const isDeclared = state === "disabled" || state === "stopped";
  const context = {
    ...moduleContext({
      declarations: new Map(isDeclared ? [["media", declared]] : []),
    }),
    ...(state === "unreadable" && { declarationsError: "a secret is not set" }),
  };
  return compileSpecWithModules(
    DEMO,
    read({ ...page([]), modules: ["media"] }),
    undefined,
    async () => context,
  ).then(({ warnings }) => warnings);
}

const CASES: ReadonlyArray<
  [string, () => MockupWarning[] | Promise<MockupWarning[]>]
> = [
  [
    "a key a block does not know",
    () =>
      warningsOf(
        page([{ type: "KpiCard", options: { title: "Open", to: "page:x" } }]),
      ),
  ],
  [
    "a nested key a block does not know",
    () =>
      warningsOf(
        page([
          {
            type: "Form",
            options: {
              fields: [{ id: "ref", type: "string", placeholder: "Later" }],
            },
          },
        ]),
      ),
  ],
  [
    "a page with no description",
    () =>
      warningsOf({
        version: 1,
        pages: [{ id: "bare", title: "Bare", tree: [] }],
      }),
  ],
  [
    "a quick filter on a column with no values",
    () =>
      warningsOf(
        page(
          [
            {
              type: "TableView",
              options: {
                caption: "Lines",
                fetchUrl: "fixture:rows",
                columns: {
                  site: { name: "Site", type: "string", filterable: true },
                },
                quickFilters: [{ field: "site", label: "Site" }],
              },
            },
          ],
          { rows: [{ _id: "1", site: "North" }] },
        ),
      ),
  ],
  [
    "a ResourceForm mode it has not",
    () =>
      warningsOf(
        page(
          [
            {
              type: "ResourceForm",
              options: {
                fetchUrl: "fixture:record",
                mode: "voir",
                fields: [{ id: "name", type: "string" }],
              },
            },
          ],
          { record: { name: "North" } },
        ),
      ),
  ],
  [
    "a ResourceForm mode that is not a word",
    () =>
      warningsOf(
        page(
          [
            {
              type: "ResourceForm",
              options: {
                fetchUrl: "fixture:record",
                mode: { nested: ["x"] },
                fields: [{ id: "name", type: "string" }],
              },
            },
          ],
          { record: { name: "North" } },
        ),
      ),
  ],
  [
    "a fixture that is not an object",
    () => warningsOf(kpi([{ month: "jan", value: 12 }])[0]),
  ],
  [
    "a fixture value of the wrong type",
    () => warningsOf(kpi({ value: "12" })[0]),
  ],
  ["a fixture missing a required key", () => warningsOf(kpi({ delta: 1 })[0])],
  [
    "a fixture key the block does not read",
    () => warningsOf(kpi({ value: 1, trend: [1, 2] })[0]),
  ],
  [
    "a fixture whose option shape is wrong, as `must be [..] (details)`",
    () =>
      warningsOf(
        page([{ type: "StatGroup", options: { fetchUrl: "fixture:stats" } }], {
          stats: { items: [{ value: 8 }] },
        }),
      ),
  ],
  [
    "a form fixture that is not a record object",
    () =>
      warningsOf(
        page(
          [
            {
              type: "Form",
              options: {
                fetchUrl: "fixture:record",
                fields: [{ id: "name", type: "string" }],
              },
            },
          ],
          { record: "North" },
        ),
      ),
  ],
  [
    "a delta with no PeriodSelector",
    () => warningsOf(kpi({ value: 1, delta: 2 })[0]),
  ],
  [
    "a delta and a previousValue with no PeriodSelector",
    () => warningsOf(kpi({ value: 1, delta: 2, previousValue: 1 })[0]),
  ],
  [
    "an anchor the target lacks",
    () =>
      warningsOf({
        version: 1,
        pages: [extension("lost", { before: "tabel" })],
      }),
  ],
  [
    "a nested anchor the target lacks",
    () =>
      warningsOf({
        version: 1,
        pages: [extension("lost", { after: "content.nope" })],
      }),
  ],
  [
    "an anchor on a target that declares no block",
    () =>
      warningsOf(
        { version: 1, pages: [extension("lost", { before: "tabel" })] },
        [registeredPage(MEMBERS, [])],
      ),
  ],
  [
    "a page that extends a page no module registers",
    () =>
      warningsOf({
        version: 1,
        pages: [
          { ...extension("more", {}), extends: "dms-members.members-list" },
        ],
      }),
  ],
  [
    "a page that extends a page with a very long id",
    () =>
      warningsOf({
        version: 1,
        pages: [{ ...extension("more", {}), extends: LONG_TARGET }],
      }),
  ],
  [
    "a listed module the project does not have",
    () => modulesWarnings("missing"),
  ],
  [
    "a listed module of a project whose config does not load",
    () => modulesWarnings("unreadable"),
  ],
  ["a listed module its config disables", () => modulesWarnings("disabled")],
  [
    "a listed module the backend does not run",
    () => modulesWarnings("stopped"),
  ],
];

describe("[unit] mockup warning text: what the Problems menu shows", () => {
  for (const [kind, warnings] of CASES) {
    it(`heads the warning of ${kind} with a short title and a short hint, with no JSON, backtick or tool name (fails when a producer sends no title or hint, or a sentence the menu wraps)`, async () => {
      const found = await warnings();

      expect(found, "the case produced no warning").to.not.have.length(0);
      for (const { title, hint } of found) {
        expect(title).to.be.a("string").and.not.equal("");
        expect(hint).to.be.a("string").and.not.equal("");
        expect(title.length, title).to.be.at.most(WARNING_TITLE_MAX);
        expect(hint.length, hint).to.be.at.most(WARNING_HINT_MAX);
        for (const text of [title, hint]) {
          expect(text).to.not.match(/[{}`\n]|mockup_|"op"/);
        }
      }
    });
  }

  it("keeps the agent's message and fix beside the title and hint (fails when the short text replaces what the write tools answer)", async () => {
    const [warning] = warningsOf(
      page([{ type: "KpiCard", options: { title: "Open", to: "page:x" } }]),
    );

    expect(warning.title).to.equal('KpiCard does not know the key "to"');
    expect(warning.hint).to.equal("Remove the key");
    expect(warning.message).to.contain("so the mockup draws nothing");
    expect(warning.fix).to.contain('"op": "remove"');
  });

  it("names a nested unknown key by its owner and the key, never its path, within the cap (fails when the title carries the key path and is clipped mid-word)", () => {
    const [warning] = warningsOf(
      page([
        {
          type: "Form",
          options: {
            fields: [{ id: "ref", type: "string", placeholder: "Later" }],
          },
        },
      ]),
    );

    expect(warning.title).to.equal(
      "Field ref does not know the key placeholder",
    );
    expect(warning.title.length).to.be.at.most(WARNING_TITLE_MAX);
  });

  it("names the module in the title and the way it is missing, never the shell command (fails when the install command or the tool name reaches the hint)", async () => {
    const [missing] = await modulesWarnings("missing");
    const [disabled] = await modulesWarnings("disabled");
    const [stopped] = await modulesWarnings("stopped");

    expect(
      [missing, disabled, stopped].map(({ title }) => title),
    ).to.deep.equal([
      "Module media is not installed",
      "Module media is disabled",
      "Module media is not running",
    ]);
    expect(missing.fix).to.contain("mockup_install_modules");
    expect(missing.hint).to.equal("Install the module");
  });
});
