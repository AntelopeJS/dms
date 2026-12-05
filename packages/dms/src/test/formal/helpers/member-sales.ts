import { expect } from "chai";
import { z } from "zod";
import { saveAiExclusion } from "../../../db/models/aiExclusions.model";
import { verifyMemberToken } from "../../../implementations/dms-auth/services";
import { DATA_ROW_CAP } from "../../../mcp/data";
import type { McpTool } from "../../../mcp/tool";
import { MCP_TOOLS } from "../../../mcp/tools";
import {
  addSales,
  freshTenantId,
  memberTokenOf,
  newMember,
  SALES_PAGE,
  SALES_ROUTE,
} from "../../helpers/data-tools";
import { getBaseUrl } from "../../helpers/http";

/** The member a `data` tool acts as, as its `call` takes it. */
export type McpMember = NonNullable<Parameters<McpTool["call"]>[3]>;

/** More rows than one data_read_rows call answers, so its cap binds. */
export const MEMBER_SALES_ROWS = DATA_ROW_CAP + 5;
const LABEL_PREFIX = "zq_sale_";
const AMOUNT_BASE = 7300.25;
const COST_BASE = 913.75;

const SALES = Array.from({ length: MEMBER_SALES_ROWS }, (_, index) => ({
  label: `${LABEL_PREFIX}${String(index).padStart(2, "0")}`,
  amount: AMOUNT_BASE + index,
  costPrice: COST_BASE + index,
}));

/** The canaries of the member's sales rows, as an answer would print them. */
export const MEMBER_ROW_VALUES: readonly string[] = SALES.flatMap((sale) => [
  sale.label,
  String(sale.amount),
  String(sale.costPrice),
]);

/** The canaries of the sales' `amount` field, which a workspace may hide from AI. */
export const MEMBER_AMOUNT_VALUES: readonly string[] = SALES.map((sale) =>
  String(sale.amount),
);

const PagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TablesSchema = z.object({
  tables: z.array(z.object({ id: z.string() })),
});

/** A member of a fresh workspace whose sales rows hold canaries, and where those rows are. */
export interface MemberSales {
  member: McpMember;
  page: string;
  table: string;
}

async function answerOf<T>(
  name: string,
  args: { [key: string]: string },
  member: McpMember,
  schema: z.ZodType<T>,
): Promise<T> {
  const tool = MCP_TOOLS.find((candidate) => candidate.name === name);
  const answer = await tool?.call(
    args,
    "formal-member-sales",
    undefined,
    member,
  );
  const text = answer?.content.map((block) => block.text).join("\n") ?? "";
  expect(answer?.isError, `${name}: ${text}`).to.not.equal(true);
  return schema.parse(JSON.parse(text));
}

/**
 * Seeds a workspace owner with {@link MEMBER_SALES_ROWS} sales, the workspace
 * hiding the `hidden` fields of the sales from AI, and finds the sales table
 * as the data tools name it.
 */
export async function memberSales(
  hidden: readonly string[] = [],
): Promise<MemberSales> {
  const owner = await newMember(freshTenantId("formal"), "owner");
  await addSales(owner, SALES);
  await saveAiExclusion(owner.tenantId, SALES_ROUTE, hidden);
  const member: McpMember = {
    ...(await verifyMemberToken(await memberTokenOf(owner))),
    origin: new URL(getBaseUrl()).origin,
  };
  const { pages } = await answerOf("data_list_pages", {}, member, PagesSchema);
  const page = pages.find((candidate) => candidate.path.includes(SALES_PAGE));
  expect(page, "the sales page is not listed").to.not.equal(undefined);
  const path = page?.path ?? "";
  const { tables } = await answerOf(
    "data_describe_page",
    { page: path },
    member,
    TablesSchema,
  );
  expect(tables).to.have.length(1);
  return { member, page: path, table: tables[0]?.id ?? "" };
}
