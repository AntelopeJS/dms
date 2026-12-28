import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { MEMBER_CALL_BURST } from "../../mcp/data";
import { issueMemberToken } from "../../implementations/dms-auth/services";
import { resetDatabase } from "../helpers/db";
import {
  addSales,
  callTool,
  claimsOf,
  freshTenantId,
  type McpMessage,
  mcpPost,
  memberTokenOf,
  newMember,
  type Person,
  readerOf,
  SALES_A,
  SALES_PAGE,
} from "../helpers/data-tools";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_TOO_MANY_REQUESTS = 429;
const TOKEN_TTL_MS = 60_000;
const LIST: McpMessage = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const PING: McpMessage = { jsonrpc: "2.0", id: 1, method: "ping" };
const COUNT_SALES = { code: "return sales.length" };
const LIST_DATASETS = { code: "return Object.keys(datasets)" };

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TablesAnswer = z.object({
  tables: z.array(z.object({ id: z.string() })),
});
const Computed = z.object({
  result: z.json(),
  revoked: z.array(z.string()).optional(),
});

let tenantId: string;
let owner: Person;

async function salesTable(token: string, session: string) {
  const pages = await callTool(token, "data_list_pages", {}, session);
  const page =
    PagesAnswer.parse(pages.body).pages.find((p) => p.path.includes(SALES_PAGE))
      ?.path ?? "";
  const described = await callTool(
    token,
    "data_describe_page",
    { page },
    session,
  );
  const [table] = TablesAnswer.parse(described.body).tables;
  return { page, table: table?.id ?? "" };
}

/** A new reader of the sales table, with their member token and the sales loaded in `session`. */
async function readerWithSales(session: string) {
  const reader = await newMember(tenantId, readerOf(SALES_PAGE));
  const token = await memberTokenOf(reader);
  const loaded = await callTool(
    token,
    "data_load",
    { name: "sales", ...(await salesTable(token, session)) },
    session,
  );
  expect(loaded.isError, loaded.text).to.equal(false);
  const computed = await callTool(token, "data_compute", COUNT_SALES, session);
  expect(Computed.parse(computed.body).result).to.equal(SALES_A.length);
  return { reader, token };
}

function membershipOf(person: Person) {
  return GetModel(TenantMemberModel, person.tenantId).getByUser(person.userId);
}

function compute(token: string, session: string) {
  return mcpPost(
    token,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "data_compute", arguments: LIST_DATASETS },
    },
    { "mcp-session-id": session },
  );
}

describe("[integration] /dms/mcp follows a member's access as it changes", function () {
  this.timeout(60_000);

  before(async () => {
    await resetDatabase();
    tenantId = freshTenantId("access");
    owner = await newMember(tenantId, "owner");
    await addSales(owner, SALES_A);
  });

  it("drops a loaded dataset from data_compute once the member's role no longer lists its table", async () => {
    const session = "access-role-revoked";
    const { reader, token } = await readerWithSales(session);
    const roles = GetModel(RoleModel, tenantId);
    for (const roleId of (await membershipOf(reader))?.roleIds ?? []) {
      await roles.update(roleId, { permissions: [AI_READ_PERMISSION_ID] });
    }
    const computed = await callTool(
      token,
      "data_compute",
      LIST_DATASETS,
      session,
    );
    expect(computed.isError, computed.text).to.equal(false);
    expect(Computed.parse(computed.body)).to.deep.include({
      result: [],
      revoked: ["sales"],
    });
    const again = await callTool(token, "data_compute", COUNT_SALES, session);
    expect(again.isError).to.equal(true);
    expect(again.text).to.not.match(/A-north|A-south/);
  });

  it("refuses data_compute to a member removed from the tenant after loading", async () => {
    const session = "access-member-removed";
    const { reader, token } = await readerWithSales(session);
    const membership = await membershipOf(reader);
    await GetModel(TenantMemberModel, tenantId).delete(membership?._id ?? "");
    const response = await compute(token, session);
    expect(response.status).to.equal(HTTP_UNAUTHORIZED);
    expect(JSON.stringify(response.data)).to.not.match(/sales|A-north/);
  });

  it("issues no member token for a tenant the user is not a member of", async () => {
    const reader = await newMember(tenantId, readerOf(SALES_PAGE));
    let refusal = "";
    try {
      await issueMemberToken({
        userId: reader.userId,
        tenantId: freshTenantId("elsewhere"),
        scope: "read",
        ttlMs: TOKEN_TTL_MS,
        sessionId: claimsOf(reader.accessToken).sessionId,
      });
    } catch (error: unknown) {
      refusal = error instanceof Error ? error.message : String(error);
    }
    expect(refusal).to.match(/not a member/);
  });

  it("issues a platform owner a member token for any tenant, as a refresh does", async () => {
    const { token } = await issueMemberToken({
      userId: owner.userId,
      tenantId: freshTenantId("owned-elsewhere"),
      scope: "read",
      ttlMs: TOKEN_TTL_MS,
      sessionId: claimsOf(owner.accessToken).sessionId,
    });
    expect((await mcpPost(token, LIST)).status).to.equal(HTTP_OK);
  });

  it("answers 429 with Retry-After to a member past their call budget, and keeps serving another member", async () => {
    const busy = await memberTokenOf(
      await newMember(tenantId, readerOf(SALES_PAGE)),
    );
    let allowed = 0;
    let refused = await mcpPost(busy, LIST);
    while (refused.status === HTTP_OK && allowed <= 2 * MEMBER_CALL_BURST) {
      allowed += 1;
      refused = await mcpPost(busy, LIST);
    }
    expect(allowed).to.be.at.least(MEMBER_CALL_BURST);
    expect(refused.status).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(Number(refused.headers["retry-after"])).to.be.greaterThan(0);
    const other = await memberTokenOf(
      await newMember(tenantId, readerOf(SALES_PAGE)),
    );
    expect((await mcpPost(other, LIST)).status).to.equal(HTTP_OK);
  });

  it("counts every message of a batch toward the member's call budget (fails when a batch costs one call)", async () => {
    const token = await memberTokenOf(
      await newMember(tenantId, readerOf(SALES_PAGE)),
    );
    const batch = (size: number) =>
      mcpPost(
        token,
        Array.from({ length: size }, () => PING),
      );

    const allowed = await batch(MEMBER_CALL_BURST / 2);
    expect(allowed.status).to.equal(HTTP_OK);
    expect(allowed.data).to.have.length(MEMBER_CALL_BURST / 2);
    const refused = await batch(MEMBER_CALL_BURST);
    expect(refused.status).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(Number(refused.headers["retry-after"])).to.be.greaterThan(0);
  });
});
