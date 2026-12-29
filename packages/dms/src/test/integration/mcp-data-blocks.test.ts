import type { JsonValue } from "@antelopejs/interface-dms/json";
import { pageRoutePath } from "@antelopejs/interface-dms/page";
import { expect } from "chai";
import { z } from "zod";
import { restoreAiConfig, setAiConfig } from "../helpers/action-tools";
import {
  addCustomers,
  addSales,
  addVault,
  AI_EXCLUSIONS_ROUTE,
  callTool,
  callToolBlocks,
  clientOf,
  freshTenantId,
  hideFromAi,
  memberTokenOf,
  newMember,
  type Person,
  SALES_ROUTE,
} from "../helpers/data-tools";
import { resetDatabase } from "../helpers/db";
import { registerShareBlock } from "../sales-host/figures";

const TEST_TIMEOUT_MS = 60_000;
const HTTP_OK = 200;
const FIGURES_PAGE = "data-tools-test-figures";
const FIGURES_ROUTE = "/api/data-tools-test/figures";
const REGION_ROUTE = `${pageRoutePath("/settings/user/region")}/preferences`;
const SALES = [
  { label: "zq-north", amount: 7713, costPrice: 311 },
  { label: "zq-south", amount: 2571, costPrice: 412 },
];
const REVENUE = 7713 + 2571;
const COST = 311 + 412;
const WEEK = { from: "2026-03-02T00:00:00Z", to: "2026-03-09T00:00:00Z" };
const TWO_DAYS = {
  compareFrom: "2026-02-10T00:00:00Z",
  compareTo: "2026-02-12T00:00:00Z",
};

const PagesAnswer = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const Block = z.object({
  id: z.string(),
  title: z.string().optional(),
  block: z.string(),
  description: z.string().optional(),
  figures: z.looseObject({}).optional(),
  followsPeriod: z.boolean().optional(),
  defaultPeriod: z.looseObject({}).optional(),
  unreadable: z.object({ reason: z.string() }).optional(),
  columns: z.array(
    z.object({ field: z.string(), redacted: z.boolean().optional() }),
  ),
});
const TablesAnswer = z.object({ tables: z.array(Block) });
const RowsAnswer = z.object({ rows: z.array(z.looseObject({})) });
const ComputeAnswer = z.object({ result: z.unknown() });
const Refusal = z.object({ error: z.object({ error: z.string() }) });
const Revoked = z.object({ revoked: z.array(z.string()) });
const HiddenRoutes = z.object({
  results: z.array(z.object({ tables: z.array(z.string()) })),
});

async function pageOf(token: string): Promise<string> {
  const { pages } = PagesAnswer.parse(
    (await callTool(token, "data_list_pages")).body,
  );
  return pages.find(({ path }) => path.includes(FIGURES_PAGE))?.path ?? "";
}

async function blocksOf(token: string) {
  const described = await callTool(token, "data_describe_page", {
    page: await pageOf(token),
  });
  expect(described.isError, described.text).to.equal(false);
  const { tables } = TablesAnswer.parse(described.body);
  return new Map(tables.map((table) => [table.id, table]));
}

async function read(
  token: string,
  table: string,
  args: { [key: string]: JsonValue } = {},
) {
  return callTool(token, "data_read_rows", {
    page: await pageOf(token),
    table,
    ...args,
  });
}

async function rowsOf(
  token: string,
  table: string,
  args: { [key: string]: JsonValue } = {},
) {
  const answer = await read(token, table, args);
  expect(answer.isError, answer.text).to.equal(false);
  return RowsAnswer.parse(answer.body).rows;
}

async function refusalOf(
  token: string,
  table: string,
  args: { [key: string]: JsonValue } = {},
): Promise<string> {
  const answer = await read(token, table, args);
  expect(answer.isError, answer.text).to.equal(true);
  return Refusal.parse(answer.body).error.error;
}

async function onScreen(person: Person, route: string) {
  const answer = await clientOf(person).get(`${FIGURES_ROUTE}/${route}`);
  expect(answer.status, JSON.stringify(answer.data)).to.equal(HTTP_OK);
  return z.looseObject({}).parse(answer.data);
}

interface Seeded {
  owner: Person;
  token: string;
}

let seeding: Promise<Seeded> | undefined;

async function seed(): Promise<Seeded> {
  registerShareBlock();
  await resetDatabase();
  const owner = await newMember(freshTenantId("blocks"), "owner");
  await addSales(owner, SALES);
  await addCustomers(owner, [
    { name: "zq", email: "zq-mail@example.test", city: "Zq" },
  ]);
  await addVault(owner, [{ label: "zq", code: "zq-code" }]);
  return { owner, token: await memberTokenOf(owner) };
}

/** The owner of the figures' rows and their member token, seeded once for the whole file. */
function seeded(): Promise<Seeded> {
  seeding ??= seed();
  return seeding;
}

describe("[integration] data tools on /dms/mcp read the blocks of a page as it draws them", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;
  let token: string;

  before(async () => {
    ({ owner, token } = await seeded());
  });

  it("answers a KPI, a chart card and a module's own block with the figures their routes answer the browser (fails a reader that drops or reshapes a figure)", async () => {
    const revenue = await onScreen(owner, "revenue");
    expect(revenue).to.deep.equal({ value: REVENUE });
    expect(await rowsOf(token, "revenue")).to.deep.equal([revenue]);

    expect(await rowsOf(token, "bySale")).to.deep.equal([{ value: REVENUE }]);
    expect(await rowsOf(token, "bySale.series")).to.deep.equal(
      SALES.map(({ label, amount }) => ({
        series: "Revenue",
        isComparison: false,
        x: label,
        y: amount,
      })),
    );

    const [north] = await rowsOf(token, "shares");
    expect(north).to.deep.equal({
      name: "zq-north",
      percent: (7713 * 100) / REVENUE,
    });
  });

  it("describes a block by its title, its type and how its amounts are written, and lists no chart a card draws itself (fails a description an agent cannot tell cents from)", async () => {
    const blocks = await blocksOf(token);
    expect(blocks.get("revenue")).to.deep.include({
      title: "Revenue",
      block: "KpiCard",
      figures: { format: "currency", unit: "minor", currency: "EUR" },
    });
    expect(blocks.get("shares")?.description).to.equal(
      "Each sale's share of the revenue.",
    );
    expect([...blocks.keys()]).to.not.include("bySale.chart");
  });

  it("reads a block over the period asked for, and refuses it without one (fails a reader that answers every period in silence)", async () => {
    const blocks = await blocksOf(token);
    expect(blocks.get("days")).to.deep.include({
      followsPeriod: true,
      defaultPeriod: { preset: "last-7-days", comparison: "none" },
    });
    expect(await refusalOf(token, "days")).to.equal("period_required");
    expect(await rowsOf(token, "days", { period: WEEK })).to.deep.equal([
      { value: 7 },
    ]);
    expect(
      await rowsOf(token, "days", { period: { ...WEEK, ...TWO_DAYS } }),
    ).to.deep.equal([{ value: 7, previousValue: 2, delta: 250 }]);
    expect(await refusalOf(token, "revenue", { period: WEEK })).to.equal(
      "no_period",
    );
  });

  it("refuses a comparison without its window or a window beside all time, and takes the one the page names over all time (fails a reader that drops the comparison in silence)", async () => {
    for (const period of [
      { ...WEEK, comparison: "previous-period" },
      { ...WEEK, compareFrom: TWO_DAYS.compareFrom },
      { preset: "all", ...TWO_DAYS },
    ]) {
      const { isError, blocks } = await callToolBlocks(
        token,
        "data_read_rows",
        { page: await pageOf(token), table: "days", period },
      );
      expect(isError, blocks[0]?.text).to.equal(true);
      expect(blocks[0]?.text).to.include("compareFrom");
    }
    const overAllTime = await read(token, "days", {
      period: { preset: "all", comparison: "previous-period" },
    });
    expect(overAllTime.isError, overAllTime.text).to.equal(false);
  });

  it("sends the period with the time zone of the member's profile, or the one the agent gives (fails a reader that sends no zone, or puts the profile's over the agent's)", async () => {
    const zoneRead = async (period: { [key: string]: JsonValue }) =>
      (await rowsOf(token, "zones.series", { period }))[0]?.x;
    const saveZone = async (timeZone: string | null) => {
      const saved = await clientOf(owner).post(REGION_ROUTE, { timeZone });
      expect(saved.status, JSON.stringify(saved.data)).to.equal(HTTP_OK);
    };

    expect(await zoneRead(WEEK)).to.equal("none");
    await saveZone("America/New_York");
    expect(await zoneRead(WEEK)).to.equal("America/New_York");
    expect(await zoneRead({ preset: "all" })).to.equal("America/New_York");
    expect(await zoneRead({ ...WEEK, timeZone: "Asia/Tokyo" })).to.equal(
      "Asia/Tokyo",
    );

    const loaded = await callTool(token, "data_load", {
      page: await pageOf(token),
      table: "zones.series",
      name: "zones",
      period: WEEK,
    });
    expect(loaded.isError, loaded.text).to.equal(false);
    const computed = await callTool(token, "data_compute", {
      code: "return zones[0].x;",
    });
    expect(ComputeAnswer.parse(computed.body).result).to.equal(
      "America/New_York",
    );

    expect(await rowsOf(token, "revenue")).to.deep.equal([{ value: REVENUE }]);
    await saveZone(null);
    expect(await zoneRead(WEEK)).to.equal("none");
  });

  it("refuses a time zone the server does not know (fails a reader whose route drops it in silence)", async () => {
    const { isError, blocks } = await callToolBlocks(token, "data_read_rows", {
      page: await pageOf(token),
      table: "zones.series",
      period: { ...WEEK, timeZone: "Mars/Olympus" },
    });
    expect(isError, blocks[0]?.text).to.equal(true);
    expect(blocks[0]?.text).to.include("timeZone");
  });
});

describe("[integration] data tools on /dms/mcp keep from an agent the blocks it may not read", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let token: string;

  before(async () => {
    ({ token } = await seeded());
  });

  after(restoreAiConfig);

  it("names and refuses a block that posts, depends on the page's URL, or whose fields nothing declares (fails a reader that sends the literal token, or trusts a misspelt field)", async () => {
    const blocks = await blocksOf(token);
    for (const [block, reason] of [
      ["posted", "not_a_read"],
      ["ofPageUrl", "page_url"],
      ["undeclared", "undeclared_fields"],
      ["misnamed", "undeclared_fields"],
    ] as const) {
      expect(blocks.get(block)?.unreadable?.reason, block).to.equal(reason);
      expect(await refusalOf(token, block), block).to.equal(reason);
    }
  });

  it("refuses a figure computed from a field its column or its model hides (fails exclusions that look only at the block's own columns)", async () => {
    const blocks = await blocksOf(token);
    for (const block of ["mails", "codes"]) {
      expect(blocks.get(block)?.unreadable?.reason, block).to.equal("redacted");
      expect(await refusalOf(token, block), block).to.equal("redacted");
    }
  });

  it("refuses a sum of a field the workspace hides on its resource's route, and drops the dataset loaded before (fails exclusions matched on the figure's own route)", async () => {
    const other = await newMember(freshTenantId("blocks-hidden"), "owner");
    const otherToken = await memberTokenOf(other);
    await addSales(other, SALES);
    expect(await rowsOf(otherToken, "cost")).to.deep.equal([{ value: COST }]);
    const loaded = await callTool(otherToken, "data_load", {
      name: "cost",
      page: await pageOf(otherToken),
      table: "cost",
    });
    expect(loaded.isError, loaded.text).to.equal(false);

    expect(await hideFromAi(other, SALES_ROUTE, ["costPrice"])).to.equal(
      HTTP_OK,
    );

    const refused = await read(otherToken, "cost");
    expect(refused.isError, refused.text).to.equal(true);
    expect(refused.text).to.not.include(String(COST));
    const computed = await callTool(otherToken, "data_compute", {
      code: "return typeof cost === 'undefined' ? null : cost;",
    });
    expect(Revoked.parse(computed.body).revoked).to.deep.equal(["cost"]);
    expect(await rowsOf(otherToken, "revenue")).to.deep.equal([
      { value: REVENUE },
    ]);
  });

  it("names the block in the list of the fields hidden from AI, and leaves the field out of its rows (fails a list that finds tables only)", async () => {
    const other = await newMember(freshTenantId("blocks-listed"), "owner");
    const otherToken = await memberTokenOf(other);
    await addSales(other, SALES);
    const hide = (route: string, field: string) =>
      hideFromAi(other, `${FIGURES_ROUTE}/${route}`, [field]);

    expect(await hide("cost", "value")).to.equal(HTTP_OK);
    const listed = await clientOf(other).get(`${AI_EXCLUSIONS_ROUTE}/entries`);
    expect(HiddenRoutes.parse(listed.data).results).to.deep.equal([
      { tables: ["Cost"] },
    ]);

    expect(await hide("shares", "percent")).to.equal(HTTP_OK);
    expect(await rowsOf(otherToken, "shares")).to.deep.equal(
      SALES.map(({ label }) => ({ name: label })),
    );
  });

  it("sends a strict workspace's model no figure of a block, and the user the whole one (fails a block read outside the strict answers)", async () => {
    setAiConfig({ analyst: "structure", actions: true });
    const client = { "mcp-client-capabilities": "user-content" };
    const page = await pageOf(token);
    const answers = [
      await callToolBlocks(token, "data_describe_page", { page }, client),
      await callToolBlocks(
        token,
        "data_load",
        { name: "revenue", page, table: "revenue" },
        client,
      ),
      await callToolBlocks(
        token,
        "data_compute",
        { code: "return revenue[0].value;" },
        client,
      ),
    ];
    const forModel = answers
      .flatMap(({ blocks }) => blocks)
      .filter(({ audience }) => audience === undefined);
    expect(forModel).to.have.length(3);
    for (const { text } of forModel) {
      expect(text).to.not.include(String(REVENUE));
    }
    const forUser = answers[2]?.blocks.find(
      ({ audience }) => audience !== undefined,
    );
    expect(
      ComputeAnswer.parse(JSON.parse(forUser?.text ?? "")).result,
    ).to.equal(REVENUE);
  });
});

describe("[integration] data tools on /dms/mcp follow a member's role inside a page", function () {
  this.timeout(TEST_TIMEOUT_MS);
  let owner: Person;

  before(async () => {
    ({ owner } = await seeded());
  });

  it("shows a member only the blocks their role grants (fails a reader that lists or reads a block the page hides)", async () => {
    const member = await newMember(owner.tenantId, [
      FIGURES_PAGE,
      `${FIGURES_PAGE}.revenue`,
    ]);
    const memberToken = await memberTokenOf(member);
    expect([...(await blocksOf(memberToken)).keys()]).to.deep.equal([
      "revenue",
    ]);
    expect(await rowsOf(memberToken, "revenue")).to.deep.equal([
      { value: REVENUE },
    ]);
    for (const block of ["bySale", "bySale.series", "shares"]) {
      expect(await refusalOf(memberToken, block), block).to.equal("no_table");
    }
  });

  it("reads the figure of a card without its points for a role the page shows no chart (fails a reader that answers every part of a card's route)", async () => {
    const member = await newMember(owner.tenantId, [
      FIGURES_PAGE,
      `${FIGURES_PAGE}.bySale`,
    ]);
    const memberToken = await memberTokenOf(member);
    expect([...(await blocksOf(memberToken)).keys()]).to.deep.equal(["bySale"]);
    expect(await rowsOf(memberToken, "bySale")).to.deep.equal([
      { value: REVENUE },
    ]);
    expect(await refusalOf(memberToken, "bySale.series")).to.equal("no_table");
  });
});
