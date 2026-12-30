import { expect } from "chai";
import {
  compileSpec,
  compileSpecWithModules,
  type Json,
  type JsonObject,
  type MockupWarning,
  userText,
  WARNING_HINT_MAX,
  WARNING_TITLE_MAX,
} from "../../../mockup";
import {
  DEMO,
  parsed as read,
  scanUserTextLiterals,
} from "../../helpers/mockup-issues";
import {
  liveBlock,
  livePages,
  moduleContext,
  registeredPage,
} from "../../helpers/mockup-modules";

const MEMBERS = "settings.workspace.members";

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
    { load: async () => context },
  ).then(({ warnings }) => warnings);
}

describe("[unit] mockup warning text: wording", () => {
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

describe("[unit] mockup userText static invariant", () => {
  it("keeps every userText call literal non-empty and free of JSON, backticks, newlines, or tool names (fails when a producer leaks syntax or tool names into Problems menu text)", () => {
    const { calls, violations } = scanUserTextLiterals();

    expect(calls).to.be.greaterThan(100);
    expect(violations).to.deep.equal([]);
  });

  it("clips title and hint to the Problems menu caps with a trailing ellipsis (fails when clipping is dropped)", () => {
    const clipped = userText("T".repeat(200), "H".repeat(200));

    expect(clipped.title.length).to.equal(WARNING_TITLE_MAX);
    expect(clipped.title.endsWith("…")).to.equal(true);
    expect(clipped.hint.length).to.equal(WARNING_HINT_MAX);
    expect(clipped.hint.endsWith("…")).to.equal(true);
  });
});
