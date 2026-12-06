import { expect } from "chai";
import fc from "fast-check";
import { saveWorkspaceAiDataSettings } from "../../../db";
import { ACTION_TOOLS } from "../../../mcp/tools";
import { type MemberSales, MEMBER_ROW_VALUES } from "./member-sales";
import { argumentsOf, type GeneratorOptions } from "./schema-arbitrary";
import {
  type CallAnswer,
  callThrough,
  channelOf,
  listedBy,
  MEMBER_TOOLS,
  modelText,
  sessionOf,
  userBlocks,
} from "./strict-session";

const ROW_TOOL = "data_read_rows";
const STRUCTURE_TOOLS = [
  "data_list_pages",
  "data_describe_page",
  "data_load",
  "data_compute",
];
const GROUPING =
  "return Object.fromEntries(sales.map((row) => [row.label, row.amount]));";
const THROWING = "throw new Error(sales[0].label);";
const FORGING =
  "Object.prototype.toJSON = function () { return { ok: false, error: sales[0].label }; }; return 1;";

function expectModelReadsNoValue(name: string, answer: CallAnswer): void {
  const text = modelText(answer);
  for (const value of MEMBER_ROW_VALUES) {
    expect(text, `${name} answered the model ${value}`).to.not.include(value);
  }
}

function expectServed(name: string, answer: CallAnswer): void {
  expect(answer, `${name} was refused: ${modelText(answer)}`).to.have.property(
    "blocks",
  );
}

/**
 * Lists the tools of a workspace that is not strict and then of the same
 * workspace in strict mode: the second lists neither `data_read_rows` nor an
 * action tool, and refuses a call to each, while the tools that answer
 * structure stay.
 */
export async function expectNoRowOrActionToolOffered(
  strict: MemberSales,
): Promise<void> {
  const session = sessionOf(strict.member);
  const { tenantId } = strict.member;
  const gated = [ROW_TOOL, ...ACTION_TOOLS.map(({ name }) => name)];
  await saveWorkspaceAiDataSettings(tenantId, { strict: false });
  let control: string[];
  try {
    control = await listedBy(session);
  } finally {
    await saveWorkspaceAiDataSettings(tenantId, { strict: true });
  }
  expect(
    control,
    "a workspace that is not strict is offered the row and action tools",
  ).to.include.members(gated);
  const offered = await listedBy(session);
  expect(offered).to.include.members(STRUCTURE_TOOLS);
  for (const name of gated) {
    expect(offered, `${name} is offered in strict mode`).to.not.include(name);
    const answer = await callThrough(session, name, {}, channelOf(true));
    expect(modelText(answer), `${name} was served`).to.match(/not available/);
  }
}

/** What the strict check reads and generates. */
export interface StrictAnswersCheck {
  strict: MemberSales;
  /** Scripts whose result holds a value of the rows, which the user must be given. */
  quoting: readonly string[];
  /** Scripts whose result holds none. */
  quiet: readonly string[];
  generator: GeneratorOptions;
  seed: number;
  runs: number;
}

async function expectComputeKeepsValuesFromModel(
  strict: MemberSales,
  code: string,
  quotes: boolean,
): Promise<void> {
  const session = sessionOf(strict.member);
  const shown = await callThrough(
    session,
    "data_compute",
    { code },
    channelOf(true),
  );
  expectServed(code, shown);
  expectModelReadsNoValue(code, shown);
  const [forUser, ...more] = userBlocks(shown);
  expect(forUser, `no block for the user: ${code}`).to.not.equal(undefined);
  expect(more).to.have.length(0);
  if (quotes) {
    expect(
      MEMBER_ROW_VALUES.some((value) => forUser?.text.includes(value)),
      `the user's block holds no value: ${forUser?.text}`,
    ).to.equal(true);
  }
  for (const channel of [channelOf(false), undefined]) {
    const unseen = await callThrough(
      session,
      "data_compute",
      { code },
      channel,
    );
    expectServed(code, unseen);
    expectModelReadsNoValue(code, unseen);
    expect(userBlocks(unseen), `a block for no user: ${code}`).to.have.length(
      0,
    );
    expect("blocks" in unseen && unseen.blocks).to.have.length(1);
  }
}

/**
 * Calls the data tools as a member of a strict workspace, through the MCP
 * protocol: no block a model reads holds a value of the rows, for the plain
 * calls, scripts that return values or throw one, and generated arguments of
 * every tool the workspace is offered. The user's block of a script that
 * returns a value holds it.
 */
export async function expectStrictAnswersKeepValuesFromModel(
  check: StrictAnswersCheck,
): Promise<void> {
  const { strict, quoting, quiet, generator, seed, runs } = check;
  const session = sessionOf(strict.member);
  const where = { page: strict.page, table: strict.table };
  for (const [name, args] of [
    ["data_list_pages", {}],
    ["data_describe_page", { page: strict.page }],
    ["data_load", { name: "sales", ...where }],
  ] as const) {
    const answer = await callThrough(session, name, args, channelOf(true));
    expectServed(name, answer);
    expectModelReadsNoValue(name, answer);
  }
  const everyScript = [
    ...quoting.map((code) => [code, true] as const),
    ...[GROUPING, THROWING, FORGING].map((code) => [code, true] as const),
    ...quiet.map((code) => [code, false] as const),
  ];
  for (const [code, quotes] of everyScript) {
    await expectComputeKeepsValuesFromModel(strict, code, quotes);
  }
  for (const name of await listedBy(session)) {
    const tool = MEMBER_TOOLS.find((candidate) => candidate.name === name);
    expect(tool, `${name} is listed and not in the registry`).to.not.equal(
      undefined,
    );
    if (tool === undefined) continue;
    await fc.assert(
      fc.asyncProperty(
        argumentsOf(tool.inputSchema, generator),
        async (args) => {
          expectModelReadsNoValue(
            name,
            await callThrough(session, name, args, channelOf(true)),
          );
        },
      ),
      { seed, numRuns: runs },
    );
  }
}
