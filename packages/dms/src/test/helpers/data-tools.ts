import { randomUUID } from "node:crypto";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { AI_READ_PERMISSION_ID } from "@antelopejs/interface-dms/ai";
import type { MemberTokenScope } from "@antelopejs/interface-dms/auth";
import type { JsonValue } from "@antelopejs/interface-dms/json";
import { UserModel } from "@antelopejs/interface-dms/auth/db";
import { RoleModel } from "@antelopejs/interface-dms/db";
import { applyTenantOwnership } from "@antelopejs/interface-dms/tenant-ownership";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { issueMemberToken } from "../../implementations/dms-auth/services";
import {
  FilingModel,
  RegistryDossierModel,
  RegistryVaultModel,
} from "../sales-host";
import { authorizedClient, parseAuthBody, registerUser } from "./auth";
import { createClient } from "./http";

export const MCP_ROUTE = "/dms/mcp";
export const SALES_PAGE = "data-tools-test-sales";
export const LEDGER_PAGE = "data-tools-test-ledger";
export const FEED_PAGE = "data-tools-test-feed";
export const SALES_ROUTE = "/api/data-tools-test/sales";
export const LEDGER_ROUTE = "/api/data-tools-test/ledger";
export const FEED_REQUESTS = "/api/data-tools-test/feed/requests";
export const CUSTOMERS_PAGE = "data-tools-test-customers";
export const CUSTOMERS_ROUTE = "/api/data-tools-test/customers";
/** Where a workspace sets the fields it hides from AI. */
export const AI_EXCLUSIONS_ROUTE =
  "/dms/pages/settings/workspace/ai-exclusions";
export const SALES_A = [
  { label: "A-north", amount: 120, costPrice: 70 },
  { label: "A-south", amount: 80, costPrice: 50 },
];
export const SALES_B = [{ label: "B-east", amount: 999, costPrice: 1 }];
export const LEDGER_ACTIVE = ["L-open", "L-paid"];
export const LEDGER_ARCHIVED = ["L-old"];

const MEMBER_TOKEN_TTL_MS = 15 * 60 * 1000;
const HTTP_OK = 200;
const JWT_PAYLOAD_INDEX = 1;

const ClaimsSchema = z.object({ id: z.string(), sessionId: z.string() });
const ListedSchema = z.object({
  results: z.array(z.object({ _id: z.string(), label: z.string() })),
});

/** A signed-in member of one tenant: their access and refresh tokens, and who they are. */
export interface Person {
  accessToken: string;
  refreshToken: string;
  userId: string;
  tenantId: string;
}

/** The claims of an access token this DMS signed, read without verifying it. */
export function claimsOf(accessToken: string): z.infer<typeof ClaimsSchema> {
  const payload = accessToken.split(".")[JWT_PAYLOAD_INDEX] ?? "";
  return ClaimsSchema.parse(
    JSON.parse(Buffer.from(payload, "base64url").toString("utf8")),
  );
}

/** A member token for the person, bound to their sign-in session. */
export async function memberTokenOf(
  person: Person,
  scope: MemberTokenScope = "read",
  ttlMs: number = MEMBER_TOKEN_TTL_MS,
): Promise<string> {
  const { token } = await issueMemberToken({
    userId: person.userId,
    tenantId: person.tenantId,
    scope,
    ttlMs,
    sessionId: claimsOf(person.accessToken).sessionId,
  });
  return token;
}

const ToolAnswerSchema = z.object({
  result: z.object({
    content: z.tuple([z.object({ text: z.string() })]),
    isError: z.boolean().optional(),
  }),
});

/** One tool call's answer: its JSON body and text, and whether it is an error. */
export interface ToolAnswer {
  isError: boolean;
  text: string;
  body: unknown;
}

/** A JSON-RPC message a test sends to `/dms/mcp`. */
export interface McpMessage {
  jsonrpc: "2.0";
  id?: number;
  method: string;
  params?: { [key: string]: JsonValue };
}

/** Sends one JSON-RPC message, or a batch of them, to `/dms/mcp` with the bearer given. */
export function mcpPost(
  bearer: string | undefined,
  message: McpMessage | McpMessage[],
  headers: Record<string, string> = {},
) {
  const sent = { ...headers };
  if (bearer !== undefined) sent.authorization = `Bearer ${bearer}`;
  return createClient().post(MCP_ROUTE, message, { headers: sent });
}

/** Calls one tool on `/dms/mcp` and reads its answer. */
export async function callTool(
  bearer: string,
  name: string,
  args: { [key: string]: JsonValue } = {},
  sessionId = "data-tools-test",
): Promise<ToolAnswer> {
  const response = await mcpPost(
    bearer,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    { "mcp-session-id": sessionId },
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  const { result } = ToolAnswerSchema.parse(response.data);
  const [{ text }] = result.content;
  return { isError: result.isError === true, text, body: JSON.parse(text) };
}

const BlocksAnswerSchema = z.object({
  result: z.object({
    content: z.array(
      z.object({
        type: z.literal("text"),
        text: z.string(),
        annotations: z.object({ audience: z.array(z.string()) }).optional(),
      }),
    ),
    isError: z.boolean().optional(),
  }),
});

/** One text block of a tool's answer, with the audience its annotation names, if any. */
export interface AnswerBlock {
  text: string;
  audience?: string[];
}

/**
 * Calls one tool on `/dms/mcp` with `headers` added and reads every block of
 * its answer, for a tool that answers more than one.
 */
export async function callToolBlocks(
  bearer: string,
  name: string,
  args: { [key: string]: JsonValue } = {},
  headers: Record<string, string> = {},
  sessionId = "data-tools-test",
): Promise<{ isError: boolean; blocks: AnswerBlock[] }> {
  const response = await mcpPost(
    bearer,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    { "mcp-session-id": sessionId, ...headers },
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  const { result } = BlocksAnswerSchema.parse(response.data);
  return {
    isError: result.isError === true,
    blocks: result.content.map(({ text, annotations }) =>
      annotations === undefined
        ? { text }
        : { text, audience: annotations.audience },
    ),
  };
}

/** The tool names `tools/list` hands the bearer. */
export async function listedTools(
  bearer: string,
  headers: Record<string, string> = {},
): Promise<string[]> {
  const response = await mcpPost(
    bearer,
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    headers,
  );
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
  return z
    .object({
      result: z.object({ tools: z.array(z.object({ name: z.string() })) }),
    })
    .parse(response.data)
    .result.tools.map(({ name }) => name);
}

/**
 * What a test member holds in a workspace: a role with these permissions, or
 * its ownership. An `owner` is the platform owner too, who holds every
 * permission; a `workspace-owner` owns the workspace and holds no role.
 */
export type Standing = string[] | "owner" | "workspace-owner";

/** What a role member of a test workspace holds besides `permissions`. */
export interface MemberOptions {
  /** Whether the role holds "Read through an AI agent", which a role made after start lacks. Defaults to `true`. */
  aiRead?: boolean;
}

/** The person's session switched to `tenantId`, where they hold `permissions` or own the tenant. */
async function memberIn(
  user: { userId: string; refreshToken: string },
  tenantId: string,
  permissions: Standing,
  { aiRead = true }: MemberOptions = {},
): Promise<Person> {
  const roleIds = Array.isArray(permissions)
    ? await GetModel(RoleModel, tenantId).insert({
        name: `data tools ${randomUUID()}`,
        permissions: aiRead
          ? [...new Set([...permissions, AI_READ_PERMISSION_ID])]
          : permissions,
      })
    : [];
  await applyTenantOwnership(GetModel(UserModel), user.userId, tenantId, {
    roleIds,
    isTenantOwner: !Array.isArray(permissions),
  });
  const switched = await createClient().post("/api/auth/switch-tenant", {
    refreshToken: user.refreshToken,
    tenantId,
  });
  expect(switched.status, JSON.stringify(switched.data)).to.equal(HTTP_OK);
  const session = parseAuthBody(switched);
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    userId: user.userId,
    tenantId,
  };
}

/** A new user, signed in, switched to `tenantId` with `permissions`: see {@link Standing}. */
export async function newMember(
  tenantId: string,
  permissions: Standing,
  options?: MemberOptions,
): Promise<Person> {
  const user = await registerUser({ owner: permissions === "owner" });
  return memberIn(user, tenantId, permissions, options);
}

/** The same user as `person`, switched to another tenant with `permissions`. */
export function sameUserIn(
  person: Person,
  tenantId: string,
  permissions: Standing,
  options?: MemberOptions,
): Promise<Person> {
  return memberIn(person, tenantId, permissions, options);
}

export function clientOf(person: Person): AxiosInstance {
  return authorizedClient(person.accessToken);
}

/** The list permissions of a page's table view, with their ancestors. */
export function readerOf(page: string): string[] {
  return [page, `${page}.content`, `${page}.content.list`];
}

export async function addSales(
  owner: Person,
  sales: typeof SALES_A,
): Promise<void> {
  for (const sale of sales) {
    const added = await clientOf(owner).post(`${SALES_ROUTE}/new`, sale);
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  }
}

/** One customer row of the customers table. */
export interface CustomerRow {
  name: string;
  email: string;
  city: string;
}

export async function addCustomers(
  owner: Person,
  customers: readonly CustomerRow[],
): Promise<void> {
  for (const customer of customers) {
    const added = await clientOf(owner).post(
      `${CUSTOMERS_ROUTE}/new`,
      customer,
    );
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  }
}

/** Sets, as `person`, the fields their workspace hides from AI on a route. */
export async function hideFromAi(
  person: Person,
  route: string,
  fields: readonly string[],
): Promise<number> {
  const saved = await clientOf(person).put(`${AI_EXCLUSIONS_ROUTE}/entries`, {
    route,
    fields,
  });
  return saved.status;
}

/** Adds the ledger's entries as the owner, then archives the archived ones. */
export async function addLedger(owner: Person): Promise<void> {
  const client = clientOf(owner);
  for (const label of [...LEDGER_ACTIVE, ...LEDGER_ARCHIVED]) {
    const added = await client.post(`${LEDGER_ROUTE}/new`, { label });
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  }
  const listed = ListedSchema.parse(
    (await client.get(`${LEDGER_ROUTE}/list?limit=100`)).data,
  );
  for (const row of listed.results) {
    if (!LEDGER_ARCHIVED.includes(row.label)) continue;
    const archived = await client.put(`${LEDGER_ROUTE}/archive?ids=${row._id}`);
    expect(archived.status, JSON.stringify(archived.data)).to.equal(HTTP_OK);
  }
}

/** A tenant id no earlier run used, so its tenant tables start empty. */
export function freshTenantId(name: string): string {
  return `data-tools-${name}-${randomUUID().slice(0, 8)}`;
}

/** The two table views over the vault model, whose `code` the model keeps from AI. */
export const VAULT_PAGE = "data-tools-test-vault";
export const STRONGBOX_PAGE = "data-tools-test-strongbox";
/** The table view whose column joins the vault's `code`. */
export const DOSSIERS_PAGE = "data-tools-test-dossiers";
/** The table view whose relation column resolves each dossier with the vault's `code`. */
export const FILINGS_PAGE = "data-tools-test-filings";
export const VAULT_ROUTE = "/api/data-tools-test/vault";
export const STRONGBOX_ROUTE = "/api/data-tools-test/strongbox";
export const DOSSIERS_ROUTE = "/api/data-tools-test/dossiers";
export const FILINGS_ROUTE = "/api/data-tools-test/filings";

/** One vault entry: its label, and the `code` its model keeps from AI. */
export interface VaultRow {
  label: string;
  code: string;
}

const VaultListSchema = z.object({
  results: z.array(z.object({ _id: z.string(), label: z.string() })),
});

export async function addVault(
  owner: Person,
  rows: readonly VaultRow[],
): Promise<void> {
  for (const row of rows) {
    const added = await clientOf(owner).post(`${VAULT_ROUTE}/new`, row);
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  }
}

/** Adds one dossier per vault entry, each pointing at its entry. */
export async function addDossiers(owner: Person): Promise<void> {
  const client = clientOf(owner);
  const listed = VaultListSchema.parse(
    (await client.get(`${VAULT_ROUTE}/list?limit=100`)).data,
  );
  for (const entry of listed.results) {
    const added = await client.post(`${DOSSIERS_ROUTE}/new`, {
      title: `dossier-${entry.label}`,
      vaultId: entry._id,
    });
    expect(added.status, JSON.stringify(added.data)).to.equal(HTTP_OK);
  }
}

/**
 * Adds each row to the registry vault, a registry dossier pointing at each
 * entry, and a filing relating to each dossier, all in the core schema.
 */
export async function addFilings(rows: readonly VaultRow[]): Promise<void> {
  for (const [n, row] of rows.entries()) {
    const [vaultId] = await GetModel(RegistryVaultModel).insert(row);
    const [dossierId] = await GetModel(RegistryDossierModel).insert({
      title: `registry-dossier-${n}`,
      vaultId,
    });
    await GetModel(FilingModel).insert({ title: `filing-${n}`, dossierId });
  }
}
