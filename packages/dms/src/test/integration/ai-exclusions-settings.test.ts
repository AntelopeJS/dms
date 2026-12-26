import { ExecuteHooks, Hook } from "@antelopejs/interface-dms/hooks";
import { expect } from "chai";
import { z } from "zod";
import { readAiExclusions } from "../../db";
import { resetDatabase } from "../helpers/db";
import {
  addSales,
  AI_EXCLUSIONS_ROUTE,
  callTool,
  clientOf,
  CUSTOMERS_ROUTE,
  freshTenantId,
  hideFromAi,
  memberTokenOf,
  newMember,
  type Person,
  readerOf,
  SALES_PAGE,
  SALES_ROUTE,
} from "../helpers/data-tools";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const TEST_TIMEOUT_MS = 60_000;
const SALES_A = [{ label: "zq-a", amount: 4417.25, costPrice: 1 }];
const SALES_B = [{ label: "zq-b", amount: 5528.75, costPrice: 1 }];

const Entries = z.object({
  results: z.array(
    z.object({
      _id: z.string(),
      route: z.string(),
      tables: z.array(z.string()),
      fields: z.array(z.string()),
      status: z.string(),
    }),
  ),
  total: z.number(),
});
const Candidates = z.object({
  pages: z.array(
    z.object({
      path: z.string(),
      title: z.string(),
      tables: z.array(z.object({ title: z.string(), route: z.string() })),
    }),
  ),
  routes: z.array(
    z.object({
      route: z.string(),
      fields: z.array(
        z.object({
          field: z.string(),
          header: z.string(),
          isExcluded: z.boolean(),
          isHiddenInCode: z.boolean(),
        }),
      ),
    }),
  ),
});

async function entriesOf(person: Person) {
  const answer = await clientOf(person).get(`${AI_EXCLUSIONS_ROUTE}/entries`);
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
  return Entries.parse(answer.data).results;
}

/** The sales rows the person's member token reads through data_read_rows, as text. */
async function salesReadBy(person: Person): Promise<string> {
  const token = await memberTokenOf(person);
  const pages = z
    .object({ pages: z.array(z.object({ path: z.string() })) })
    .parse((await callTool(token, "data_list_pages")).body).pages;
  const page = pages.find((p) => p.path.includes(SALES_PAGE))?.path ?? "";
  const rows = await callTool(token, "data_read_rows", {
    page,
    table: "content",
  });
  expect(rows.isError, rows.text).to.equal(false);
  return rows.text;
}

/** A workspace's owner, not the platform owner, holds the page; another workspace's owner and a plain member do not. */
async function workspaceOwnersAloneHideFields(): Promise<void> {
  const tenant = freshTenantId("ws-owner");
  const owner = await newMember(tenant, "workspace-owner");
  const otherOwner = await newMember(
    freshTenantId("ws-owner-b"),
    "workspace-owner",
  );
  expect(await hideFromAi(owner, SALES_ROUTE, ["amount"])).to.equal(HTTP_OK);
  const [entry] = await entriesOf(owner);
  expect(entry?.route).to.equal(SALES_ROUTE);

  expect(await entriesOf(otherOwner)).to.deep.equal([]);
  const removed = await clientOf(otherOwner).delete(
    `${AI_EXCLUSIONS_ROUTE}/${entry?._id ?? ""}`,
  );
  expect(removed.status).to.equal(HTTP_NOT_FOUND);
  const member = await newMember(tenant, readerOf(SALES_PAGE));
  expect(await hideFromAi(member, SALES_ROUTE, [])).to.equal(HTTP_FORBIDDEN);
  expect((await entriesOf(owner)).map((e) => e.route)).to.deep.equal([
    SALES_ROUTE,
  ]);
}

describe("[integration] a workspace's settings page sets the fields it hides from AI", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let ownerA: Person;
  let ownerB: Person;
  let readerA: Person;

  before(async () => {
    await resetDatabase();
    ownerA = await newMember(freshTenantId("set-a"), "owner");
    ownerB = await newMember(freshTenantId("set-b"), "owner");
    readerA = await newMember(ownerA.tenantId, readerOf(SALES_PAGE));
    await addSales(ownerA, SALES_A);
    await addSales(ownerB, SALES_B);
    expect(await hideFromAi(ownerA, SALES_ROUTE, ["amount"])).to.equal(HTTP_OK);
  });

  it("offers the project's pages by their titles, never the DMS's own settings, and locks a field its code hides", async () => {
    const answer = await clientOf(ownerA).get(
      `${AI_EXCLUSIONS_ROUTE}/candidates`,
    );
    expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
    const { pages, routes } = Candidates.parse(answer.data);
    expect(pages.filter((p) => p.path.startsWith("/settings"))).to.deep.equal(
      [],
    );
    const sales = pages.find((p) => p.path.includes(SALES_PAGE));
    expect(sales?.title).to.equal("Sales");
    expect(sales?.tables).to.deep.equal([
      { title: "Sales", route: SALES_ROUTE },
    ]);
    const customers = routes.find((r) => r.route === CUSTOMERS_ROUTE)?.fields;
    expect(customers?.find((f) => f.field === "email")).to.include({
      header: "Email",
      isHiddenInCode: true,
    });
    const salesFields = routes.find((r) => r.route === SALES_ROUTE)?.fields;
    expect(salesFields?.find((f) => f.field === "amount")).to.include({
      isExcluded: true,
      isHiddenInCode: false,
    });
  });

  it("lists each hidden route by its tables' titles and its fields' headers", async () => {
    const entries = await entriesOf(ownerA);
    expect(entries.map(({ _id: _ignored, ...entry }) => entry)).to.deep.equal([
      {
        route: SALES_ROUTE,
        tables: ["Sales"],
        fields: ["Amount"],
        status: "active",
      },
    ]);
  });

  it("keeps a hidden route no table reads any more listed as not found", async () => {
    const owner = await newMember(freshTenantId("stale"), "owner");
    expect(await hideFromAi(owner, "/api/gone?x=1", ["secret"])).to.equal(
      HTTP_OK,
    );
    const entries = await entriesOf(owner);
    expect(entries.map(({ _id: _ignored, ...entry }) => entry)).to.deep.equal([
      {
        route: "/api/gone",
        tables: [],
        fields: ["secret"],
        status: "not_found",
      },
    ]);
    expect(await hideFromAi(owner, "/api/gone", [])).to.equal(HTTP_OK);
    expect(await entriesOf(owner)).to.deep.equal([]);
  });

  it("refuses a body without a route", async () => {
    const answer = await clientOf(ownerA).put(
      `${AI_EXCLUSIONS_ROUTE}/entries`,
      {
        fields: ["amount"],
      },
    );
    expect(answer.status).to.equal(HTTP_BAD_REQUEST);
  });

  it("never shows or changes one workspace's hidden fields from another", async () => {
    expect(await entriesOf(ownerB)).to.deep.equal([]);
    expect(await hideFromAi(ownerB, SALES_ROUTE, ["label"])).to.equal(HTTP_OK);
    const fieldsOf = async (owner: Person) =>
      (await entriesOf(owner)).map((entry) => entry.fields);
    expect(await fieldsOf(ownerA)).to.deep.equal([["Amount"]]);
    expect(await fieldsOf(ownerB)).to.deep.equal([["Label"]]);
    expect(await hideFromAi(ownerB, SALES_ROUTE, [])).to.equal(HTTP_OK);
    const [entryA] = await entriesOf(ownerA);
    const removed = await clientOf(ownerB).delete(
      `${AI_EXCLUSIONS_ROUTE}/${entryA?._id ?? ""}`,
    );
    expect(removed.status).to.equal(HTTP_NOT_FOUND);
    expect(await entriesOf(ownerA)).to.have.length(1);
    expect(await salesReadBy(ownerA)).to.not.include("4417.25");
    expect(await salesReadBy(ownerB)).to.include("5528.75");
  });

  it(
    "lets a workspace's owner who is not the platform owner hide fields, and no other workspace's owner touch them (fails if only a role grants the page)",
    workspaceOwnersAloneHideFields,
  );

  it("lets a member without the page's permission neither read nor change them", async () => {
    const listed = await clientOf(readerA).get(
      `${AI_EXCLUSIONS_ROUTE}/entries`,
    );
    expect(listed.status).to.equal(HTTP_FORBIDDEN);
    expect(await hideFromAi(readerA, SALES_ROUTE, [])).to.equal(HTTP_FORBIDDEN);
    expect(await entriesOf(ownerA)).to.have.length(1);
    expect(await salesReadBy(readerA)).to.not.include("4417.25");
  });

  it("leaves no row of a deleted workspace, and every row of another (fails when the deletion skips the hidden fields, or deletes them across workspaces)", async () => {
    const deleted = await newMember(freshTenantId("deleted"), "owner");
    const other = await newMember(freshTenantId("kept"), "owner");
    for (const owner of [deleted, other]) {
      for (const route of [SALES_ROUTE, CUSTOMERS_ROUTE]) {
        expect(await hideFromAi(owner, route, ["label"])).to.equal(HTTP_OK);
      }
      expect(await readAiExclusions(owner.tenantId)).to.have.length(2);
    }

    await ExecuteHooks(Hook.TENANT_DELETED, deleted.tenantId);

    expect(await readAiExclusions(deleted.tenantId)).to.deep.equal([]);
    expect(await readAiExclusions(other.tenantId)).to.have.length(2);
  });
});
