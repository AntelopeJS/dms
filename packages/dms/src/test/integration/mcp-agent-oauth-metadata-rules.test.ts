import type { JsonValue } from "@antelopejs/interface-dms/json";
import { expect } from "chai";
import { GetModel } from "@antelopejs/interface-database-decorators";
import { OAuthClientModel } from "../../db/models";
import { authorizeClient, REDIRECT_URI } from "../helpers/agent-oauth";
import {
  documentPath,
  expectClientAccepted,
  useDocumentServers,
} from "../helpers/metadata-document-fixtures";
import {
  clientDocument,
  respondWith,
  selfUrl,
} from "../helpers/metadata-document-server";

const HTTP_BAD_REQUEST = 400;

interface RefusedDocument {
  title: string;
  document: (clientId: string) => JsonValue;
  description: string;
}

const REDIRECT_RULE =
  "The client's metadata document must list in redirect_uris at least one https URI, loopback http URI or private-use scheme URI, without a fragment";
const AUTH_RULE =
  "The client's metadata document must allow token_endpoint_auth_method none: the DMS serves public clients only";

const REFUSED: RefusedDocument[] = [
  {
    title:
      "a client_id that is not the URL the document was fetched from (fails if the client_id is not compared with the URL)",
    document: () => clientDocument("https://other.example/client.json"),
    description:
      "The client's metadata document must hold a client_id equal to the URL it is served from",
  },
  {
    title: "a client_secret (fails if a shared secret is tolerated)",
    document: (clientId) =>
      clientDocument(clientId, { client_secret: "s3cret" }),
    description:
      "The client's metadata document must not contain client_secret or client_secret_expires_at",
  },
  {
    title:
      "a client_secret_expires_at (fails if only client_secret is looked for)",
    document: (clientId) =>
      clientDocument(clientId, { client_secret_expires_at: 0 }),
    description:
      "The client's metadata document must not contain client_secret or client_secret_expires_at",
  },
  {
    title:
      "token_endpoint_auth_method client_secret_basic (fails if a shared-secret method is accepted)",
    document: (clientId) =>
      clientDocument(clientId, {
        token_endpoint_auth_method: "client_secret_basic",
      }),
    description: AUTH_RULE,
  },
  {
    title:
      "token_endpoint_auth_methods_supported without none, though the singular member says none (fails if the singular member wins over the plural)",
    document: (clientId) =>
      clientDocument(clientId, {
        token_endpoint_auth_methods_supported: ["private_key_jwt"],
      }),
    description: AUTH_RULE,
  },
  {
    title:
      "only a javascript: redirect URI (fails if a URI a browser runs is accepted)",
    document: (clientId) =>
      clientDocument(clientId, { redirect_uris: ["javascript:alert(1)"] }),
    description: REDIRECT_RULE,
  },
  {
    title:
      "an http redirect URI on a public host (fails if the redirect rule of registration is not applied)",
    document: (clientId) =>
      clientDocument(clientId, {
        redirect_uris: ["http://agent.example/callback"],
      }),
    description: REDIRECT_RULE,
  },
  {
    title:
      "no redirect_uris (fails if a document with no redirect URI is accepted)",
    document: (clientId) => {
      const { redirect_uris: _omitted, ...rest } = clientDocument(clientId);
      return rest;
    },
    description: REDIRECT_RULE,
  },
  {
    title:
      "grant_types without authorization_code (fails if a client that cannot use the code flow is accepted)",
    document: (clientId) =>
      clientDocument(clientId, { grant_types: ["client_credentials"] }),
    description:
      "The client's metadata document must list authorization_code in grant_types",
  },
  {
    title:
      "response_types without code (fails if a client that cannot receive a code is accepted)",
    document: (clientId) =>
      clientDocument(clientId, { response_types: ["token"] }),
    description:
      "The client's metadata document must list code in response_types",
  },
  {
    title:
      "a JSON array in place of an object (fails if a non-object document is accepted)",
    document: () => ["not", "a", "document"],
    description:
      "The client's metadata document is not valid client metadata: check that it is a JSON object",
  },
  {
    title:
      "a redirect_uris that is not a list (fails if the type of a member is not checked)",
    document: (clientId) =>
      clientDocument(clientId, { redirect_uris: REDIRECT_URI }),
    description:
      "The client's metadata document is not valid client metadata: check redirect_uris",
  },
];

describe("[integration] the rules a client metadata document must follow", function () {
  this.timeout(60_000);
  const documents = useDocumentServers();

  for (const refused of REFUSED) {
    it(`refuses a document that holds ${refused.title}`, async () => {
      const server = await documents.serve((request, response) =>
        respondWith(response, refused.document(selfUrl(request))),
      );
      const clientId = server.url(documentPath());
      const response = await authorizeClient(clientId);
      expect(response.status, JSON.stringify(response.data)).to.equal(
        HTTP_BAD_REQUEST,
      );
      expect(response.data).to.deep.equal({
        error: "invalid_client",
        error_description: refused.description,
      });
      expect(await GetModel(OAuthClientModel).get(clientId)).to.equal(
        undefined,
      );
    });
  }

  it("refuses a redirect_uri the document does not list, as for a registered client (fails if any redirect URI is accepted for a document client)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(response, clientDocument(selfUrl(request))),
    );
    const response = await authorizeClient(server.url(documentPath()), {
      redirect_uri: "https://evil.example/callback",
    });
    expect(response.status).to.equal(HTTP_BAD_REQUEST);
    expect(response.data).to.deep.equal({
      error: "invalid_request",
      error_description:
        "redirect_uri is missing, or is not one the client registered",
    });
  });

  it("keeps only the redirect URIs a client may register, and the code flow when the document lists more grants (fails if one bad URI refuses the document, or a bad URI is stored)", async () => {
    const server = await documents.serve((request, response) =>
      respondWith(
        response,
        clientDocument(selfUrl(request), {
          redirect_uris: [REDIRECT_URI, "javascript:alert(1)"],
          grant_types: ["authorization_code", "client_credentials"],
          token_endpoint_auth_methods_supported: [
            "none",
            "client_secret_basic",
          ],
        }),
      ),
    );
    const clientId = server.url(documentPath());
    await expectClientAccepted(clientId);
    const stored = await GetModel(OAuthClientModel).get(clientId);
    expect(stored?.redirectUris).to.deep.equal([REDIRECT_URI]);
  });
});
