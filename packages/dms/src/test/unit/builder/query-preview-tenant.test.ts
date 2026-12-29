import { ImplementInterface } from "@antelopejs/interface-core";
import { Schema } from "@antelopejs/interface-database";
import { TENANT_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import * as Builder from "@antelopejs/interface-dms-builder";
import { expect } from "chai";
import * as implementation from "../../../implementations/dms-builder";
import {
  CreateCategory,
  CreateResource,
  PreviewQuery,
} from "../../../implementations/dms-builder";
import { mockupTool, run } from "../../helpers/mockup-mcp";
import { createFixture, destroyFixture, expectOk } from "./harness";

const OP_TIMEOUT = 60_000;
const TENANT = "preview-tenant-test";

const TICKET_COUNT = {
  name: "ticketCount",
  resource: "preview-ticket",
  template: "count",
} satisfies Builder.AddQueryInput;

function tenantTickets() {
  const schema = Schema.get(TENANT_SCHEMA_NAME);
  if (!schema) {
    throw new Error("The tenant schema is not registered");
  }
  return schema.instance(TENANT).table("preview_tickets");
}

async function callTool(name: string, args: JsonValue): Promise<string> {
  return (await run(mockupTool(name), args)).text;
}

describe("previewing a query over a per-tenant resource: one that reads no tenant's rows answers 0 for a query that is right", () => {
  before(async function () {
    this.timeout(120_000);
    void ImplementInterface(Builder, implementation);
    createFixture();
    expectOk(
      await CreateResource({
        name: "previewTicket",
        schema: TENANT_SCHEMA_NAME,
        fields: [{ name: "title", dataType: { $dataType: "string" } }],
      }),
      "CreateResource",
    );
    await tenantTickets()
      .insert([
        { _id: "t1", title: "One" },
        { _id: "t2", title: "Two" },
      ])
      .run();
  });

  after(async () => {
    await tenantTickets().delete().run();
    destroyFixture();
  });

  for (const tenant of [undefined, ""]) {
    it(`refuses a preview whose tenant is ${JSON.stringify(tenant)}, and says so`, async function () {
      this.timeout(OP_TIMEOUT);
      const result = await PreviewQuery({ query: TICKET_COUNT, tenant });

      expect(result.ok, JSON.stringify(result)).to.equal(false);
      if (!result.ok) {
        expect(result.error.code).to.equal("invalid_config");
        expect(JSON.stringify(result.error)).to.contain("names no tenant");
      }
    });
  }

  it("names a wrong parameter before the missing tenant", async function () {
    this.timeout(OP_TIMEOUT);
    const result = await PreviewQuery({
      query: { ...TICKET_COUNT, params: { bogus: 1 } },
    });

    expect(result.ok).to.equal(false);
    if (!result.ok) {
      expect(JSON.stringify(result.error)).to.contain("/bogus");
    }
  });

  it("reads the rows of the tenant it is given", async function () {
    this.timeout(OP_TIMEOUT);
    const preview = expectOk(
      await PreviewQuery({ query: TICKET_COUNT, tenant: TENANT }),
      "PreviewQuery",
    );
    expect(preview.body).to.deep.equal({ value: 2 });
  });

  it("answers the MCP preview from the tenant it names, as types only (fails on a tool that takes no tenant)", async function () {
    this.timeout(OP_TIMEOUT);
    const answer = await callTool("builder_preview_query", {
      ...TICKET_COUNT,
      tenant: TENANT,
    });
    expect(answer).to.include('"status":"ok"');
    expect(answer).to.include('"value":"number"');
  });

  it("answers the MCP preview of a composed page from the tenant it names", async function () {
    this.timeout(OP_TIMEOUT);
    const { ref: category } = expectOk(
      await CreateCategory({ name: "help", displayName: "Help" }),
      "CreateCategory",
    );
    const answer = await callTool("builder_compose_page", {
      create: { name: "tickets", displayName: "Tickets", category },
      blocks: [
        {
          name: "ticketCount",
          type: "KpiCard",
          config: { title: "Tickets" },
          query: { resource: TICKET_COUNT.resource, template: "count" },
        },
      ],
      preview: true,
      tenant: TENANT,
    });
    expect(answer).to.include('"status":"ok"');
  });

  it("says a tenant without rows has none", async function () {
    this.timeout(OP_TIMEOUT);
    const answer = await callTool("builder_preview_query", {
      ...TICKET_COUNT,
      tenant: "preview-tenant-empty",
    });
    expect(answer).to.include('"status":"zero"');
  });
});
