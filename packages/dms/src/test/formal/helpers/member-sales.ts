import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import { expect } from "chai";
import { z } from "zod";
import { saveAiExclusion, saveWorkspaceAiDataSettings } from "../../../db";
import { verifyMemberToken } from "../../../implementations/dms-auth/services";
import { DATA_ROW_CAP } from "../../../mcp/data";
import type { McpTool } from "../../../mcp/tool";
import { MCP_TOOLS } from "../../../mcp/tools";
import {
  addSales,
  addVault,
  freshTenantId,
  memberTokenOf,
  newMember,
  type Person,
  SALES_PAGE,
  SALES_ROUTE,
  STRONGBOX_PAGE,
  VAULT_PAGE,
} from "../../helpers/data-tools";
import { getBaseUrl } from "../../helpers/http";

/** The member a `data` tool acts as, as its `call` takes it. */
export type McpMember = NonNullable<Parameters<McpTool["call"]>[3]>;

/** More rows than one data_read_rows call answers, so its cap binds. */
export const MEMBER_SALES_ROWS = DATA_ROW_CAP + 5;
const VAULT_ROWS = 3;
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

/** How a seeded workspace differs from the plain one. */
export interface MemberSalesOptions {
  /** Whether the workspace is in strict mode: AI sees its data's structure and no value. */
  strict?: boolean;
  /** The scope of the member's token: `read-write` reaches the action tools. */
  scope?: MemberTokenScope;
}

/**
 * Seeds a workspace owner with {@link MEMBER_SALES_ROWS} sales, the workspace
 * hiding the `hidden` fields of the sales from AI, and finds the sales table
 * as the data tools name it.
 */
export async function memberSales(
  hidden: readonly string[] = [],
  { strict = false, scope = "read" }: MemberSalesOptions = {},
): Promise<MemberSales> {
  const owner = await newMember(freshTenantId("formal"), "owner");
  await addSales(owner, SALES);
  await saveAiExclusion(owner.tenantId, SALES_ROUTE, hidden);
  if (strict) await saveWorkspaceAiDataSettings(owner.tenantId, { strict });
  const member = await mcpMemberOf(owner, scope);
  return { member, ...(await tableOn(member, SALES_PAGE)) };
}

/** The owner as an MCP member of their workspace. */
async function mcpMemberOf(
  owner: Person,
  scope: MemberTokenScope = "read",
): Promise<McpMember> {
  return {
    ...(await verifyMemberToken(await memberTokenOf(owner, scope))),
    origin: new URL(getBaseUrl()).origin,
  };
}

/** Where the data tools name the one table of the page whose path holds `pageName`. */
async function tableOn(
  member: McpMember,
  pageName: string,
): Promise<{ page: string; table: string }> {
  const { pages } = await answerOf("data_list_pages", {}, member, PagesSchema);
  const page = pages.find((candidate) => candidate.path.includes(pageName));
  expect(page, `${pageName} is not listed`).to.not.equal(undefined);
  const path = page?.path ?? "";
  const { tables } = await answerOf(
    "data_describe_page",
    { page: path },
    member,
    TablesSchema,
  );
  expect(tables).to.have.length(1);
  return { page: path, table: tables[0]?.id ?? "" };
}

/** One table view over the vault entries, as a member's data tools name it. */
export interface VaultTable {
  page: string;
  table: string;
  /** The name a `data_load` of the table gives its dataset. */
  dataset: string;
}

/** A member of a fresh workspace that hides nothing from AI, and the vault entries' table views. */
export interface MemberVault {
  member: McpMember;
  tables: VaultTable[];
}

const VAULT = Array.from({ length: VAULT_ROWS }, (_, index) => ({
  label: `zq_vault_${String(index).padStart(2, "0")}`,
  code: `zq_vault_code_${String(index).padStart(2, "0")}`,
}));

/** The canaries of the vault's `code` field, which its model declares hidden from AI. */
export const MEMBER_CODE_VALUES: readonly string[] = VAULT.map(
  (row) => row.code,
);

/**
 * Seeds a workspace owner, whose workspace hides nothing from AI, with
 * {@link VAULT_ROWS} vault entries, and finds the two table views over them.
 */
export async function memberVault(): Promise<MemberVault> {
  const owner = await newMember(freshTenantId("formal-vault"), "owner");
  await addVault(owner, VAULT);
  const member = await mcpMemberOf(owner);
  const views = [
    { name: VAULT_PAGE, dataset: "vault" },
    { name: STRONGBOX_PAGE, dataset: "strongbox" },
  ];
  const tables: VaultTable[] = [];
  for (const { name, dataset } of views) {
    tables.push({ ...(await tableOn(member, name)), dataset });
  }
  return { member, tables };
}
