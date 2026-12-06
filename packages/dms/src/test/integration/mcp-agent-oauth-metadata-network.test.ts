import type { ServerResponse } from "node:http";
import { CLIENT_ID_URL_RULE } from "../../implementations/dms-auth/oauth/client-id-url";
import { DOCUMENT_NOT_FETCHED } from "../../implementations/dms-auth/oauth/client-resolution";
import { expect } from "chai";
import {
  documentPath,
  expectClientAccepted,
  expectClientRefused,
  useDocumentServers,
} from "../helpers/metadata-document-fixtures";
import {
  clientDocument,
  type DocumentHandler,
  respondWith,
  selfUrl,
} from "../helpers/metadata-document-server";

const HTTP_NOT_FOUND = 404;
const HTTP_FOUND = 302;
const MAX_BYTES = 5 * 1024;
const SLOW_MS = 300;

const validDocument: DocumentHandler = (request, response) =>
  respondWith(response, clientDocument(selfUrl(request)));

describe("[integration] the address a client metadata document is fetched from", function () {
  this.timeout(60_000);
  const documents = useDocumentServers();

  it("refuses a name that resolves to a loopback address, which only the lookup after DNS can see (fails if the policy checks the URL's host name and not the addresses it resolves to)", async () => {
    documents.configure({ allowLoopback: false });
    const server = await documents.serve(validDocument);
    await expectClientRefused(
      server.url(documentPath(), "localhost"),
      DOCUMENT_NOT_FETCHED,
    );
    expect(server.requests).to.have.length(0);
  });

  it("refuses an IPv4 literal on loopback before any request, because a socket never looks an IP literal up (fails if the policy is applied only inside the DNS lookup)", async () => {
    documents.configure({ allowLoopback: false });
    const server = await documents.serve(validDocument);
    await expectClientRefused(
      server.url(documentPath(), "127.0.0.1"),
      DOCUMENT_NOT_FETCHED,
    );
    expect(server.requests).to.have.length(0);
  });

  it("refuses an IPv6 literal on loopback before any request (fails if the brackets of the host keep the literal from being checked)", async function () {
    documents.configure({ allowLoopback: false });
    const server = await documents.serve(validDocument);
    if (!server.reachableOverIpv6) this.skip();
    await expectClientRefused(
      server.url(documentPath(), "[::1]"),
      DOCUMENT_NOT_FETCHED,
    );
    expect(server.requests).to.have.length(0);
  });

  it("reaches the same server by every one of those addresses once loopback is allowed, so the refusals above come from the policy alone (fails if the server or the test certificate is unreachable)", async function () {
    const server = await documents.serve(validDocument);
    const hosts = ["localhost", "127.0.0.1"];
    if (server.reachableOverIpv6) hosts.push("[::1]");
    for (const host of hosts) {
      await expectClientAccepted(server.url(documentPath(), host));
    }
    expect(server.requests).to.have.length(hosts.length);
  });

  it("refuses a name that does not resolve with the same sentence as every other fetch failure (fails if a DNS failure is reported apart from the other reasons)", async () => {
    documents.configure({ timeoutMs: 2000 });
    await expectClientRefused(
      `https://agent.invalid${documentPath()}`,
      DOCUMENT_NOT_FETCHED,
    );
  });

  it("refuses an http URL with the client_id rule and never contacts it (fails if the scheme is not checked or a plain-text fetch is attempted)", async () => {
    const server = await documents.servePlain(validDocument);
    await expectClientRefused(
      server.url(documentPath(), "127.0.0.1"),
      CLIENT_ID_URL_RULE,
    );
    expect(server.requests).to.have.length(0);
  });

  it("refuses an https URL without a path with the client_id rule and never contacts it (fails if the root path is accepted)", async () => {
    const server = await documents.serve(validDocument);
    await expectClientRefused(server.url(""), CLIENT_ID_URL_RULE);
    await expectClientRefused(server.url("/"), CLIENT_ID_URL_RULE);
    expect(server.requests).to.have.length(0);
  });

  it("refuses a server whose certificate the system does not trust (fails if certificate verification is switched off)", async () => {
    documents.configure({ ca: undefined });
    const server = await documents.serve(validDocument);
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
    expect(server.requests).to.have.length(0);
  });
});

function pad(clientId: string, bytes: number): string {
  const bare = JSON.stringify({ ...clientDocument(clientId), padding: "" });
  const document = JSON.stringify({
    ...clientDocument(clientId),
    padding: "x".repeat(bytes - Buffer.byteLength(bare)),
  });
  expect(Buffer.byteLength(document)).to.equal(bytes);
  return document;
}

function sendChunked(response: ServerResponse, body: string): void {
  response.writeHead(200, { "Content-Type": "application/json" });
  const middle = Math.floor(body.length / 2);
  response.write(body.slice(0, middle));
  response.end(body.slice(middle));
}

describe("[integration] what a client metadata document fetch accepts as an answer", function () {
  this.timeout(60_000);
  const documents = useDocumentServers();

  it("never follows a redirect, even to a valid document on the same server, and does not read the redirect's own body (fails if a redirect is followed or a 3xx status is accepted)", async () => {
    const server = await documents.serve((request, response) => {
      if (request.url?.endsWith("/moved")) {
        respondWith(response, clientDocument(selfUrl(request)));
        return;
      }
      response.writeHead(HTTP_FOUND, {
        Location: `${request.url ?? ""}/moved`,
        "Content-Type": "application/json",
      });
      response.end(JSON.stringify(clientDocument(selfUrl(request))));
    });
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
    expect(server.requests).to.have.length(1);
  });

  it("refuses any status but 200, even with a valid document as the body (fails if only redirects are refused)", async () => {
    const server = await documents.serve((request, response) => {
      response.writeHead(HTTP_NOT_FOUND, {
        "Content-Type": "application/json",
      });
      response.end(JSON.stringify(clientDocument(selfUrl(request))));
    });
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
  });

  it("refuses a body that is not JSON (fails if a non-JSON answer is accepted or crashes the request)", async () => {
    const server = await documents.serve((_, response) => {
      response.writeHead(200, { "Content-Type": "text/html" });
      response.end("<html>not a document</html>");
    });
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
  });

  it("reads up to 5 KB and refuses one byte more, sent in chunks with no Content-Length (fails if the byte limit is missing, off by one, or only trusts Content-Length)", async () => {
    const server = await documents.serve((request, response) => {
      const bytes = request.url?.includes("/over/") ? MAX_BYTES + 1 : MAX_BYTES;
      sendChunked(response, pad(selfUrl(request), bytes));
    });
    await expectClientAccepted(server.url(`/exact${documentPath()}`));
    await expectClientRefused(
      server.url(`/over${documentPath()}`),
      DOCUMENT_NOT_FETCHED,
    );
  });

  it("refuses a document padded far past 5 KB (fails if the whole body is read before its size is judged)", async () => {
    const server = await documents.serve((request, response) =>
      sendChunked(response, pad(selfUrl(request), 64 * 1024)),
    );
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
  });

  it("gives up on a body that stalls past the deadline, though the headers came at once (fails if the deadline covers only the connection, or there is none)", async () => {
    documents.configure({ timeoutMs: SLOW_MS });
    const server = await documents.serve((request, response, later) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.write("{");
      later(
        () =>
          response.end(
            JSON.stringify(clientDocument(selfUrl(request))).slice(1),
          ),
        5 * SLOW_MS,
      );
    });
    const started = Date.now();
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
    expect(Date.now() - started).to.be.lessThan(5 * SLOW_MS);
  });

  it("gives up on a server that never answers (fails if there is no deadline on the response headers)", async () => {
    documents.configure({ timeoutMs: SLOW_MS });
    const server = await documents.serve((request, response, later) => {
      later(
        () => respondWith(response, clientDocument(selfUrl(request))),
        5 * SLOW_MS,
      );
    });
    const started = Date.now();
    await expectClientRefused(server.url(documentPath()), DOCUMENT_NOT_FETCHED);
    expect(Date.now() - started).to.be.lessThan(5 * SLOW_MS);
  });
});
