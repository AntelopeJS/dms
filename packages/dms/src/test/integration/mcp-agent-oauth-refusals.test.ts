import { GetModel } from "@antelopejs/interface-database-decorators";
import { RoleModel, TenantMemberModel } from "@antelopejs/interface-dms/db";
import { expect } from "chai";
import { z } from "zod";
import { resetDatabase } from "../helpers/db";
import {
  addSales,
  callTool,
  clientOf,
  freshTenantId,
  listedTools,
  mcpPost,
  newMember,
  type Person,
  readerOf,
  SALES_A,
  SALES_B,
  SALES_PAGE,
  sameUserIn,
} from "../helpers/data-tools";
import {
  approveAs,
  authorize,
  authorizationQuery,
  connectAgent,
  consentRequestOf,
  MY_CONNECTIONS,
  OAUTH_REGISTER,
  parseTokens,
  pkcePair,
  REDIRECT_URI,
  refreshTokens,
  registerAgent,
  responseParams,
  tokenRequest,
} from "../helpers/agent-oauth";
import { createClient } from "../helpers/http";

const HTTP_OK = 200;
const HTTP_FOUND = 302;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const WRITE = "mcp.act";
const LIST = { jsonrpc: "2.0" as const, id: 1, method: "tools/list" };

const PagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});
const TablesSchema = z.object({
  tables: z.array(z.object({ id: z.string() })),
});
const ComputedSchema = z.object({ result: z.array(z.string()) });

/** The refusal page of an authorization request: it moves the browser nowhere, and links to the client with the error. */
async function refusalLinkOf(query: Record<string, string>): Promise<URL> {
  const refused = await authorize(query);
  expect(refused.status).to.equal(HTTP_BAD_REQUEST);
  expect(refused.headers.location).to.equal(undefined);
  expect(refused.headers["content-type"]).to.include("text/html");
  const page = z.string().parse(refused.data);
  expect(page).to.not.match(/http-equiv|<script/i);
  const links = [...page.matchAll(/href="([^"]*)"/g)].map(([, href]) => href);
  expect(links).to.have.length(1);
  return new URL(
    String(links[0]).replace(/&#(\d+);/g, (_, code) =>
      String.fromCharCode(Number(code)),
    ),
  );
}

async function codeFor(person: Person, clientId: string, challenge: string) {
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, challenge),
  );
  const approved = await approveAs(person, requestId, {
    tenantId: person.tenantId,
    scope: "read",
  });
  return responseParams(approved.data).get("code") ?? "";
}

/** The labels of the sales the token's agent reads, through the data tools. */
async function salesSeenBy(token: string): Promise<string[]> {
  const pages = PagesSchema.parse(
    (await callTool(token, "data_list_pages")).body,
  ).pages;
  const page = pages.find(({ path }) => path.includes(SALES_PAGE))?.path ?? "";
  const described = await callTool(token, "data_describe_page", { page });
  const [table] = TablesSchema.parse(described.body).tables;
  const session = `cross-${token.slice(-6)}`;
  await callTool(
    token,
    "data_load",
    { name: "sales", page, table: table?.id ?? "" },
    session,
  );
  const computed = await callTool(
    token,
    "data_compute",
    { code: "return sales.map((sale) => sale.label).sort()" },
    session,
  );
  return ComputedSchema.parse(computed.body).result;
}

let tenantA: string;
let tenantB: string;
let reader: Person;

async function refusesWithoutPkce(): Promise<void> {
  const clientId = await registerAgent();
  const { verifier, challenge } = pkcePair();
  const missing = await refusalLinkOf(
    authorizationQuery(clientId, challenge, {
      code_challenge: undefined,
      state: 'a&b"><i>',
    }),
  );
  expect(missing.href).to.match(/^http:\/\/127\.0\.0\.1:43123\/callback\?/);
  expect(missing.searchParams.get("error")).to.equal("invalid_request");
  expect(missing.searchParams.get("state")).to.equal('a&b"><i>');
  expect(missing.searchParams.get("iss")).to.be.a("string");
  const plain = await refusalLinkOf(
    authorizationQuery(clientId, verifier, {
      code_challenge_method: "plain",
    }),
  );
  expect(plain.searchParams.get("error")).to.equal("invalid_request");

  const code = await codeFor(reader, clientId, challenge);
  const wrong = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: pkcePair().verifier,
  });
  expect(wrong.status).to.equal(HTTP_BAD_REQUEST);
  expect(wrong.data).to.deep.include({ error: "invalid_grant" });
}

async function neverRedirectsUnasked(): Promise<void> {
  const elsewhere = "https://elsewhere.example/landing";
  const clientId = await registerAgent("Any name", [elsewhere]);
  for (const wrong of [
    { response_type: "token" },
    { code_challenge: undefined },
    { code_challenge: "short" },
    { resource: "https://elsewhere.example/mcp" },
  ]) {
    const link = await refusalLinkOf(
      authorizationQuery(clientId, pkcePair().challenge, {
        redirect_uri: elsewhere,
        ...wrong,
      }),
    );
    expect(link.origin).to.equal("https://elsewhere.example");
    expect(link.searchParams.get("error")).to.be.a("string");
  }
}

async function refusesForeignRedirects(): Promise<void> {
  const clientId = await registerAgent();
  const { verifier, challenge } = pkcePair();
  const foreign = await authorize(
    authorizationQuery(clientId, challenge, {
      redirect_uri: "https://attacker.example/callback",
    }),
  );
  expect(foreign.status).to.equal(HTTP_BAD_REQUEST);
  expect(foreign.headers.location).to.equal(undefined);
  const otherPort = await authorize(
    authorizationQuery(clientId, challenge, {
      redirect_uri: "http://127.0.0.1:50999/callback",
    }),
  );
  expect(otherPort.status).to.equal(HTTP_FOUND);

  const code = await codeFor(reader, clientId, challenge);
  const exchanged = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: "http://127.0.0.1:43123/other",
    client_id: clientId,
    code_verifier: verifier,
  });
  expect(exchanged.data).to.deep.include({ error: "invalid_grant" });

  const unsafe = await createClient().post(OAUTH_REGISTER, {
    client_name: "Plain http",
    redirect_uris: ["http://agent.example/callback"],
  });
  expect(unsafe.data).to.deep.include({ error: "invalid_redirect_uri" });
}

async function issuesTheChosenScope(): Promise<void> {
  const writer = await newMember(tenantA, [...readerOf(SALES_PAGE), WRITE]);
  const { clientId, tokens } = await connectAgent(writer, "read", "read write");
  expect(tokens.scope).to.equal("read");
  const widened = parseTokens(
    (await refreshTokens(clientId, tokens.refresh_token, "read write")).data,
  );
  expect(widened.scope).to.equal("read");

  const requestId = await consentRequestOf(
    authorizationQuery(await registerAgent(), pkcePair().challenge, {
      scope: "read write",
    }),
  );
  const refused = await approveAs(reader, requestId, {
    tenantId: tenantA,
    scope: "read-write",
  });
  expect(refused.status).to.equal(HTTP_FORBIDDEN);
}

async function narrowsOneAccessToken(): Promise<void> {
  const writer = await newMember(tenantA, [...readerOf(SALES_PAGE), WRITE]);
  const { clientId, tokens } = await connectAgent(
    writer,
    "read-write",
    "read write",
  );
  const narrowed = parseTokens(
    (await refreshTokens(clientId, tokens.refresh_token, "read")).data,
  );
  expect(narrowed.scope).to.equal("read");
  const next = parseTokens(
    (await refreshTokens(clientId, narrowed.refresh_token)).data,
  );
  expect(next.scope).to.equal("read write");
}

async function dropsLostWriteToRead(): Promise<void> {
  const writer = await newMember(tenantA, [...readerOf(SALES_PAGE), WRITE]);
  const { clientId, tokens } = await connectAgent(
    writer,
    "read-write",
    "read write",
  );
  expect(tokens.scope).to.equal("read write");
  const member = await GetModel(TenantMemberModel, tenantA).getByUser(
    writer.userId,
  );
  const roles = GetModel(RoleModel, tenantA);
  for (const roleId of member?.roleIds ?? []) {
    await roles.update(roleId, { permissions: readerOf(SALES_PAGE) });
  }
  const refreshed = parseTokens(
    (await refreshTokens(clientId, tokens.refresh_token)).data,
  );
  expect(refreshed.scope).to.equal("read");
}

async function refusesRemovedMember(): Promise<void> {
  const leaver = await newMember(tenantA, readerOf(SALES_PAGE));
  const { clientId, tokens } = await connectAgent(leaver);
  expect((await mcpPost(tokens.access_token, LIST)).status).to.equal(HTTP_OK);
  const members = GetModel(TenantMemberModel, tenantA);
  const membership = await members.getByUser(leaver.userId);
  await members.delete(membership?._id ?? "");
  expect((await mcpPost(tokens.access_token, LIST)).status).to.equal(
    HTTP_UNAUTHORIZED,
  );
  const refused = await refreshTokens(clientId, tokens.refresh_token);
  expect(refused.data).to.deep.include({ error: "invalid_grant" });
}

async function keepsToItsWorkspace(): Promise<void> {
  const both = await sameUserIn(reader, tenantB, readerOf(SALES_PAGE));
  const { tokens } = await connectAgent(reader);
  expect(await salesSeenBy(tokens.access_token)).to.deep.equal(
    SALES_A.map(({ label }) => label).sort(),
  );
  const requestId = await consentRequestOf(
    authorizationQuery(await registerAgent(), pkcePair().challenge),
  );
  const outsider = await newMember(freshTenantId("agent-c"), "owner");
  const notMember = await approveAs(outsider, requestId, {
    tenantId: tenantA,
    scope: "read",
  });
  expect(notMember.status).to.equal(HTTP_FORBIDDEN);

  const ownerOfB = await newMember(tenantB, "owner");
  const listedInB = z
    .object({ results: z.array(z.object({ _id: z.string() })) })
    .parse((await clientOf(ownerOfB).get(MY_CONNECTIONS)).data);
  expect(listedInB.results).to.deep.equal([]);
  const mine = z
    .object({ results: z.array(z.object({ _id: z.string() })) })
    .parse((await clientOf(both).get(MY_CONNECTIONS)).data);
  const [connection] = mine.results;
  const crossRevoke = await clientOf(ownerOfB).delete(
    `${MY_CONNECTIONS}/${connection?._id ?? ""}`,
  );
  expect(crossRevoke.status).to.equal(HTTP_NOT_FOUND);
  expect(await listedTools(tokens.access_token)).to.include("data_load");
}

async function refusesReplayedCode(): Promise<void> {
  const clientId = await registerAgent();
  const { verifier, challenge } = pkcePair();
  const code = await codeFor(reader, clientId, challenge);
  const form = {
    grant_type: "authorization_code",
    code,
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  };
  const first = parseTokens((await tokenRequest(form)).data);
  const second = await tokenRequest(form);
  expect(second.data).to.deep.include({ error: "invalid_grant" });
  expect((await mcpPost(first.access_token, LIST)).status).to.equal(
    HTTP_UNAUTHORIZED,
  );
}

describe("[integration] /dms/mcp's OAuth refuses what it must", function () {
  this.timeout(60_000);

  before(async () => {
    await resetDatabase();
    tenantA = freshTenantId("agent-a");
    tenantB = freshTenantId("agent-b");
    await addSales(await newMember(tenantA, "owner"), SALES_A);
    await addSales(await newMember(tenantB, "owner"), SALES_B);
    reader = await newMember(tenantA, readerOf(SALES_PAGE));
  });

  it(
    "refuses an authorization without an S256 challenge, and a code with the wrong verifier (fails if PKCE is optional or plain is accepted)",
    refusesWithoutPkce,
  );

  it(
    "shows a refused request on a page that sends the browser to the client only by its link (fails if a client anyone registers makes the DMS redirect to its URI)",
    neverRedirectsUnasked,
  );

  it(
    "never redirects to a URI the client did not register, and refuses a code sent with another one (fails if redirect URIs are not matched exactly)",
    refusesForeignRedirects,
  );

  it(
    "issues the scope the member chose, below what the client asked, and never widens it on refresh (fails if the client's requested scope wins)",
    issuesTheChosenScope,
  );

  it(
    "narrows one access token to read, not the connection (fails when the scope a refresh asks for is stored)",
    narrowsOneAccessToken,
  );

  it(
    "drops a connection to read once its member loses the write permission (fails if refresh keeps the scope granted at consent)",
    dropsLostWriteToRead,
  );

  it(
    "refuses a removed member's connection on its next call and its next refresh (fails if membership is checked only at consent)",
    refusesRemovedMember,
  );

  it(
    "keeps a connection to the workspace it was approved for (fails if the token reaches the member's other workspace, or another workspace's owner can revoke it)",
    keepsToItsWorkspace,
  );

  it(
    "refuses a code exchanged twice and revokes what its first exchange issued (fails if a code can be replayed)",
    refusesReplayedCode,
  );
});
