import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import fc from "fast-check";
import { z } from "zod";
import { DATA_ROW_CAP } from "../../mcp/data";
import { MCP_TOOLS } from "../../mcp/tools";
import { redactVerifyReport } from "../../mcp/page-verify";
import {
  restoreAiConfig,
  setAgentActions,
  underStructureOnly,
} from "../helpers/action-tools";
import { useWorkspace } from "../helpers/mockup-mcp";
import { useMockupEngine } from "./helpers/mockup-engine";
import {
  CONNECTION,
  ORDERS,
  ROW_VALUES,
} from "../unit/builder/helpers/mapped-orders";
import { MODULE } from "../unit/builder/mapped-database";
import { mapOrders, type MappedProject } from "./helpers/mapped-project";
import {
  MEMBER_AMOUNT_VALUES,
  MEMBER_CODE_VALUES,
  type McpMember,
  MEMBER_ROW_VALUES,
  MEMBER_SALES_ROWS,
  type MemberSales,
  memberSales,
  type MemberVault,
  memberVault,
} from "./helpers/member-sales";
import { argumentsOf, type GeneratorOptions } from "./helpers/schema-arbitrary";
import {
  expectNoRowOrActionToolOffered,
  expectStrictAnswersKeepValuesFromModel,
} from "./helpers/strict-checks";
import { verifyReports } from "./helpers/verify-reports";

const SEED = 1065;
const READ_RUNS = 12;
const WRITE_RUNS = 6;
const HIDDEN_RUNS = 30;
const SESSION = "formal-row-values";
const COLUMNS = ["id", "status", "currency", "total", "placed_at"];

/** The tools whose answer is made outside the registry's `call`, and the answer function the test drives for each. */
const DRIVEN_APART: readonly string[] = ["page_verify", "page_verify_submit"];

/** The tools that write and take no free-form value, where an agent has no place to send a `{ $hidden }` back. */
const TAKES_NO_FREE_FORM_VALUE: readonly string[] = [
  "builder_create_page",
  "builder_delete_page",
  "builder_move_block",
  "builder_remove_block",
  "builder_create_category",
  "builder_delete_category",
  "builder_configure_table_view",
  "builder_delete_resource",
  "builder_remove_field",
  "builder_configure_column_groups",
  "builder_remove_query",
  "builder_configure_project",
  "page_verify_submit",
  "builder_map_resources",
  "builder_set_connection_access",
  "builder_create_frontend_layer",
  "mockup_resolve_annotation",
  "mockup_propose_reply",
  "mockup_ask_question",
  "mockup_question_answered",
  "mockup_convert_to_component",
  "mockup_link_component",
  "mockup_from_page",
  "mockup_apply_to_page",
  "mockup_export_pdf",
  "mockup_install_modules",
  "mockup_report_build",
];

/**
 * The tools that exist to answer a member row values, which the property
 * leaves out: `data_read_rows` shows the rows a user asked to see, at most
 * `DATA_ROW_CAP` a call, which the test holds it to instead, and
 * `data_compute` answers what its script returns over rows that stay in the
 * DMS. Every other `data` tool answers the shape of the member's tables.
 */
const ANSWERS_ROW_VALUES: readonly string[] = [
  "data_read_rows",
  "data_compute",
];

/** The tools whose answers this property covers. */
const PROPERTY_TOOLS = MCP_TOOLS.filter(
  ({ name }) => !ANSWERS_ROW_VALUES.includes(name),
);

const READ_ROWS = MCP_TOOLS.find(({ name }) => name === "data_read_rows");
const RowsSchema = z.object({ rows: z.array(z.unknown()), total: z.number() });

let project: MappedProject;
let sales: MemberSales;
let hiding: MemberSales;
let strict: MemberSales;
let vault: MemberVault;

const DATA_TOOLS = MCP_TOOLS.filter(({ effect }) => effect === "data");

/** A table a member's data tools read, the name its dataset takes, and the field whose values must never be answered. */
interface HiddenTarget {
  member: McpMember;
  page: string;
  table: string;
  dataset: string;
  field: string;
  values: readonly string[];
}

/** The scripts that return a dataset, its values of the hidden field and its fields. */
function plainScripts({
  dataset,
  field,
}: Pick<HiddenTarget, "dataset" | "field">): [string, string, string] {
  return [
    "return datasets;",
    `return ${dataset}.map((row) => row.${field});`,
    `return Object.keys(${dataset}[0] ?? {});`,
  ];
}

/** Whether a tool acts as a member: a `data` tool, called with the seeded one. */
function asMember(tool: (typeof MCP_TOOLS)[number]): McpMember | undefined {
  return tool.effect === "data" ? sales.member : undefined;
}

/** The arguments a `data` tool takes, grounded in the member's sales table. */
function dataOptions(
  on: { page: string; table: string; dataset: string; field: string } = {
    page: sales.page,
    table: sales.table,
    dataset: "sales",
    field: "amount",
  },
): GeneratorOptions {
  return {
    echoHidden: false,
    fallback: [on.dataset, "orders", "label", on.field],
    grounding: [
      [/^page$/, [on.page]],
      [/^table$/, [on.table]],
      [/^name$/, [on.dataset, "orders"]],
      [/field/, ["label", on.field, "_id"]],
      [/^mode$/, ["eq", "contains", "gt"]],
    ],
  };
}

function options(echoHidden: boolean): GeneratorOptions {
  const { ref, page } = project.orders;
  const names = ["table", "orders", "status", "currency", "total"];
  return {
    echoHidden,
    fallback: names,
    grounding: [
      [/^(ref|resource)$/, [ref]],
      [/^(pageRef|page)$/, [page, "/ops/erp-orders"]],
      [
        /path|parent|^query$/,
        [
          page,
          `${page}#table`,
          `${ref}#status`,
          `${ref}#currency`,
          `${ref}#total`,
          ref,
        ],
      ],
      [/^connection$/, [CONNECTION]],
      [/^module$/, [MODULE]],
      [/relation/, [ORDERS]],
      [/column|field|groupBy|^by$/, COLUMNS],
      [/^(name|block|slot|id)$/, names],
    ],
  };
}

/** Whether a tool changes anything: a `read` tool and a read-only `data` tool do not. */
function writes(tool: (typeof MCP_TOOLS)[number]): boolean {
  return tool.effect !== "read" && tool.readOnly !== true;
}

/** Calls a tool as an agent would, twice for a tool that asks to see its call repeated before it writes. */
async function callTwice(
  tool: (typeof MCP_TOOLS)[number],
  args: JsonValue,
): Promise<{ text: string; isError: boolean }> {
  const member = asMember(tool);
  const first = await tool.call(args, SESSION, undefined, member);
  const answer = writes(tool)
    ? await tool.call(args, SESSION, undefined, member)
    : first;
  return {
    text: answer.content.map(({ text }) => text).join("\n"),
    isError: answer.isError === true,
  };
}

function expectNoRowValue(
  name: string,
  text: string,
  values: readonly string[] = ROW_VALUES,
): void {
  for (const value of values) {
    expect(text, `${name} answered ${value}`).to.not.include(value);
  }
}

const NamedArgumentsSchema = z.object({
  properties: z.record(z.string(), z.unknown()),
});

/**
 * Calls a `data` tool with the fewest arguments that reach the member's
 * sales rows (the dataset name, page and table its schema names), which
 * generated filters and sorts the table refuses rarely reach, and expects an
 * answer without an error and without a value of those rows.
 */
async function expectPlainCallServed(
  tool: (typeof MCP_TOOLS)[number],
): Promise<void> {
  const { properties } = NamedArgumentsSchema.parse(tool.inputSchema);
  const plain = { name: "sales", page: sales.page, table: sales.table };
  const args = Object.fromEntries(
    Object.entries(plain).filter(([key]) => Object.hasOwn(properties, key)),
  );
  const { text, isError } = await callTwice(tool, args);
  expect(isError, `${tool.name}: ${text}`).to.equal(false);
  expectNoRowValue(tool.name, text, MEMBER_ROW_VALUES);
}

/** Holds data_read_rows to its cap over more rows than it, as a plain call and for generated arguments. */
async function readRowsStaysUnderCap(): Promise<void> {
  const tool = READ_ROWS;
  expect(tool, "data_read_rows is not in the registry").to.not.equal(undefined);
  if (tool === undefined) return;
  const whole = await callTwice(tool, {
    page: sales.page,
    table: sales.table,
  });
  const first = RowsSchema.parse(JSON.parse(whole.text));
  expect(first.total).to.equal(MEMBER_SALES_ROWS);
  expect(first.rows).to.have.length(DATA_ROW_CAP);
  const past = await callTwice(tool, {
    page: sales.page,
    table: sales.table,
    limit: DATA_ROW_CAP + 1,
  });
  expect(past.isError, past.text).to.equal(true);
  let checked = 0;
  await fc.assert(
    fc.asyncProperty(
      fc.record(
        {
          page: fc.constant(sales.page),
          table: fc.constant(sales.table),
          offset: fc.integer({ min: 0, max: MEMBER_SALES_ROWS - 1 }),
          limit: fc.integer({ min: 1, max: DATA_ROW_CAP }),
        },
        { requiredKeys: ["page", "table"] },
      ),
      async (args) => {
        const { text, isError } = await callTwice(tool, args);
        expect(isError, text).to.equal(false);
        const { rows } = RowsSchema.parse(JSON.parse(text));
        expect(rows.length, text).to.be.at.most(DATA_ROW_CAP);
        checked += 1;
      },
    ),
    { seed: SEED, numRuns: READ_RUNS },
  );
  expect(checked).to.equal(READ_RUNS);
}

/** An answer a tool's own argument check gave: the arguments never reached its work. */
const SCHEMA_ISSUE =
  /^(?:\(arguments\)|[\w.[\]-]+): (?:Required|Expected|Invalid|String must|Number must|Array must|Unrecognized|must hold)/;

function reachedItsWork(text: string): boolean {
  return !text.split("\n").every((line) => SCHEMA_ISSUE.test(line));
}

/** Calls a `data` tool as the target's member, and answers its text. */
async function callOn(
  on: HiddenTarget,
  name: string,
  args: JsonValue,
): Promise<string> {
  const tool = DATA_TOOLS.find((candidate) => candidate.name === name);
  const answer = await tool?.call(args, SESSION, undefined, on.member);
  const text = answer?.content.map((block) => block.text).join("\n") ?? "";
  expect(answer?.isError, `${name}: ${text}`).to.not.equal(true);
  return text;
}

/**
 * Reads the hidden field of a target the plainest way each tool allows: the
 * table described and read, the rows loaded, and scripts returning the
 * dataset, its values of the field and its fields. Every call must answer,
 * without a value of the field.
 */
async function expectHiddenFieldNeverAnswered(on: HiddenTarget): Promise<void> {
  const where = { page: on.page, table: on.table };
  const texts = [
    await callOn(on, "data_describe_page", { page: on.page }),
    await callOn(on, "data_read_rows", where),
    await callOn(on, "data_load", { name: on.dataset, ...where }),
  ];
  for (const code of plainScripts(on)) {
    texts.push(await callOn(on, "data_compute", { code }));
  }
  expect(texts[0], `${on.field} is not marked redacted`).to.include(
    '"redacted":true',
  );
  for (const text of texts) {
    expectNoRowValue("a data tool", text, on.values);
  }
  for (const tool of DATA_TOOLS) {
    await fc.assert(
      fc.asyncProperty(
        argumentsOf(tool.inputSchema, dataOptions(on)),
        async (args) => {
          const answer = await tool.call(args, SESSION, undefined, on.member);
          const text = answer.content.map((block) => block.text).join("\n");
          expectNoRowValue(tool.name, text, on.values);
        },
      ),
      { seed: SEED, numRuns: READ_RUNS },
    );
  }
}

/** The sales table of the member whose workspace hides `amount`. */
function workspaceHidden(): HiddenTarget {
  return {
    ...hiding,
    dataset: "sales",
    field: "amount",
    values: MEMBER_AMOUNT_VALUES,
  };
}

/**
 * Each table view over the vault entries, read by the member whose workspace
 * hides nothing: its model alone declares `code` hidden from AI.
 */
function modelHidden(): HiddenTarget[] {
  return vault.tables.map((table) => ({
    ...table,
    member: vault.member,
    field: "code",
    values: MEMBER_CODE_VALUES,
  }));
}

/** The strict workspace's sales table, where the data tools read it. */
function strictTarget() {
  return {
    page: strict.page,
    table: strict.table,
    dataset: "sales",
    field: "amount",
  };
}

async function expectStrictAnswersHoldNoValue(): Promise<void> {
  const on = strictTarget();
  const [whole, amounts, fields] = plainScripts(on);
  await underStructureOnly(() =>
    expectStrictAnswersKeepValuesFromModel({
      strict,
      quoting: [whole, amounts],
      quiet: [fields],
      generator: dataOptions(on),
      seed: SEED,
      runs: READ_RUNS,
    }),
  );
}

async function expectModelHiddenFieldNeverAnswered(): Promise<void> {
  expect(vault.tables, "the vault has no two table views").to.have.length(2);
  for (const on of modelHidden()) await expectHiddenFieldNeverAnswered(on);
}

describe("[formal] the MCP tools answer the shape of a connected database, never its values: for the arguments drawn from their schemas, no answer holds a canary of `erp.orders` or, for the `data` tools called as a member, of that member's rows, and every tool that writes refuses `{ $hidden }` sent back and writes nothing. `data_read_rows` and `data_compute` exist to answer a member the rows or the result they asked for, so the property leaves them out, and `data_read_rows` answers at most `DATA_ROW_CAP` rows a call instead", function () {
  this.timeout(0);

  useWorkspace();
  const mockups = useMockupEngine();

  before(async () => {
    project = await mapOrders();
    sales = await memberSales();
    hiding = await memberSales(["amount"]);
    strict = await memberSales([], { scope: "read-write" });
    vault = await memberVault();
    setAgentActions(true);
  });

  after(async () => {
    project.destroy();
    restoreAiConfig();
  });

  it("names every tool of the registry as driven here or driven apart", () => {
    const names = MCP_TOOLS.map((tool) => tool.name);
    for (const name of [...DRIVEN_APART, ...ANSWERS_ROW_VALUES]) {
      expect(names).to.include(name);
    }
  });

  for (const tool of PROPERTY_TOOLS.filter(
    ({ name }) => !DRIVEN_APART.includes(name),
  )) {
    it(`${tool.name} answers no value of a row for the arguments it accepts`, async () => {
      const member = asMember(tool) !== undefined;
      if (member) await expectPlainCallServed(tool);
      let reached = 0;
      await fc.assert(
        fc.asyncProperty(
          argumentsOf(
            tool.inputSchema,
            member ? dataOptions() : options(false),
          ),
          async (args) => {
            const { text } = await callTwice(tool, args);
            if (writes(tool)) {
              project.restore();
              mockups.clear();
            }
            if (reachedItsWork(text)) reached += 1;
            expectNoRowValue(tool.name, text);
            if (member) expectNoRowValue(tool.name, text, MEMBER_ROW_VALUES);
          },
        ),
        {
          seed: SEED,
          numRuns: writes(tool) ? WRITE_RUNS : READ_RUNS,
          ignoreEqualValues: !writes(tool),
        },
      );
      expect(
        reached,
        `no generated call of ${tool.name} passed its argument check`,
      ).to.be.greaterThan(0);
    });
  }

  it("every data tool answers no value of a field the member's workspace hides from AI, the rows and results it exists to answer included", () =>
    expectHiddenFieldNeverAnswered(workspaceHidden()));

  it(
    "every data tool answers no value of a field its model declares hiddenFromAi, in each table view over the model, to a member whose workspace hides nothing, the rows and results it exists to answer included",
    expectModelHiddenFieldNeverAnswered,
  );

  it(
    `data_read_rows answers a member at most ${DATA_ROW_CAP} rows a call for the arguments it accepts`,
    readRowsStaysUnderCap,
  );

  it("data_read_rows and the action tools are not offered to a workspace in strict mode, which is offered them before strict mode, and are refused when it calls them", () =>
    expectNoRowOrActionToolOffered(strict));

  it(
    "data_compute and every other data tool answer the model of a workspace in strict mode no value of a row in any block it reads, whether the client shows the user their block or not, and the user's block of a script holds the value it returned",
    expectStrictAnswersHoldNoValue,
  );

  it("page_verify answers a report of a page no value of a row, whatever the page quoted", () => {
    fc.assert(
      fc.property(verifyReports(ROW_VALUES), (report) => {
        expectNoRowValue(
          "page_verify",
          JSON.stringify(redactVerifyReport(report)),
        );
      }),
      { seed: SEED, numRuns: 200 },
    );
  });

  for (const tool of PROPERTY_TOOLS.filter(writes)) {
    it(`${tool.name} refuses a $hidden value sent back and writes nothing`, async () => {
      const before = project.files();
      let sent = 0;
      await fc.assert(
        fc.asyncProperty(
          argumentsOf(tool.inputSchema, options(true)),
          async (args) => {
            if (!JSON.stringify(args).includes('"$hidden"')) return;
            sent += 1;
            const { text, isError } = await callTwice(tool, args);
            expect(isError, `${tool.name} accepted $hidden: ${text}`).to.equal(
              true,
            );
            expect(project.files()).to.deep.equal(before);
            project.restore();
            mockups.clear();
          },
        ),
        { seed: SEED, numRuns: HIDDEN_RUNS },
      );
      expect(
        sent > 0,
        `${tool.name} ${sent > 0 ? "takes" : "takes no"} free-form values, which the list of tools that take none says otherwise`,
      ).to.equal(!TAKES_NO_FREE_FORM_VALUE.includes(tool.name));
    });
  }
});
