import { ImplementInterface } from "@antelopejs/interface-core";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import { z } from "zod";
import * as implementation from "../../../implementations/dms-builder";
import {
  setCatalogConnectionsForTests,
  startAnalysis,
} from "../../../implementations/dms-builder/engine";
import { mockupTool } from "../../helpers/mockup-mcp";
import { createFixture, destroyFixture } from "./harness";
import { connect, tablesEntry } from "./helpers/database-connection-fixture";
import { ERP_CONNECTION } from "./helpers/mapped-orders";
import { McpRefusalSchema } from "./helpers/refusal";

const OP_TIMEOUT = 120_000;
const SESSION = "analyse-bound-modules";

const IssuesSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    code: z.string(),
    issues: z.array(z.object({ message: z.string() })),
  }),
});

async function refusalOf(args: JsonValue) {
  const answer = await mockupTool("builder_analyse_database").call(
    args,
    SESSION,
  );
  expect(answer.isError).to.equal(true);
  return McpRefusalSchema.parse(JSON.parse(answer.content[0]?.text ?? "null"))
    .error;
}

describe("[unit] builder_analyse_database names the modules bound to the connection when asked for another module or for none, so the next call names the right one", function () {
  this.timeout(OP_TIMEOUT);

  before(() => {
    ImplementInterface(Builder, implementation);
    createFixture({ modules: ["dms-builder", "dms-assistant"] });
    connect("erp", {
      op: "CreateLocalModule",
      id: "erp-tables",
      path: "modules/erp-tables",
      entry: tablesEntry("erp"),
      connection: "erp",
    });
    connect("crm");
    setCatalogConnectionsForTests({ erp: ERP_CONNECTION, crm: ERP_CONNECTION });
  });

  after(() => {
    setCatalogConnectionsForTests();
    destroyFixture();
  });

  it("lists them beside an unknown module", () => {
    const answer = IssuesSchema.parse(
      startAnalysis({ connection: "erp", module: "erp" }),
    );
    expect(answer.error.code).to.equal("invalid_config");
    expect(answer.error.issues[0]?.message).to.equal(
      'analyse for a local module bound to the database, not unknown module "erp": the modules bound to "erp" are erp-tables',
    );
  });

  it("says when no module is bound to the connection yet", () => {
    const answer = IssuesSchema.parse(
      startAnalysis({ connection: "crm", module: "crm-tables" }),
    );
    expect(answer.error.issues[0]?.message).to.equal(
      'analyse for a local module bound to the database, not unknown module "crm-tables": no local module is bound to "crm" yet',
    );
  });

  it("lists them when the call names the connection without a module", async () => {
    expect(await refusalOf({ connection: "erp" })).to.deep.equal({
      code: "invalid_input",
      detail:
        'Pass `connection` and `module` to start an analysis, or `job` to read a running one. The modules bound to "erp" are erp-tables.',
    });
  });

  it("lists every connection with its modules when the call names neither", async () => {
    expect((await refusalOf({})).detail).to.equal(
      "Pass `connection` and `module` to start an analysis, or `job` to read a running one. The connections, with the modules bound to each: erp (erp-tables); crm (no module bound yet).",
    );
  });
});
