import { expect } from "chai";
import { z } from "zod";
import { getAuthConfig } from "../../config";
import { MEMBER_CALL_BURST } from "../../mcp/data";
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
  SALES_PAGE,
} from "../helpers/data-tools";
import {
  approveAs,
  authorizationQuery,
  connectAgent,
  consentRequestOf,
  CONSENT_ROUTE,
  type IssuedTokens,
  MY_CONNECTIONS,
  OAUTH_REGISTER,
  OAUTH_REVOKE,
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
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_CREATED = 201;
const HTTP_TOO_MANY_REQUESTS = 429;
const REGISTRATION_BURST = 60;
const LIST = { jsonrpc: "2.0" as const, id: 1, method: "tools/list" };

const ResourceMetadataSchema = z.object({
  resource: z.string(),
  authorization_servers: z.array(z.string()).min(1),
  scopes_supported: z.array(z.string()),
});
const ServerMetadataSchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  registration_endpoint: z.string(),
  revocation_endpoint: z.string(),
  code_challenge_methods_supported: z.array(z.string()),
  scopes_supported: z.array(z.string()),
  grant_types_supported: z.array(z.string()),
  authorization_response_iss_parameter_supported: z.literal(true),
  client_id_metadata_document_supported: z.literal(true),
});
const ConnectionsSchema = z.object({
  results: z.array(
    z.object({ _id: z.string(), clientName: z.string(), scope: z.string() }),
  ),
});
const PagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});

function pathOf(url: string): string {
  const parsed = new URL(url);
  return `${parsed.pathname}${parsed.search}`;
}

async function myConnections(person: Person) {
  const listed = await clientOf(person).get(MY_CONNECTIONS);
  expect(listed.status, JSON.stringify(listed.data)).to.equal(HTTP_OK);
  return ConnectionsSchema.parse(listed.data).results;
}

/** Discovery as an MCP client walks it: the 401 challenge, the resource metadata, the server metadata. */
async function discover(): Promise<{ resource: string; issuer: string }> {
  const challenged = await mcpPost(undefined, LIST);
  expect(challenged.status).to.equal(HTTP_UNAUTHORIZED);
  const header = z.string().parse(challenged.headers["www-authenticate"]);
  expect(header).to.match(/^Bearer /);
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1] ?? "";
  const resource = ResourceMetadataSchema.parse(
    (await createClient().get(pathOf(metadataUrl))).data,
  );
  expect(new URL(resource.resource).pathname).to.equal("/dms/mcp");
  expect(resource.scopes_supported).to.deep.equal(["read"]);
  const [issuer = ""] = resource.authorization_servers;
  const server = ServerMetadataSchema.parse(
    (await createClient().get("/.well-known/oauth-authorization-server")).data,
  );
  expect(server.issuer).to.equal(issuer);
  expect(server.code_challenge_methods_supported).to.deep.equal(["S256"]);
  expect(server.scopes_supported).to.deep.equal(["read", "write"]);
  return { resource: resource.resource, issuer };
}

/** Registration, the consent page's request, the member's approval and the code exchange. */
async function consentAndExchange(
  reader: Person,
  discovered: { resource: string; issuer: string },
): Promise<{ clientId: string; tokens: IssuedTokens }> {
  const clientId = await registerAgent("Claude Code (dms)");
  const { verifier, challenge } = pkcePair();
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, challenge, { resource: discovered.resource }),
  );
  const shown = await clientOf(reader).get(
    `${CONSENT_ROUTE}/requests/${requestId}`,
  );
  expect(shown.data).to.deep.include({
    clientName: "Claude Code (dms)",
    verified: false,
    redirectHost: "127.0.0.1:43123",
    requestedScope: "read",
  });
  expect(shown.data).to.not.have.property("clientIdHost");
  const approved = await approveAs(reader, requestId, {
    tenantId: reader.tenantId,
    scope: "read",
  });
  const params = responseParams(approved.data);
  expect(params.get("state")).to.equal("state-1");
  expect(params.get("iss")).to.equal(discovered.issuer);
  const exchanged = await tokenRequest({
    grant_type: "authorization_code",
    code: params.get("code") ?? "",
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
    resource: discovered.resource,
  });
  expect(exchanged.status, JSON.stringify(exchanged.data)).to.equal(HTTP_OK);
  expect(exchanged.headers["cache-control"]).to.equal("no-store");
  const tokens = parseTokens(exchanged.data);
  expect(tokens.scope).to.equal("read");
  return { clientId, tokens };
}

async function expectDataCall(accessToken: string): Promise<void> {
  const pages = await callTool(accessToken, "data_list_pages");
  expect(pages.isError, pages.text).to.equal(false);
  const paths = PagesSchema.parse(pages.body).pages.map(({ path }) => path);
  expect(paths.some((path) => path.includes(SALES_PAGE))).to.equal(true);
}

/** A refresh that rotates, then a revoke from Settings that turns both tokens away. */
async function refreshThenRevoke(
  reader: Person,
  first: { clientId: string; tokens: IssuedTokens },
  connectionId: string,
): Promise<void> {
  const refreshed = await refreshTokens(
    first.clientId,
    first.tokens.refresh_token,
  );
  expect(refreshed.status, JSON.stringify(refreshed.data)).to.equal(HTTP_OK);
  const second = parseTokens(refreshed.data);
  expect(second.refresh_token).to.not.equal(first.tokens.refresh_token);
  expect((await mcpPost(second.access_token, LIST)).status).to.equal(HTTP_OK);
  const revoked = await clientOf(reader).delete(
    `${MY_CONNECTIONS}/${connectionId}`,
  );
  expect(revoked.status, JSON.stringify(revoked.data)).to.equal(HTTP_OK);
  const refused = await mcpPost(second.access_token, LIST);
  expect(refused.status).to.equal(HTTP_UNAUTHORIZED);
  expect(refused.headers["www-authenticate"]).to.match(/error="invalid_token"/);
  const dead = await refreshTokens(first.clientId, second.refresh_token);
  expect(dead.status).to.equal(HTTP_BAD_REQUEST);
  expect(await myConnections(reader)).to.deep.equal([]);
}

const registerFrom = (address: string) =>
  createClient().post(
    OAUTH_REGISTER,
    { client_name: "Agent", redirect_uris: [REDIRECT_URI] },
    { headers: { "x-forwarded-for": address } },
  );

describe("[integration] an agent connects to /dms/mcp through OAuth", function () {
  this.timeout(60_000);
  let reader: Person;

  before(async () => {
    await resetDatabase();
    const tenantId = freshTenantId("agent-flow");
    const owner = await newMember(tenantId, "owner");
    await addSales(owner, [{ label: "A-north", amount: 120, costPrice: 70 }]);
    reader = await newMember(tenantId, readerOf(SALES_PAGE));
  });

  it("walks discovery, registration, consent, the token, a data call, a refresh and a revoke to a 401 (fails if any step of the MCP authorization flow is missing, the resource metadata makes a plain sign-in ask for write, or the consent request of a registered client carries a clientIdHost)", async () => {
    const discovered = await discover();
    const first = await consentAndExchange(reader, discovered);
    await expectDataCall(first.tokens.access_token);
    const [listed] = await myConnections(reader);
    expect(listed).to.deep.include({
      clientName: "Claude Code (dms)",
      scope: "read",
    });
    await refreshThenRevoke(reader, first, listed?._id ?? "");
  });

  it("revokes the whole connection when a replaced refresh token comes back (fails if refresh tokens do not rotate or a replay is not caught)", async () => {
    const { clientId, tokens } = await connectAgent(reader);
    const rotated = parseTokens(
      (await refreshTokens(clientId, tokens.refresh_token)).data,
    );
    const replay = await refreshTokens(clientId, tokens.refresh_token);
    expect(replay.status).to.equal(HTTP_BAD_REQUEST);
    expect(replay.data).to.deep.include({ error: "invalid_grant" });
    expect((await mcpPost(rotated.access_token, LIST)).status).to.equal(
      HTTP_UNAUTHORIZED,
    );
    expect(
      (await refreshTokens(clientId, rotated.refresh_token)).status,
    ).to.equal(HTTP_BAD_REQUEST);
  });

  it("revokes the connection when a refresh token replaced several rotations ago comes back (fails if only the last replaced one is recognized)", async () => {
    const { clientId, tokens } = await connectAgent(reader);
    let current = tokens;
    for (let rotation = 0; rotation < 3; rotation++)
      current = parseTokens(
        (await refreshTokens(clientId, current.refresh_token)).data,
      );
    await refreshTokens(clientId, tokens.refresh_token);
    const { status } = await mcpPost(current.access_token, LIST);
    expect(status).to.equal(HTTP_UNAUTHORIZED);
  });

  it("revokes the connection through the revocation endpoint, and only for the client that holds it (fails if RFC 7009 revocation ignores the refresh token or the client)", async () => {
    const { clientId, tokens } = await connectAgent(reader);
    const stranger = await registerAgent("Someone else");
    await createClient().post(
      OAUTH_REVOKE,
      new URLSearchParams({ token: tokens.refresh_token, client_id: stranger }),
    );
    expect((await mcpPost(tokens.access_token, LIST)).status).to.equal(HTTP_OK);
    const answer = await createClient().post(
      OAUTH_REVOKE,
      new URLSearchParams({ token: tokens.refresh_token, client_id: clientId }),
    );
    expect(answer.status).to.equal(HTTP_OK);
    expect((await mcpPost(tokens.access_token, LIST)).status).to.equal(
      HTTP_UNAUTHORIZED,
    );
  });

  it("counts calls per connection, so one agent past its budget leaves the member's other agent served (fails if the budget is shared per member)", async () => {
    const busy = await connectAgent(reader);
    const quiet = await connectAgent(reader);
    let status = HTTP_OK;
    for (
      let call = 0;
      call <= 2 * MEMBER_CALL_BURST && status === HTTP_OK;
      call++
    ) {
      status = (await mcpPost(busy.tokens.access_token, LIST)).status;
    }
    expect(status).to.equal(HTTP_TOO_MANY_REQUESTS);
    expect(await listedTools(quiet.tokens.access_token)).to.include(
      "data_list_pages",
    );
  });

  it("counts registrations per client address behind a trusted proxy, so agents behind the dashboard's server keep budgets of their own (fails if the proxy's socket address is the key)", async () => {
    const previous = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
    try {
      let status = HTTP_CREATED;
      for (
        let call = 0;
        call <= REGISTRATION_BURST && status === HTTP_CREATED;
        call++
      ) {
        status = (await registerFrom("203.0.113.1")).status;
      }
      expect(status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect((await registerFrom("203.0.113.2")).status).to.equal(HTTP_CREATED);
    } finally {
      getAuthConfig().trustedProxies = previous;
    }
  });

  it("counts the registrations of an IPv6 address with those of its /64 network, and no other's (fails if each address of a network has a budget)", async () => {
    const previous = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
    try {
      for (let call = 0; call < REGISTRATION_BURST; call++) {
        const { status } = await registerFrom("2001:db8:7:1::1");
        expect(status).to.equal(HTTP_CREATED);
      }
      expect((await registerFrom("2001:db8:7:1:ffff::2")).status).to.equal(
        HTTP_TOO_MANY_REQUESTS,
      );
      expect((await registerFrom("2001:db8:7:2::1")).status).to.equal(
        HTTP_CREATED,
      );
    } finally {
      getAuthConfig().trustedProxies = previous;
    }
  });
});
