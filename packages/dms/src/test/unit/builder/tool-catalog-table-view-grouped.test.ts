import { ImplementInterface } from "@antelopejs/interface-core";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import { createFixture, destroyFixture } from "./harness";

const CatalogAnswer = z.object({
  blocks: z.array(
    z.object({
      type: z.string(),
      config: z.record(z.string(), z.unknown()),
    }),
  ),
});

const GroupedOption = z.object({
  properties: z.record(z.string(), z.unknown()),
});

describe("[unit] builder_catalog for the TableView", function () {
  this.timeout(60_000);

  before(() => {
    ImplementInterface(Builder, implementation);
    createFixture();
  });

  after(() => destroyFixture());

  it("lists the grouped display with its order, so a client can configure it", async () => {
    const { text, isError } = await run(mockupTool("builder_catalog"), {
      blocks: ["TableView"],
    });
    expect(isError, text).to.equal(false);
    const [tableView] = CatalogAnswer.parse(JSON.parse(text)).blocks;
    expect(tableView.type).to.equal("TableView");
    const grouped = GroupedOption.parse(tableView.config.grouped);
    expect(Object.keys(grouped.properties)).to.include.members([
      "groupByField",
      "by",
      "order",
      "collapsible",
      "count",
    ]);
  });
});
