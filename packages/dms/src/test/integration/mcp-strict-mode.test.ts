import { expect } from "chai";
import { z } from "zod";
import {
  readWorkspaceAiDataSettings,
  saveWorkspaceAiDataSettings,
} from "../../db";
import {
  PageLayoutSchema,
  readablePages,
  SITE_LAYOUT_PATH,
  SiteLayoutSchema,
} from "../../mcp/data";
import { AI_EXCLUSIONS_PAGE_PATH } from "../../mcp/exclusions";
import {
  actionTokenOf,
  setAgentActions,
  setWorkspaceAgentActions,
} from "../helpers/action-tools";
import {
  ACTION_TOOLS,
  freshWorld,
  HTTP_FORBIDDEN,
  HTTP_OK,
  pagePath,
  TEST_TIMEOUT_MS,
  toolCallError,
  world,
} from "../helpers/action-world";
import {
  AI_EXCLUSIONS_ROUTE,
  callTool,
  callToolBlocks,
  clientOf,
  freshTenantId,
  listedTools,
  newMember,
  readerOf,
  SALES_A,
  SALES_PAGE,
} from "../helpers/data-tools";

const HTTP_BAD_REQUEST = 400;
const STRICT_ROUTE = `${AI_EXCLUSIONS_ROUTE}/strict`;
const USER_CONTENT = { "mcp-client-capabilities": "user-content" };
const ROW_TOOL = "data_read_rows";
const LABELS = SALES_A.map((sale) => sale.label);
const GROUPING =
  "return Object.fromEntries(sales.map((row) => [row.label, row.amount]));";
/** Scripts that give their result a shape counted from the amount of the sale at `row`. */
const ENCODINGS: readonly ((row: number) => string)[] = [
  (row) => `return new Array(sales[${row}].amount);`,
  (row) =>
    `return Object.fromEntries(Array.from({ length: sales[${row}].amount }, (_, key) => [key, 0]));`,
];
/**
 * Scripts that end each way a script can, any of which a script can pick from
 * a row: every JSON type, an array's item types, no result, a throw under
 * each name and of a value, and each of the sandbox's limits.
 */
const ENDINGS: readonly string[] = [
  "return null;",
  "return sales[0].amount > 100;",
  "return sales[0].amount;",
  "return sales[0].label;",
  "return {};",
  "return [];",
  "return sales.map((row) => row.amount);",
  "return [sales[0].label, sales[0].amount, null];",
  "return;",
  "throw new TypeError(sales[0].label);",
  "throw new RangeError('80');",
  "throw sales[0].amount;",
  "return 'x'.repeat(30000);",
  "const held = []; while (true) held.push(new Array(1e6).fill(1));",
  "const deeper = () => deeper(); return deeper();",
  "while (true) {}",
];

const StrictAnswer = z.strictObject({ strict: z.boolean() });
const TablesAnswer = z.object({
  tables: z.array(z.object({ id: z.string() })),
});
const ForModel = z.object({
  delivery: z.enum(["user", "none"]),
  structure: z.strictObject({
    type: z.string(),
    itemTypes: z.array(z.string()).optional(),
  }),
  note: z.string(),
});
const LoadForUser = z.object({ rowCount: z.number() });
const FailureForModel = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.literal("script_failed"), detail: z.string() }),
  delivery: z.enum(["user", "none"]),
});

function expectNoLabel(text: string): void {
  for (const label of LABELS) expect(text).to.not.include(label);
}

/** The page and table the world's sales are read from. */
async function salesTable(
  token: string,
): Promise<{ page: string; table: string }> {
  const page = await pagePath(token, SALES_PAGE);
  const described = TablesAnswer.parse(
    (await callTool(token, "data_describe_page", { page })).body,
  );
  return { page, table: described.tables[0]?.id ?? "" };
}

/** Loads the sales of the world's workspace as the dataset `sales`, in the default MCP session. */
async function loadSales(token: string): Promise<void> {
  const loaded = await callTool(token, "data_load", {
    name: "sales",
    ...(await salesTable(token)),
  });
  expect(loaded.isError, loaded.text).to.equal(false);
}

/** What an answer gives the model to read: its error flag and every block not meant for the user alone. */
function modelPart(answer: {
  isError: boolean;
  blocks: Array<{ text: string; audience?: string[] }>;
}): string {
  return JSON.stringify({
    isError: answer.isError,
    blocks: answer.blocks.filter(({ audience }) => audience === undefined),
  });
}

/** The texts of the blocks of an answer meant for the user alone. */
function userTexts(answer: {
  blocks: Array<{ text: string; audience?: string[] }>;
}): string[] {
  return answer.blocks
    .filter(({ audience }) => audience !== undefined)
    .map(({ text }) => text);
}

async function turnStrict(on: boolean): Promise<void> {
  await saveWorkspaceAiDataSettings((await world()).tenant, { strict: on });
}

async function letsAWorkspaceOwnerTurnItOnAndKeepsOthersOff(): Promise<void> {
  const w = await world();
  const owner = await newMember(freshTenantId("strict"), "workspace-owner");
  const read = await clientOf(owner).get(STRICT_ROUTE);
  expect(read.status, JSON.stringify(read.data)).to.equal(HTTP_OK);
  expect(StrictAnswer.parse(read.data)).to.deep.equal({ strict: false });

  const on = await clientOf(owner).post(STRICT_ROUTE, { strict: true });
  expect(on.status, JSON.stringify(on.data)).to.equal(HTTP_OK);
  expect(StrictAnswer.parse(on.data)).to.deep.equal({ strict: true });
  const again = await clientOf(owner).get(STRICT_ROUTE);
  expect(StrictAnswer.parse(again.data)).to.deep.equal({ strict: true });
  expect((await readWorkspaceAiDataSettings(owner.tenantId)).strict).to.equal(
    true,
  );
  expect((await readWorkspaceAiDataSettings(w.tenant)).strict).to.equal(false);

  const off = await clientOf(owner).post(STRICT_ROUTE, { strict: false });
  expect(StrictAnswer.parse(off.data)).to.deep.equal({ strict: false });
}

async function servesTheStrictFormAboveTheTable(): Promise<void> {
  const w = await world();
  const site = SiteLayoutSchema.parse(
    (await clientOf(w.owner).get(SITE_LAYOUT_PATH)).data,
  );
  const page = readablePages(site).find(({ path }) =>
    path.endsWith(AI_EXCLUSIONS_PAGE_PATH),
  );
  expect(page, "the Hide fields from AI page is not served").to.not.equal(
    undefined,
  );
  const layout = PageLayoutSchema.parse(
    (await clientOf(w.owner).get(page?.layoutUrl ?? "")).data,
  );
  expect(Object.keys(layout.components)).to.deep.equal(["strict", "entries"]);
}

async function keepsThePageFromAPlainMember(): Promise<void> {
  const w = await world();
  const member = await newMember(w.tenant, readerOf(SALES_PAGE));
  expect((await clientOf(member).get(STRICT_ROUTE)).status).to.equal(
    HTTP_FORBIDDEN,
  );
  const refused = await clientOf(member).post(STRICT_ROUTE, { strict: true });
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
  expect((await readWorkspaceAiDataSettings(w.tenant)).strict).to.equal(false);
}

async function writesNothingForABodyWithoutTheSwitch(): Promise<void> {
  const w = await world();
  for (const body of [
    {},
    { other: true },
    { strict: "yes" },
    { strict: true, other: 1 },
  ]) {
    const answer = await clientOf(w.owner).post(STRICT_ROUTE, body);
    expect(answer.status, JSON.stringify(body)).to.equal(HTTP_BAD_REQUEST);
  }
  expect((await readWorkspaceAiDataSettings(w.tenant)).strict).to.equal(false);
}

async function offersAStrictWorkspaceNoRowOrActionTool(): Promise<void> {
  const w = await world();
  const otherToken = await actionTokenOf(w.ownerB, "read-write");
  expect(await listedTools(w.ownerToken.token)).to.include.members([
    ROW_TOOL,
    ...ACTION_TOOLS,
  ]);
  await turnStrict(true);
  const listed = await listedTools(w.ownerToken.token);
  expect(listed).to.not.include(ROW_TOOL);
  for (const tool of ACTION_TOOLS) expect(listed).to.not.include(tool);
  expect(listed).to.include.members(["data_describe_page", "data_compute"]);
  expect(await listedTools(otherToken.token)).to.include.members([
    ROW_TOOL,
    ...ACTION_TOOLS,
  ]);
  for (const tool of [ROW_TOOL, ...ACTION_TOOLS]) {
    expect(
      await toolCallError(w.ownerToken.token, tool, { page: "/x" }),
    ).to.match(/not available/);
  }
}

async function answersAWorkspaceThatIsNotStrictAsBefore(): Promise<void> {
  const w = await world();
  await loadSales(w.ownerToken.token);
  const answer = await callToolBlocks(w.ownerToken.token, "data_compute", {
    code: GROUPING,
  });
  expect(answer.blocks).to.have.length(1);
  expect(JSON.parse(answer.blocks[0]?.text ?? "")).to.deep.equal({
    result: { "A-north": 120, "A-south": 80 },
  });
}

async function sendsTheValueToNoneWithoutTheCapability(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  await loadSales(w.ownerToken.token);
  const answer = await callToolBlocks(w.ownerToken.token, "data_compute", {
    code: GROUPING,
  });
  expect(answer.isError).to.equal(false);
  expect(answer.blocks).to.have.length(1);
  const text = answer.blocks[0]?.text ?? "";
  expectNoLabel(text);
  const parsed = ForModel.parse(JSON.parse(text));
  expect(parsed.delivery).to.equal("none");
  expect(parsed.structure).to.deep.equal({ type: "object" });
  expect(parsed.note).to.match(/shows no result to the user/);
  expect(answer.blocks.some((block) => block.audience !== undefined)).to.equal(
    false,
  );
}

async function sendsTheValueToTheUserWithTheCapability(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  await loadSales(w.ownerToken.token);
  const answer = await callToolBlocks(
    w.ownerToken.token,
    "data_compute",
    { code: GROUPING },
    USER_CONTENT,
  );
  expect(answer.blocks).to.have.length(2);
  const [forModel, forUser] = answer.blocks;
  expectNoLabel(forModel?.text ?? "");
  expect(forModel?.audience).to.equal(undefined);
  expect(ForModel.parse(JSON.parse(forModel?.text ?? "")).delivery).to.equal(
    "user",
  );
  expect(forUser?.audience).to.deep.equal(["user"]);
  expect(JSON.parse(forUser?.text ?? "")).to.deep.equal({
    result: { "A-north": 120, "A-south": 80 },
  });
}

async function answersTheModelNoAmountAScriptCountedTheResultFrom(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  await loadSales(w.ownerToken.token);
  const blocksOf = async (
    code: string,
  ): Promise<{ forModel?: string; forUser?: string }> => {
    const answer = await callToolBlocks(
      w.ownerToken.token,
      "data_compute",
      { code },
      USER_CONTENT,
    );
    expect(answer.isError, code).to.equal(false);
    const [forModel, forUser] = answer.blocks;
    return { forModel: forModel?.text, forUser: forUser?.text };
  };
  for (const encode of ENCODINGS) {
    const first = await blocksOf(encode(0));
    const second = await blocksOf(encode(1));
    expect(first.forUser, encode(0)).to.not.equal(second.forUser);
    expect(first.forModel, encode(0)).to.equal(second.forModel);
  }
}

async function answersTheModelOneAnswerWhateverTheScriptReturnedOrThrew(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  await loadSales(w.ownerToken.token);
  for (const [headers, userBlocks] of [
    [USER_CONTENT, ENDINGS.length],
    [{}, 0],
  ] as const) {
    const forModel = new Set<string>();
    const forUser = new Set<string>();
    for (const code of ENDINGS) {
      const answer = await callToolBlocks(
        w.ownerToken.token,
        "data_compute",
        { code },
        headers,
      );
      forModel.add(modelPart(answer));
      for (const text of userTexts(answer)) forUser.add(text);
    }
    expect([...forModel], JSON.stringify(headers)).to.have.length(1);
    expect(forUser.size, JSON.stringify([...forUser])).to.equal(userBlocks);
  }
}

async function answersTheModelOneLoadWhateverItHolds(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  const where = await salesTable(w.ownerToken.token);
  for (const [headers, userBlocks] of [
    [USER_CONTENT, 1],
    [{}, 0],
  ] as const) {
    const forModel = new Set<string>();
    const forUser: string[][] = [];
    for (const limit of [1, SALES_A.length]) {
      const answer = await callToolBlocks(
        w.ownerToken.token,
        "data_load",
        { name: "sales", ...where, limit },
        headers,
      );
      forModel.add(modelPart(answer));
      forUser.push(userTexts(answer));
    }
    expect([...forModel], JSON.stringify(headers)).to.have.length(1);
    for (const texts of forUser) expect(texts).to.have.length(userBlocks);
    expect(
      forUser
        .flat()
        .map((text) => LoadForUser.parse(JSON.parse(text)).rowCount),
    ).to.deep.equal(userBlocks === 0 ? [] : [1, SALES_A.length]);
  }
}

async function keepsACompileErrorForTheModelAndARuntimeOneForTheUser(): Promise<void> {
  const w = await world();
  await turnStrict(true);
  await loadSales(w.ownerToken.token);

  const compile = await callToolBlocks(
    w.ownerToken.token,
    "data_compute",
    { code: "return (" },
    USER_CONTENT,
  );
  expect(compile.isError).to.equal(true);
  expect(compile.blocks).to.have.length(2);
  const compileDetail = FailureForModel.parse(
    JSON.parse(compile.blocks[0]?.text ?? ""),
  ).error.detail;
  expect(compileDetail).to.match(/SyntaxError/);

  const thrown = await callToolBlocks(
    w.ownerToken.token,
    "data_compute",
    { code: "throw new Error(sales[0].label);" },
    USER_CONTENT,
  );
  expect(thrown.isError).to.equal(true);
  const [forModel, forUser] = thrown.blocks;
  expectNoLabel(forModel?.text ?? "");
  const detail = FailureForModel.parse(JSON.parse(forModel?.text ?? "")).error
    .detail;
  expect(detail).to.match(
    /^Error: The script threw while it ran.*the user sees/,
  );
  expect(forUser?.audience).to.deep.equal(["user"]);
  expect(LABELS.some((label) => forUser?.text.includes(label))).to.equal(true);
}

describe("[integration] /dms/mcp strict mode", function () {
  this.timeout(TEST_TIMEOUT_MS);

  before(freshWorld);

  beforeEach(async () => {
    const w = await world();
    await setAgentActions(true);
    await setWorkspaceAgentActions(w.tenant, true);
    await turnStrict(false);
  });

  after(async () => {
    await turnStrict(false);
    await setAgentActions(false);
  });

  it(
    "lets a workspace owner turn strict mode on, keeps it across reads and leaves other workspaces off (fails if the setting is platform-wide or not stored)",
    letsAWorkspaceOwnerTurnItOnAndKeepsOthersOff,
  );

  it(
    "serves the strict form before the table of hidden fields (fails if the form is declared after the table, which renders it below)",
    servesTheStrictFormAboveTheTable,
  );

  it(
    "refuses the strict setting to a member who does not hold the page (fails if the route is open to every member)",
    keepsThePageFromAPlainMember,
  );

  it(
    "refuses a body that is not exactly a boolean switch and writes nothing (fails if the body is not validated strictly)",
    writesNothingForABodyWithoutTheSwitch,
  );

  it(
    "offers a strict workspace no data_read_rows and no action tool, with both switches of the actions on, while another workspace of the same user keeps them (fails if strict mode is platform-wide or ignored by the availability gate)",
    offersAStrictWorkspaceNoRowOrActionTool,
  );

  it(
    "answers a workspace that is not strict the result itself in one block (fails if strict mode is the default)",
    answersAWorkspaceThatIsNotStrictAsBefore,
  );

  it(
    "answers the model of a strict workspace no value and delivers none when the client declares no user-content (fails if the value goes to a client that cannot keep it from its model)",
    sendsTheValueToNoneWithoutTheCapability,
  );

  it(
    "answers the model of a strict workspace its structure and the user's block the value when the client declares user-content (fails if the user block is missing, not annotated for the user, or the model's block holds the value)",
    sendsTheValueToTheUserWithTheCapability,
  );

  it(
    "answers the model of a strict workspace the same block for two amounts a script counted an array's items or an object's keys from (fails if the structure holds a length or a key count, which reads the amount back)",
    answersTheModelNoAmountAScriptCountedTheResultFrom,
  );

  it(
    "answers the model of a strict workspace one answer, error flag included, whatever type, item types, error or limit a script ended in, and the user a different block for each (fails if the model's block holds the result's type or item types, a failure's text or name, or flags a failure the script picked from a row)",
    answersTheModelOneAnswerWhateverTheScriptReturnedOrThrew,
  );

  it(
    "answers the model of a strict workspace one data_load answer whatever number of rows it loaded, and the user the row count (fails if the model's block holds rowCount, total, isPartial or the types of the loaded values)",
    answersTheModelOneLoadWhateverItHolds,
  );

  it(
    "keeps the message of a compile error for the model and the message of a runtime throw for the user alone (fails if a thrown message, which can quote a row, reaches the model)",
    keepsACompileErrorForTheModelAndARuntimeOneForTheUser,
  );
});
