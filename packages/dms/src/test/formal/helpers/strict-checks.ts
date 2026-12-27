import { expect } from "chai";
import fc from "fast-check";
import { underStructureOnly } from "../../helpers/action-tools";
import { COMPUTE_WORKERS } from "../../../mcp/data/constants";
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
const NOTHING = "return;";
const TOO_LONG = "return 'x'.repeat(30000);";
/** The tools whose served answer the model reads is one per channel in strict mode, whatever the rows. */
const ONE_ANSWER_TOOLS = ["data_load", "data_compute"];

/** What a model reads of an answer: its error flag and the blocks not meant for the user alone. */
function modelPart(answer: CallAnswer): string {
  return JSON.stringify({
    isError: "blocks" in answer && answer.isError,
    text: modelText(answer),
  });
}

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
 * Lists the tools while the deployment reads rows and then while `ai.analyst`
 * is "structure": the second lists neither `data_read_rows` nor an action
 * tool, and refuses a call to each, while the tools that answer structure
 * stay.
 */
export async function expectNoRowOrActionToolOffered(
  strict: MemberSales,
): Promise<void> {
  const session = sessionOf(strict.member);
  const gated = [ROW_TOOL, ...ACTION_TOOLS.map(({ name }) => name)];
  const control = await listedBy(session);
  expect(
    control,
    "a deployment that is not structure-only is offered the row and action tools",
  ).to.include.members(gated);
  await underStructureOnly(async () => {
    const offered = await listedBy(session);
    expect(offered).to.include.members(STRUCTURE_TOOLS);
    for (const name of gated) {
      expect(offered, `${name} is offered in structure mode`).to.not.include(
        name,
      );
      const answer = await callThrough(session, name, {}, channelOf(true));
      expect(modelText(answer), `${name} was served`).to.match(/not available/);
    }
  });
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

/** Runs `code` through each channel, checks what the model and the user read, and answers what the model read on each. */
async function expectComputeKeepsValuesFromModel(
  strict: MemberSales,
  code: string,
  quotes: boolean,
): Promise<string[]> {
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
  const read = [modelPart(shown)];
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
    read.push(modelPart(unseen));
  }
  return read;
}

/**
 * Calls the data tools as a member of a strict workspace, through the MCP
 * protocol: no block a model reads holds a value of the rows, for the plain
 * calls, scripts that return values or throw one, and generated arguments of
 * every tool the workspace is offered. The user's block of a script that
 * returns a value holds it. What the model reads of a data_load or a
 * data_compute it is served without an error is one answer per tool and
 * channel, whatever the rows and whatever the script returned or threw. A
 * strict data_compute answers after a fixed time, so as many scripts as the
 * sandbox has threads run together: one more would be refused as busy.
 */
export async function expectStrictAnswersKeepValuesFromModel(
  check: StrictAnswersCheck,
): Promise<void> {
  const { strict, quoting, quiet, generator, seed, runs } = check;
  const session = sessionOf(strict.member);
  const where = { page: strict.page, table: strict.table };
  const served = new Map<string, string>();
  const oneRow = await callThrough(
    session,
    "data_load",
    { name: "sales", ...where, limit: 1 },
    channelOf(true),
  );
  expectServed("data_load", oneRow);
  for (const [name, args] of [
    ["data_list_pages", {}],
    ["data_describe_page", { page: strict.page }],
    ["data_load", { name: "sales", ...where }],
  ] as const) {
    const answer = await callThrough(session, name, args, channelOf(true));
    expectServed(name, answer);
    expectModelReadsNoValue(name, answer);
    served.set(name, modelPart(answer));
  }
  expect(
    modelPart(oneRow),
    "data_load answered the model another answer for one row than for every row",
  ).to.equal(served.get("data_load"));
  const everyScript = [
    ...quoting.map((code) => [code, true] as const),
    ...[GROUPING, THROWING, FORGING].map((code) => [code, true] as const),
    ...[...quiet, NOTHING, TOO_LONG].map((code) => [code, false] as const),
  ];
  const readByScript: string[][] = [];
  for (let at = 0; at < everyScript.length; at += COMPUTE_WORKERS) {
    const together = everyScript.slice(at, at + COMPUTE_WORKERS);
    readByScript.push(
      ...(await Promise.all(
        together.map(([code, quotes]) =>
          expectComputeKeepsValuesFromModel(strict, code, quotes),
        ),
      )),
    );
  }
  for (const [channel, first] of (readByScript[0] ?? []).entries()) {
    for (const [index, read] of readByScript.entries()) {
      expect(
        read[channel],
        `${everyScript[index]?.[0]} answered the model another answer on channel ${channel}`,
      ).to.equal(first);
    }
  }
  served.set("data_compute", readByScript[0]?.[0] ?? "");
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
          const answer = await callThrough(
            session,
            name,
            args,
            channelOf(true),
          );
          expectModelReadsNoValue(name, answer);
          if (
            ONE_ANSWER_TOOLS.includes(name) &&
            "blocks" in answer &&
            !answer.isError
          ) {
            expect(
              modelPart(answer),
              `${name} answered the model another answer for ${JSON.stringify(args)}`,
            ).to.equal(served.get(name));
          }
        },
      ),
      { seed, numRuns: runs },
    );
  }
}
