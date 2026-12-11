import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ImplementInterface } from "@antelopejs/interface-core";
import { COMPOSITION_ATOMS } from "@antelopejs/interface-dms/base/composition";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import {
  createDesignSystem,
  designSystemNameSchema,
} from "../../../implementations/dms-builder/engine";
import { answerMcpMessage } from "../../../mcp/protocol";
import { defineTool, textResult } from "../../../mcp/tool";
import { MCP_TOOLS } from "../../../mcp/tools";
import { READ_THE_PREVIEW } from "../../../utils/design-context";
import { expectOk } from "../builder/harness";
import {
  createDesignFixture,
  destroyDesignFixture,
  OP_TIMEOUT,
} from "../builder/helpers/design-harness";
import { createMockup } from "../builder/helpers/design-systems-harness";
import { NAME, sketch, spec, useWorkspace } from "../../helpers/mockup-mcp";

const AnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
    isError: z.boolean().optional(),
  }),
});

const PREAMBLE = "Design context of this project.";
const COMPOSE_THEN_LIST =
  "Compose a custom part from the registry. When the registry cannot draw part of the request (an illustration, a background, a colour the tones lack), compose the rest and end your reply with the list of what is missing, each with the way to get it: a sketch limited to that part, a new registry component, or the data palette. Never add a sketch on your own.";
const SUBSTITUTED_TONE =
  "A tone you chose in place of a colour the request names (a gold tier drawn `warning`) is a colour the tones lack: list it, with the tone you used and the data palette as the way to get it (`--dms-data-1` to `--dms-data-8`, the design system's colours for series, segments and tiers).";
const VISION = "Warm, artisanal, calm. Terracotta accents on quiet neutrals.";
const BANNER = `p6c-banner-${randomBytes(4).toString("hex")}`;
const BROKEN = `p6c-broken-${randomBytes(4).toString("hex")}`;
const KIOSK = designSystemNameSchema.parse("kiosk");
let project = "";

let sessions = 0;

function newSession(): string {
  sessions += 1;
  return `design-context-${sessions}`;
}

async function call(
  sessionId: string | undefined,
  name: string,
  args: JsonValue,
): Promise<{ texts: string[]; isError: boolean }> {
  const reply = await answerMcpMessage(
    { access: "safe", tools: MCP_TOOLS },
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    sessionId,
  );
  const { content, isError } = AnswerSchema.parse(reply).result;
  return { texts: content.map(({ text }) => text), isError: isError === true };
}

function expectOkCall(answer: { texts: string[]; isError: boolean }): void {
  expect(answer.isError, answer.texts[0]).to.equal(false);
}

function contextOf(texts: readonly string[]): string | undefined {
  return texts.find((text) => text.startsWith(PREAMBLE));
}

const writeSpec = (sessionId: string | undefined) =>
  call(sessionId, "mockup_write_spec", {
    mockup: NAME,
    spec: spec(sketch("<p>a</p>")),
  });

async function writeDefinition(name: string, json: JsonValue): Promise<void> {
  const components = join(project, "design", "components");
  await mkdir(components, { recursive: true });
  await writeFile(join(components, `${name}.json`), JSON.stringify(json));
}

function rowOf(context: string, name: string): string {
  const row = context
    .split("\n")
    .find((line) => line.startsWith(`| \`${name}\` |`));
  expect(row, `no registry row for ${name}`).to.be.a("string");
  return row ?? "";
}

useWorkspace();

function useBrandedProject(): void {
  before(() => {
    ImplementInterface(Builder, implementation);
  });

  beforeEach(async () => {
    project = createDesignFixture().root;
    const written = await call(undefined, "design_update", {
      action: "Set the brand",
      theme: { brand: { name: "Maison Ocre" }, roles: { primary: "orange" } },
      vision: VISION,
    });
    expect(written.isError, written.texts[0]).to.equal(false);
  });

  afterEach(() => {
    destroyDesignFixture();
  });
}

describe("[unit] the design context the MCP server gives a design session", function () {
  this.timeout(OP_TIMEOUT);
  useBrandedProject();

  it("gives the first mockup answer of a session the brand, its vision, its color roles and public variables, then the registry and the rules, the study's compose-then-list text word for word with the substituted tone after it (fails when any of them is left out or reworded, or the tool's own answer moves)", async () => {
    const { texts, isError } = await writeSpec(newSession());

    expect(isError).to.equal(false);
    expect(JSON.parse(texts[0] ?? "")).to.include({ ok: true });
    const context = contextOf(texts) ?? "";
    expect(texts.indexOf(context)).to.equal(texts.length - 1);
    expect(context).to.contain("# Maison Ocre");
    expect(context).to.contain(VISION);
    expect(context).to.contain("| primary | orange |");
    expect(context).to.contain("`--ui-primary`");
    expect(context).to.contain("## Component registry");
    expect(context).to.contain(`${COMPOSE_THEN_LIST} ${SUBSTITUTED_TONE}`);
    expect(context).to.contain(READ_THE_PREVIEW);
  });

  it("lists every atom of the contract the mockup validator checks, with each of its props, each value an enum prop allows and its slots, and no other component (fails when the registry and the validator drift apart)", async () => {
    const context = contextOf((await writeSpec(newSession())).texts) ?? "";

    for (const [name, contract] of Object.entries(COMPOSITION_ATOMS)) {
      const row = rowOf(context, name);
      expect(row).to.contain(contract.description);
      for (const [prop, schema] of Object.entries(contract.props)) {
        expect(row, `${name}.${prop}`).to.contain(`\`${prop}\`:`);
        const values = z.toJSONSchema(schema).enum ?? [];
        for (const value of values) {
          expect(row, `${name}.${prop}`).to.contain(String(value));
        }
      }
      for (const slot of contract.slots) expect(row).to.contain(slot);
    }
    const listed = [...context.matchAll(/^\| `(Dms\w+)` \|/gmu)].map(
      ([, name]) => name,
    );
    expect(listed).to.deep.equal(Object.keys(COMPOSITION_ATOMS));
  });

  it("lists the project's named compositions with their props, and leaves out one the validator refuses (fails when an agent is offered a composition it cannot use)", async () => {
    await writeDefinition(BANNER, {
      description: "The loyalty banner of the customer pages.",
      props: {
        title: { default: "Loyalty programme", description: "Its heading." },
      },
      tree: {
        component: "DmsCardPanel",
        children: [
          { component: "DmsSectionHeader", props: { title: "$props.title" } },
        ],
      },
    });
    await writeDefinition(BROKEN, { tree: { component: "DmsMarquee" } });

    const context = contextOf((await writeSpec(newSession())).texts) ?? "";

    expect(rowOf(context, BANNER)).to.contain(
      '`title` (default "Loyalty programme"): Its heading.',
    );
    expect(context).to.contain('"uses": "<name>"');
    expect(context).not.to.contain(BROKEN);
  });

  it("gives a session the context once, again when the design system or a named composition changes, and each session its own (fails when it repeats on every answer or never comes back)", async () => {
    const session = newSession();

    expect(contextOf((await writeSpec(session)).texts)).to.be.a("string");
    expect(
      contextOf(
        (await call(session, "mockup_read_spec", { mockup: NAME })).texts,
      ),
    ).to.equal(undefined);
    expect(contextOf((await writeSpec(newSession())).texts)).to.be.a("string");

    await call(undefined, "design_update", {
      action: "Change the vision",
      vision: "Cool and precise.",
    });
    const changed = contextOf((await writeSpec(session)).texts) ?? "";
    expect(changed).to.contain("Cool and precise.");
    expect(contextOf((await writeSpec(session)).texts)).to.equal(undefined);

    await writeDefinition(BANNER, { tree: { component: "DmsCardPanel" } });
    expect(contextOf((await writeSpec(session)).texts)).to.contain(BANNER);
  });

  it("keeps the context of the DMS default with a vision under 8 kB, about two V7 contexts (fails when it grows past what a session should carry)", async () => {
    const context = contextOf((await writeSpec(newSession())).texts) ?? "";

    expect(Buffer.byteLength(context)).to.be.within(1, 8000);
  });
});

describe("[unit] the design tools of a real page and the tools outside a design", function () {
  this.timeout(OP_TIMEOUT);
  useBrandedProject();

  it("gives the first answer of a tool that designs a real page the context, before anything is composed, and the same session no second copy from a mockup tool (fails when only mockup tools carry it, as the chat designing the Home page found)", async () => {
    const session = newSession();

    const catalog = await call(session, "builder_catalog", {});
    expect(catalog.isError, catalog.texts[0]).to.equal(false);
    expect(contextOf(catalog.texts)).to.contain("## Component registry");
    expect(contextOf((await call(session, "design_get", {})).texts)).to.equal(
      undefined,
    );
    expect(contextOf((await writeSpec(session)).texts)).to.equal(undefined);
    expect(
      contextOf((await call(newSession(), "design_get", {})).texts),
    ).to.contain(VISION);
  });

  it("marks the tools that read or write a design: the mockup tools, the block catalog, a page's structure and blocks, the design system read and the frontend layer a custom component needs (fails when a design tool is left out, or a data tool carries it)", () => {
    const marked = MCP_TOOLS.filter((tool) => tool.designContext === true)
      .map((tool) => tool.name)
      .sort();

    expect(marked).to.deep.equal([
      "builder_add_block",
      "builder_catalog",
      "builder_compose_page",
      "builder_configure_block",
      "builder_create_frontend_layer",
      "builder_create_page",
      "builder_page_structure",
      "design_get",
      "mockup_annotations",
      "mockup_apply_to_page",
      "mockup_from_page",
      "mockup_patch_spec",
      "mockup_read_spec",
      "mockup_resolve_annotation",
      "mockup_write_spec",
    ]);
  });

  it("stays out of answers outside a design and of a failed design answer (fails when every tool, or an error, carries it)", async () => {
    const session = newSession();

    for (const name of ["builder_list_pages", "builder_list_resources"]) {
      const read = await call(session, name, {});
      expect(read.isError, read.texts[0]).to.equal(false);
      expect(contextOf(read.texts), name).to.equal(undefined);
    }
    const missing = await call(session, "mockup_read_spec", { mockup: NAME });
    expect(missing.isError).to.equal(true);
    expect(contextOf(missing.texts)).to.equal(undefined);
    expect(contextOf((await writeSpec(session)).texts)).to.be.a("string");
  });
});

describe("[unit] the design context of a mockup's design system", function () {
  this.timeout(OP_TIMEOUT);
  useBrandedProject();

  it("gives a session working on a mockup the design system that mockup uses, and one outside it the platform's (fails when the context ignores the mockup's system)", async () => {
    expectOk(createDesignSystem(KIOSK), "createDesignSystem");
    createMockup(NAME, KIOSK);
    const written = await call(undefined, "design_update", {
      action: "Try violet in the mockup",
      theme: { roles: { primary: "violet" } },
      mockup: NAME,
    });
    expect(written.isError, written.texts[0]).to.equal(false);

    const inMockup =
      contextOf(
        (await call(newSession(), "design_get", { mockup: NAME })).texts,
      ) ?? "";
    const outside =
      contextOf((await call(newSession(), "design_get", {})).texts) ?? "";

    expect(inMockup).to.contain("| primary | violet |");
    expect(outside).to.contain("| primary | orange |");
  });

  it("reads the design system of the mockup a tool names under another argument, as mockup_from_page names it in `into` (fails when only `mockup` is read)", async () => {
    expectOk(createDesignSystem(KIOSK), "createDesignSystem");
    createMockup(NAME, KIOSK);
    expectOkCall(
      await call(undefined, "design_update", {
        action: "Try violet in the mockup",
        theme: { roles: { primary: "violet" } },
        mockup: NAME,
      }),
    );
    const convert = defineTool({
      name: "convert_into",
      title: "Convert into a mockup",
      description: "A design tool that names its mockup in `into`.",
      effect: "read",
      designContext: true,
      mockupArgument: "into",
      input: z.object({ into: z.string() }),
      run: () => Promise.resolve(textResult('{"ok":true}')),
    });
    const reply = await answerMcpMessage(
      { access: "safe", tools: [convert] },
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "convert_into", arguments: { into: NAME } },
      },
      newSession(),
    );
    const texts = AnswerSchema.parse(reply).result.content.map(
      ({ text }) => text,
    );

    expect(contextOf(texts)).to.contain("| primary | violet |");
    expect(
      MCP_TOOLS.find(({ name }) => name === "mockup_from_page")?.mockupArgument,
    ).to.equal("into");
  });
});

describe("[unit] the design tools in a module's dev session, run from the module while the project is its playground", function () {
  this.timeout(OP_TIMEOUT);
  useBrandedProject();

  it("answers the design of a mockup mockup_write_spec wrote and the named compositions of design/ in the project folder (fails when either is read under the working directory)", async () => {
    expect(project).not.to.equal(process.cwd());
    await writeDefinition(BANNER, {
      description: "The loyalty banner of the customer pages.",
      tree: { component: "DmsCardPanel" },
    });
    expectOkCall(await writeSpec(undefined));

    const read = await call(newSession(), "design_get", { mockup: NAME });

    expectOkCall(read);
    expect(rowOf(contextOf(read.texts) ?? "", BANNER)).to.contain(
      "The loyalty banner of the customer pages.",
    );
  });
});
