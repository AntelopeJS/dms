import {
  Context,
  Controller,
  Get,
  Parameter,
  type QueryValue,
  type RequestContext,
} from "@antelopejs/interface-api";
import {
  issueMemberToken,
  revokeMemberToken,
} from "@antelopejs/interface-dms/auth";
import type { User } from "@antelopejs/interface-dms/auth/db";
import type { KeyValueListItem } from "@antelopejs/interface-dms/base/key-value-list";
import { AuthUserWithPermission } from "@antelopejs/interface-dms/guards";
import { getRequestTenantId } from "@antelopejs/interface-dms/request-tenant";
import { z } from "zod";
import { queryText } from "../../query-text";
import { AI_BLOCKS_PAGE_ID, ANALYST_ROUTE, PageAiBlocks } from "./page";

const TOKEN_TTL_MS = 60_000;
const PERIOD_KEYS = [
  "from",
  "to",
  "compareFrom",
  "compareTo",
  "preset",
  "comparison",
];

const ClaimsSchema = z.object({ sessionId: z.string() });
const ToolAnswerSchema = z.object({
  result: z.object({
    content: z.array(z.object({ text: z.string() })),
  }),
});
const PagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TablesSchema = z.object({
  tables: z.array(
    z.object({
      id: z.string(),
      followsPeriod: z.boolean().optional(),
      figures: z.object({ unit: z.string().optional() }).optional(),
      columns: z.array(z.object({ field: z.string(), header: z.string() })),
    }),
  ),
});
const CellSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.number()),
]);
const RowSchema = z
  .record(z.string(), CellSchema)
  .transform((row) => new Map(Object.entries(row)));
const RowsSchema = z.object({ rows: z.array(RowSchema) });
const RefusalSchema = z.object({
  error: z.object({ error: z.string(), detail: z.string().optional() }),
});

type Described = z.infer<typeof TablesSchema>["tables"][number];
type Row = z.infer<typeof RowSchema>;
type Period = Record<string, string>;

interface ToolArguments {
  page?: string;
  table?: string;
  period?: Period;
}

type CallTool = <T>(
  name: string,
  args: ToolArguments,
  answer: z.ZodType<T>,
) => Promise<T>;

/** The sign-in session of the caller, whose access token the route's guard has verified. */
function sessionIdOf(ctx: RequestContext): string {
  const [, payload = ""] =
    ctx.rawRequest.headers.authorization?.split(".") ?? [];
  return ClaimsSchema.parse(
    JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
  ).sessionId;
}

function toolsOf(ctx: RequestContext, token: string): CallTool {
  const url = `http://127.0.0.1:${ctx.rawRequest.socket.localPort}/dms/mcp`;
  return async (name, args, answer) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "mcp-session-id": AI_BLOCKS_PAGE_ID,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    const { result } = ToolAnswerSchema.parse(await response.json());
    return answer.parse(JSON.parse(result.content[0]?.text ?? "{}"));
  };
}

function periodOf(ctx: RequestContext): Period {
  const sent = [...ctx.url.searchParams];
  return Object.fromEntries(sent.filter(([key]) => PERIOD_KEYS.includes(key)));
}

function linesOf(
  row: Row,
  { columns, figures }: Described,
): KeyValueListItem[] {
  const names = columns.flatMap(({ field }) => {
    const text = z.string().safeParse(row.get(field)).data;
    return text === undefined ? [] : [text];
  });
  return columns.flatMap(({ field, header }): KeyValueListItem[] => {
    const value = z.number().safeParse(row.get(field)).data;
    if (value === undefined) return [];
    const isCompared = row.get("isComparison") === true;
    const label = [...names, ...(isCompared ? ["compared"] : [])].join(" · ");
    const isAmount = figures?.unit === "minor" && field !== "delta";
    const line = { label: label === "" ? header : label };
    return isAmount
      ? [{ ...line, value, type: "money", detail: `answered as ${value}` }]
      : [{ ...line, value: String(value), type: "mono" }];
  });
}

async function readingOf(
  callTool: CallTool,
  block: string,
  period: Period,
): Promise<KeyValueListItem[]> {
  const { pages } = await callTool("data_list_pages", {}, PagesSchema);
  const page = pages.find(({ path }) => path.endsWith(AI_BLOCKS_PAGE_ID))?.path;
  const { tables } = await callTool(
    "data_describe_page",
    { page },
    TablesSchema,
  );
  const table = tables.find(({ id }) => id.endsWith(`.${block}`));
  if (table === undefined) return [{ label: "Not on the page", value: block }];
  const answer = await callTool(
    "data_read_rows",
    { page, table: table.id, ...(table.followsPeriod && { period }) },
    z.union([RowsSchema, RefusalSchema]),
  );
  if ("rows" in answer)
    return answer.rows.flatMap((row) => linesOf(row, table));
  const { error, detail } = answer.error;
  return [
    { label: "Refused", value: error, type: "status", tone: "error" },
    { label: "Told to the analyst", value: detail ?? "" },
  ];
}

export class AiAnalystController extends Controller(ANALYST_ROUTE) {
  @AuthUserWithPermission(PageAiBlocks)
  declare user: User;

  @Get("/")
  async reading(
    @Context() ctx: RequestContext,
    @Parameter("block", "query") block: QueryValue,
  ): Promise<{ items: KeyValueListItem[] }> {
    const { token } = await issueMemberToken({
      userId: this.user._id,
      tenantId: getRequestTenantId(ctx),
      scope: "read",
      ttlMs: TOKEN_TTL_MS,
      sessionId: sessionIdOf(ctx),
    });
    try {
      const items = await readingOf(
        toolsOf(ctx, token),
        queryText(block) ?? "",
        periodOf(ctx),
      );
      return { items };
    } finally {
      await revokeMemberToken(token);
    }
  }
}
