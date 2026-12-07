import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { OAuthClientModel } from "../../db/models";
import {
  approveAs,
  authorizationQuery,
  authorize,
  consentRequestOf,
  CONSENT_ROUTE,
  parseTokens,
  pkcePair,
  REDIRECT_URI,
  refreshTokens,
  responseParams,
  tokenRequest,
} from "../helpers/agent-oauth";
import {
  callTool,
  clientOf,
  listedTools,
  type Person,
} from "../helpers/data-tools";
import {
  documentPath,
  expectClientAccepted,
  expectClientRefused,
  useDocumentServers,
  useReader,
} from "../helpers/metadata-document-fixtures";
import {
  clientDocument,
  respondWith,
  selfUrl,
} from "../helpers/metadata-document-server";
import { DOCUMENT_NOT_FETCHED } from "../../implementations/dms-auth/services";

const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_SERVER_ERROR = 500;
const PagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});

/** Authorization, the member's consent at read and the code exchange for the client `clientId`. */
async function connect(reader: Person, clientId: string) {
  const { verifier, challenge } = pkcePair();
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, challenge),
  );
  const consent = await clientOf(reader).get(
    `${CONSENT_ROUTE}/requests/${requestId}`,
  );
  const shown: unknown = consent.data;
  const approved = await approveAs(reader, requestId, {
    tenantId: reader.tenantId,
    scope: "read",
  });
  const exchanged = await tokenRequest({
    grant_type: "authorization_code",
    code: z.string().parse(responseParams(approved.data).get("code")),
    redirect_uri: REDIRECT_URI,
    client_id: clientId,
    code_verifier: verifier,
  });
  expect(exchanged.status, JSON.stringify(exchanged.data)).to.equal(HTTP_OK);
  return { shown, tokens: parseTokens(exchanged.data) };
}

describe("[integration] an agent identified by a metadata document connects to /dms/mcp", function () {
  this.timeout(60_000);
  const reader = useReader();
  const documents = useDocumentServers();

  it("walks authorization, consent, the token, a data call and a refresh with the document's URL as client_id (fails if a URL client_id is refused as unknown, the document's name is not shown unverified, or the token endpoints cannot find the stored client)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request)), {
        "Cache-Control": "max-age=3600",
      }),
    );
    const clientId = server.url(documentPath());
    const { shown, tokens } = await connect(reader(), clientId);
    expect(shown).to.deep.include({
      clientName: "Document Agent",
      verified: false,
      redirectHost: "127.0.0.1:43123",
    });
    const pages = await callTool(tokens.access_token, "data_list_pages");
    expect(pages.isError, pages.text).to.equal(false);
    expect(PagesSchema.parse(pages.body).pages.length).to.be.greaterThan(0);
    const refreshed = await refreshTokens(clientId, tokens.refresh_token);
    expect(refreshed.status, JSON.stringify(refreshed.data)).to.equal(HTTP_OK);
    expect(
      await listedTools(parseTokens(refreshed.data).access_token),
    ).to.include("data_list_pages");
  });

  it("shows the host of the document's client_id URL with its port next to the unverified name (fails if the consent request of a document client carries no clientIdHost, or the host without its port)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request))),
    );
    const clientId = server.url(documentPath());
    const { challenge } = pkcePair();
    const requestId = await consentRequestOf(
      authorizationQuery(clientId, challenge),
    );
    const consent = await clientOf(reader()).get(
      `${CONSENT_ROUTE}/requests/${requestId}`,
    );
    expect(consent.data).to.deep.include({
      clientName: "Document Agent",
      clientIdHost: `localhost:${server.port}`,
    });
  });

  it("asks for the document with Accept: application/json and nothing that identifies the member or compresses the body (fails if the fetch sends cookies, an authorization or Accept-Encoding)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request))),
    );
    await expectClientAccepted(server.url(documentPath()));
    const [request] = server.requests;
    expect(request?.method).to.equal("GET");
    expect(request?.headers.accept).to.equal("application/json");
    for (const name of ["accept-encoding", "cookie", "authorization"]) {
      expect(request?.headers[name], name).to.equal(undefined);
    }
  });

  it("keeps the client a document named, with its name and redirect URIs, as the row its connections point at (fails if no oauth_clients row is stored, or the row holds the registration's fields instead of the document's)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request))),
    );
    const clientId = server.url(documentPath());
    await expectClientAccepted(clientId);
    const stored = await GetModel(OAuthClientModel).get(clientId);
    expect(stored?.clientName).to.equal("Document Agent");
    expect(stored?.redirectUris).to.deep.equal([REDIRECT_URI]);
    expect(stored?.metadataExpiresAt?.getTime()).to.be.greaterThan(Date.now());
  });

  it("still refuses a client_id that is neither registered nor a URL as unknown (fails if the registered-client lookup stops refusing an unknown client_id)", async () => {
    await expectClientRefused(
      "6f1c7a2e-5d1b-4a43-9f0e-3c1f6d0d9b11",
      "Unknown client_id",
    );
  });

  it("refuses a request that sends no client_id (fails if a missing client_id reaches the resolution)", async () => {
    const response = await authorize({ response_type: "code" });
    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      error: "invalid_client",
      error_description: "Unknown client_id",
    });
  });

  it("stops serving a document without taking away the connection it already holds (fails if a failed re-fetch revokes the stored client or its tokens)", async () => {
    let serving = true;
    const server = await documents.serve((request, response) => {
      if (!serving) {
        response.writeHead(HTTP_INTERNAL_SERVER_ERROR).end();
        return;
      }
      respondWith(response, clientDocument(selfUrl(request)), {
        "Cache-Control": "no-cache",
      });
    });
    const clientId = server.url(documentPath());
    const { tokens } = await connect(reader(), clientId);
    serving = false;
    await expectClientRefused(clientId, DOCUMENT_NOT_FETCHED);
    expect(await listedTools(tokens.access_token)).to.include(
      "data_list_pages",
    );
    const refreshed = await refreshTokens(clientId, tokens.refresh_token);
    expect(refreshed.status, JSON.stringify(refreshed.data)).to.equal(HTTP_OK);
    expect(await GetModel(OAuthClientModel).get(clientId)).to.not.equal(
      undefined,
    );
  });
});
