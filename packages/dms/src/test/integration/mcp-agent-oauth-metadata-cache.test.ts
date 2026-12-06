import { GetModel } from "@antelopejs/interface-database-decorators";
import { expect } from "chai";
import { z } from "zod";
import { OAuthClientModel } from "../../db/models";
import { DOCUMENT_NOT_FETCHED } from "../../implementations/dms-auth/oauth/client-resolution";
import {
  authorizationQuery,
  authorizeClient,
  consentRequestOf,
  CONSENT_ROUTE,
  pkcePair,
} from "../helpers/agent-oauth";
import { clientOf, type Person } from "../helpers/data-tools";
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

const HTTP_FOUND = 302;
const ShownSchema = z.object({ clientName: z.string() });

async function shownName(reader: Person, clientId: string): Promise<string> {
  const requestId = await consentRequestOf(
    authorizationQuery(clientId, pkcePair().challenge),
  );
  const shown = await clientOf(reader).get(
    `${CONSENT_ROUTE}/requests/${requestId}`,
  );
  return ShownSchema.parse(shown.data).clientName;
}

describe("[integration] the cache of a client metadata document", function () {
  this.timeout(60_000);
  const reader = useReader();
  const documents = useDocumentServers();

  it("reads the document once while its max-age lasts (fails if every authorization fetches again, or the stored row is not used)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request)), {
        "Cache-Control": "max-age=3600",
      }),
    );
    const clientId = server.url(documentPath());
    await expectClientAccepted(clientId);
    await expectClientAccepted(clientId);
    expect(server.requests).to.have.length(1);
  });

  it("reads the document again at every authorization after no-cache, and shows its new name (fails if no-cache is cached for the default hour, or the stored row keeps the first name)", async () => {
    let name = "First name";
    const server = await documents.serve((request, response) =>
      respondWith(
        response,
        clientDocument(selfUrl(request), { client_name: name }),
        { "Cache-Control": "no-cache" },
      ),
    );
    const clientId = server.url(documentPath());
    expect(await shownName(reader(), clientId)).to.equal("First name");
    name = "Second name";
    expect(await shownName(reader(), clientId)).to.equal("Second name");
    expect(server.requests).to.have.length(2);
    expect(
      (await GetModel(OAuthClientModel).get(clientId))?.clientName,
    ).to.equal("Second name");
  });

  it("keeps a document for an hour when its response names no lifetime (fails if a response with no Cache-Control is read again at every authorization)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request))),
    );
    const clientId = server.url(documentPath());
    await expectClientAccepted(clientId);
    await expectClientAccepted(clientId);
    expect(server.requests).to.have.length(1);
    const expiresAt = (await GetModel(OAuthClientModel).get(clientId))
      ?.metadataExpiresAt;
    const hours = ((expiresAt?.getTime() ?? 0) - Date.now()) / 3_600_000;
    expect(hours).to.be.within(0.9, 1.01);
  });

  it("stores nothing for a document it refused, so the corrected document is read at the next authorization (fails if a refused document is cached as fresh)", async () => {
    let document: "invalid" | "valid" = "invalid";
    const server = await documents.serve((request, response) =>
      respondWith(
        response,
        clientDocument(
          document === "valid" ? selfUrl(request) : "https://other.example/c",
        ),
        { "Cache-Control": "max-age=3600" },
      ),
    );
    const clientId = server.url(documentPath());
    const refused = await authorizeClient(clientId);
    expect(refused.status).to.equal(400);
    expect(await GetModel(OAuthClientModel).get(clientId)).to.equal(undefined);
    document = "valid";
    await expectClientAccepted(clientId);
    expect(server.requests).to.have.length(2);
  });

  it("does not cache a fetch that failed (fails if an error answer is remembered and the recovered server is refused)", async () => {
    let failing = true;
    const server = await documents.serve((request, response) => {
      if (failing) {
        response.writeHead(503).end();
        return;
      }
      respondWith(response, clientDocument(selfUrl(request)));
    });
    const clientId = server.url(documentPath());
    await expectClientRefused(clientId, DOCUMENT_NOT_FETCHED);
    failing = false;
    await expectClientAccepted(clientId);
  });

  it("authorizes two first requests of one new client at once, whichever stores the row first (fails if the insert that loses the race surfaces as an error)", async () => {
    const server = await documents.serve((request, response, later) => {
      later(() => respondWith(response, clientDocument(selfUrl(request))), 300);
    });
    const clientId = server.url(documentPath());
    const [first, second] = await Promise.all([
      authorizeClient(clientId),
      authorizeClient(clientId),
    ]);
    expect([first.status, second.status]).to.deep.equal([
      HTTP_FOUND,
      HTTP_FOUND,
    ]);
    expect(server.requests).to.have.length(2);
    expect(await GetModel(OAuthClientModel).get(clientId)).to.not.equal(
      undefined,
    );
  });
});
