import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import * as implementation from "../../../implementations/dms-builder";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import { createFixture, destroyFixture, type Fixture } from "./harness";

const FIRST = "/sales/first";
const SECOND = "/sales/second";

/** Calls the MCP tool `name` and expects it to accept the call. */
async function accepted(name: string, args: JsonValue): Promise<void> {
  const { text, isError } = await run(mockupTool(name), args);
  expect(isError, text).to.equal(false);
}

const card = (name: string, more: { [key: string]: JsonValue }): JsonValue => ({
  name,
  type: "Placeholder",
  config: { label: name },
  ...more,
});

/** Two pages, each holding a top-level Grid named `grid`. */
async function twoGridPages(): Promise<Fixture> {
  const app = createFixture();
  await accepted("builder_create_category", {
    name: "sales",
    displayName: "Sales",
  });
  for (const name of ["first", "second"]) {
    await accepted("builder_create_page", {
      name,
      displayName: name,
      category: "pages.sales",
      description: `The ${name} page.`,
    });
    await accepted("builder_add_block", {
      page: `/sales/${name}`,
      name: "grid",
      type: "Grid",
      config: {},
    });
  }
  return app;
}

describe("the MCP builder tools nest a block only in its own page", function () {
  this.timeout(60_000);

  let app: Fixture;

  before(() => {
    void ImplementInterface(Builder, implementation);
  });
  beforeEach(async () => {
    app = await twoGridPages();
  });
  afterEach(destroyFixture);

  const firstPage = () => app.read("first/page.ts");
  const secondPage = () => app.read("second/page.ts");

  it("refuses to add under a container of another page (fails when the block lands in the same-named container of `page`)", async () => {
    const before = secondPage();
    const { text, isError } = await run(
      mockupTool("builder_add_block"),
      card("kpi", { page: SECOND, parent: `${FIRST}#grid` }),
    );
    expect(isError, text).to.equal(true);
    expect(text).to.include("another page");
    expect(secondPage()).to.equal(before);
  });

  it("refuses to move under a container of another page (fails when it answers ok and leaves the block on its page)", async () => {
    await accepted(
      "builder_add_block",
      card("kpi", { page: FIRST, parent: `${FIRST}#grid` }),
    );
    const { text, isError } = await run(mockupTool("builder_move_block"), {
      path: `${FIRST}#grid/kpi`,
      parent: `${SECOND}#grid`,
      index: 0,
    });
    expect(isError, text).to.equal(true);
    expect(text).to.include("another page");
  });

  it("moves a block inside its page", async () => {
    for (const name of ["one", "two"]) {
      await accepted(
        "builder_add_block",
        card(name, { page: FIRST, parent: `${FIRST}#grid` }),
      );
    }
    await accepted("builder_move_block", {
      path: `${FIRST}#grid/two`,
      parent: `${FIRST}#grid`,
      index: 0,
    });
    const source = firstPage();
    expect(source.indexOf('"two"')).to.be.lessThan(source.indexOf('"one"'));
  });

  it("refuses a `slot` on a move, which keeps the block's own (fails when it answers ok and changes no slot)", async () => {
    await accepted(
      "builder_add_block",
      card("kpi", { page: FIRST, parent: `${FIRST}#grid` }),
    );
    const { isError } = await run(mockupTool("builder_move_block"), {
      path: `${FIRST}#grid/kpi`,
      parent: `${FIRST}#grid`,
      slot: "right",
      index: 0,
    });
    expect(isError).to.equal(true);
  });

  it("writes the child metadata its parent reads (fails when `meta` is dropped)", async () => {
    await accepted(
      "builder_add_block",
      card("kpi", {
        page: FIRST,
        parent: `${FIRST}#grid`,
        meta: { colSpan: 2 },
      }),
    );
    expect(firstPage()).to.match(/colSpan:\s*2/);
  });
});
