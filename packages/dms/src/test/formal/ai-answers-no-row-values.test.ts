import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import fc from "fast-check";
import { z } from "zod";
import { DATA_ROW_CAP } from "../../mcp/data";
import { MCP_TOOLS } from "../../mcp/tools";
import { redactVerifyReport } from "../../mcp/page-verify";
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
  type McpMember,
  MEMBER_ROW_VALUES,
  MEMBER_SALES_ROWS,
  type MemberSales,
  memberSales,
} from "./helpers/member-sales";
import { argumentsOf, type GeneratorOptions } from "./helpers/schema-arbitrary";
import { verifyReports } from "./helpers/verify-reports";

const SEED = 1065;
const READ_RUNS = 12;
const WRITE_RUNS = 6;
const HIDDEN_RUNS = 30;
const SESSION = "formal-row-values";
const COLUMNS = ["id", "status", "currency", "total", "placed_at"];

/** The tools whose answer is made outside the registry's `call`, and the answer function the test drives for each. */
const DRIVEN_APART: readonly string[] = ["page_verify"];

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
  "builder_map_resources",
  "builder_set_connection_access",
  "builder_set_theme",
  "builder_create_theme_layer",
  "mockup_resolve_annotation",
  "mockup_from_page",
  "mockup_apply_to_page",
  "mockup_export_pdf",
  "mockup_install_modules",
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

const DATA_TOOLS = MCP_TOOLS.filter(({ effect }) => effect === "data");
const PLAIN_SCRIPTS = [
  "return datasets;",
  "return sales.map((row) => row.amount);",
  "return Object.keys(sales[0] ?? {});",
];

/** Whether a tool acts as a member: a `data` tool, called with the seeded one. */
function asMember(tool: (typeof MCP_TOOLS)[number]): McpMember | undefined {
  return tool.effect === "data" ? sales.member : undefined;
}

/** The arguments a `data` tool takes, grounded in the member's sales table. */
function dataOptions(): GeneratorOptions {
  return {
    echoHidden: false,
    fallback: ["sales", "orders", "label", "amount"],
    grounding: [
      [/^page$/, [sales.page]],
      [/^table$/, [sales.table]],
      [/^name$/, ["sales", "orders"]],
      [/field/, ["label", "amount", "_id"]],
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
  await fc.assert(
    fc.asyncProperty(
      argumentsOf(tool.inputSchema, dataOptions()),
      async (args) => {
        const { text, isError } = await callTwice(tool, args);
        if (isError) return;
        const { rows } = RowsSchema.parse(JSON.parse(text));
        expect(rows.length, text).to.be.at.most(DATA_ROW_CAP);
      },
    ),
    { seed: SEED, numRuns: READ_RUNS },
  );
}

/** An answer a tool's own argument check gave: the arguments never reached its work. */
const SCHEMA_ISSUE =
  /^(?:\(arguments\)|[\w.[\]-]+): (?:Required|Expected|Invalid|String must|Number must|Array must|Unrecognized|must hold)/;

function reachedItsWork(text: string): boolean {
  return !text.split("\n").every((line) => SCHEMA_ISSUE.test(line));
}

/** Calls a `data` tool as the member whose workspace hides `amount`, and answers its text. */
async function callHiding(name: string, args: JsonValue): Promise<string> {
  const tool = DATA_TOOLS.find((candidate) => candidate.name === name);
  const answer = await tool?.call(args, SESSION, undefined, hiding.member);
  const text = answer?.content.map((block) => block.text).join("\n") ?? "";
  expect(answer?.isError, `${name}: ${text}`).to.not.equal(true);
  return text;
}

/**
 * Reads the hidden `amount` the plainest way each tool allows: the table
 * described and read, the rows loaded, and scripts returning the dataset,
 * its amounts and its fields. Every call must answer, without an amount.
 */
async function expectHiddenFieldNeverAnswered(): Promise<void> {
  const where = { page: hiding.page, table: hiding.table };
  const texts = [
    await callHiding("data_describe_page", { page: hiding.page }),
    await callHiding("data_read_rows", where),
    await callHiding("data_load", { name: "sales", ...where }),
  ];
  for (const code of PLAIN_SCRIPTS) {
    texts.push(await callHiding("data_compute", { code }));
  }
  expect(texts[0], "amount is not marked redacted").to.include(
    '"redacted":true',
  );
  for (const text of texts) {
    expectNoRowValue("a data tool", text, MEMBER_AMOUNT_VALUES);
  }
  for (const tool of DATA_TOOLS) {
    await fc.assert(
      fc.asyncProperty(
        argumentsOf(tool.inputSchema, dataOptions()),
        async (args) => {
          const answer = await tool.call(
            args,
            SESSION,
            undefined,
            hiding.member,
          );
          const text = answer.content.map((block) => block.text).join("\n");
          expectNoRowValue(tool.name, text, MEMBER_AMOUNT_VALUES);
        },
      ),
      { seed: SEED, numRuns: READ_RUNS },
    );
  }
}

describe("[formal] the MCP tools answer the shape of a connected database, never its values: for the arguments drawn from their schemas, no answer holds a canary of `erp.orders` or, for the `data` tools called as a member, of that member's rows, and every tool that writes refuses `{ $hidden }` sent back and writes nothing. `data_read_rows` and `data_compute` exist to answer a member the rows or the result they asked for, so the property leaves them out, and `data_read_rows` answers at most `DATA_ROW_CAP` rows a call instead", function () {
  this.timeout(0);

  useWorkspace();
  const mockups = useMockupEngine();

  before(async () => {
    project = await mapOrders();
    sales = await memberSales();
    hiding = await memberSales(["amount"]);
  });

  after(() => {
    project.destroy();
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
        },
      );
      expect(
        reached,
        `no generated call of ${tool.name} passed its argument check`,
      ).to.be.greaterThan(0);
    });
  }

  it(
    "every data tool answers no value of a field the member's workspace hides from AI, the rows and results it exists to answer included",
    expectHiddenFieldNeverAnswered,
  );

  it(
    `data_read_rows answers a member at most ${DATA_ROW_CAP} rows a call for the arguments it accepts`,
    readRowsStaysUnderCap,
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
