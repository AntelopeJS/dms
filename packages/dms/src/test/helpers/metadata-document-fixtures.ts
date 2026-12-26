import { randomUUID } from "node:crypto";
import { expect } from "chai";
import {
  type MetadataDocumentFetchOverrides,
  type Resolve,
  setMetadataDocumentFetchForTests,
} from "../../implementations/dms-auth/services";
import { authorizeClient } from "./agent-oauth";
import { resetDatabase } from "./db";
import {
  addSales,
  freshTenantId,
  newMember,
  type Person,
  readerOf,
  SALES_PAGE,
} from "./data-tools";
import {
  type DocumentHandler,
  type DocumentServer,
  serveDocuments,
} from "./metadata-document-server";
import { selfSignedCertificate } from "./self-signed-certificate";

/** The servers of a describe block and the fetch settings its specs share. */
export interface DocumentServers {
  /** An HTTPS server trusted by the fetch, on the loopback addresses. */
  serve(handler: DocumentHandler): Promise<DocumentServer>;
  /** A plain HTTP server. */
  servePlain(handler: DocumentHandler): Promise<DocumentServer>;
  /** Changes the fetch settings from the defaults: the server's certificate trusted, loopback allowed. */
  configure(overrides: MetadataDocumentFetchOverrides): void;
}

/** Resolves `localhost`, the one name the documents of the specs are served under. */
const resolveLocalhost: Resolve = (hostname, _options, done) => {
  if (hostname === "localhost")
    done(null, [{ address: "127.0.0.1", family: 4 }]);
  else done(new Error(`${hostname} is not a name of the specs`), []);
};

/** A path no earlier spec used, so a stored client of another spec never answers. */
export function documentPath(): string {
  return `/clients/${randomUUID()}.json`;
}

/**
 * Registers the hooks of a describe block that serves client metadata
 * documents: each spec starts with the fetch trusting the test certificate
 * and allowed on loopback, and ends with the production fetch and no server.
 */
export function useDocumentServers(): DocumentServers {
  const certificate = selfSignedCertificate();
  const open: DocumentServer[] = [];
  const configure = (overrides: MetadataDocumentFetchOverrides) =>
    setMetadataDocumentFetchForTests({
      ca: certificate.certificate,
      allowLoopback: true,
      resolve: overrides.dnsServers ? undefined : resolveLocalhost,
      ...overrides,
    });
  beforeEach(() => configure({}));
  afterEach(async () => {
    setMetadataDocumentFetchForTests();
    await Promise.all(open.splice(0).map((server) => server.close()));
  });
  const started = async (server: Promise<DocumentServer>) => {
    const ready = await server;
    open.push(ready);
    return ready;
  };
  return {
    serve: (handler) => started(serveDocuments(handler, certificate)),
    servePlain: (handler) => started(serveDocuments(handler)),
    configure,
  };
}

/** Registers the hook that gives a describe block a member who may read the sales page, in a database of its own. */
export function useReader(): () => Person {
  let reader: Person | undefined;
  before(async () => {
    await resetDatabase();
    const tenantId = freshTenantId("agent-document");
    const owner = await newMember(tenantId, "owner");
    await addSales(owner, [{ label: "A-north", amount: 120, costPrice: 70 }]);
    reader = await newMember(tenantId, readerOf(SALES_PAGE));
  });
  return () => {
    if (reader === undefined) throw new Error("the reader is not set up yet");
    return reader;
  };
}

const HTTP_FOUND = 302;
const HTTP_BAD_REQUEST = 400;

/** The authorization request of `clientId` is refused with `invalid_client` and `description`, and the browser is sent nowhere. */
export async function expectClientRefused(
  clientId: string,
  description: string,
): Promise<void> {
  const response = await authorizeClient(clientId);
  expect(response.status, JSON.stringify(response.data)).to.equal(
    HTTP_BAD_REQUEST,
  );
  expect(response.data).to.deep.equal({
    error: "invalid_client",
    error_description: description,
  });
  expect(response.headers.location).to.equal(undefined);
}

/** The authorization request of `clientId` is accepted: the browser is sent to the consent page. */
export async function expectClientAccepted(clientId: string): Promise<void> {
  const response = await authorizeClient(clientId);
  expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_FOUND);
  expect(String(response.headers.location)).to.include(
    "/settings/user/agent-consent?request=",
  );
}
