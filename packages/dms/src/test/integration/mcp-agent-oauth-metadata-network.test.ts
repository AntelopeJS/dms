import { stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { expect } from "chai";
import { getAuthConfig } from "../../config";
import {
  CLIENT_ID_URL_RULE,
  DOCUMENT_NOT_FETCHED,
  NOT_JSON,
} from "../../implementations/dms-auth/services";
import {
  documentPath,
  expectClientAccepted,
  expectClientRefused,
  useDocumentServers,
} from "../helpers/metadata-document-fixtures";
import { serveNames } from "../helpers/dns-server";
import {
  clientDocument,
  type DocumentHandler,
  respondWith,
  selfUrl,
} from "../helpers/metadata-document-server";
import {
  authorizationQuery,
  OAUTH_AUTHORIZE,
  pkcePair,
  registerAgent,
} from "../helpers/agent-oauth";
import { createClient } from "../helpers/http";

const HTTP_NOT_FOUND = 404;
const HTTP_FOUND = 302;
const HTTP_BAD_REQUEST = 400;
const HTTP_TOO_MANY_REQUESTS = 429;
const AUTHORIZATION_BURST = 120;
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

  it("refuses a name when any address it resolves to is outside the policy, though the first one passes (fails if only the first address is checked, which the socket may skip for the next)", async () => {
    const server = await documents.serve(validDocument);
    documents.configure({
      resolve: (_hostname, _options, done) =>
        done(null, [
          { address: "127.0.0.1", family: 4 },
          { address: "10.0.0.5", family: 4 },
        ]),
    });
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
    documents.configure({ timeoutMs: 2000, resolve: undefined });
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

describe("[integration] the name lookups of client metadata documents", function () {
  this.timeout(60_000);
  const documents = useDocumentServers();

  it("fetches a document while the lookups of others still wait on a name server (fails if waiting lookups share a budget every client draws on)", async () => {
    const server = await documents.serve(validDocument);
    const stalled: Array<() => void> = [];
    documents.configure({
      timeoutMs: SLOW_MS,
      resolve: (hostname, _options, done) => {
        const answer = () => done(null, [{ address: "127.0.0.1", family: 4 }]);
        if (hostname === "localhost") answer();
        else stalled.push(answer);
      },
    });
    try {
      for (const host of ["stalled-1.example", "stalled-2.example"]) {
        await expectClientRefused(
          `https://${host}${documentPath()}`,
          DOCUMENT_NOT_FETCHED,
        );
      }
      await expectClientAccepted(server.url(documentPath(), "localhost"));
    } finally {
      for (const answer of stalled.splice(0)) answer();
    }
  });

  it("asks the name servers itself, so names that get no answer end with their fetch and hold no thread of the process (fails if the lookup runs in libuv's pool)", async () => {
    const server = await documents.serve(validDocument);
    const names = await serveNames({ localhost: "127.0.0.1" });
    documents.configure({ dnsServers: [names.address], timeoutMs: 2_000 });
    try {
      const waiting = Array.from({ length: 8 }, (_, index) =>
        expectClientRefused(
          `https://silent-${index}.example${documentPath()}`,
          DOCUMENT_NOT_FETCHED,
        ),
      );
      while (new Set(names.unanswered).size < waiting.length) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const started = Date.now();
      await stat(__filename);
      await expectClientAccepted(server.url(documentPath(), "localhost"));
      expect(Date.now() - started).to.be.lessThan(1_000);
      await Promise.all(waiting);
      expect(Date.now() - started).to.be.lessThan(4_000);
    } finally {
      await names.close();
    }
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
    await expectClientRefused(server.url(documentPath()), NOT_JSON);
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

describe("[integration] the authorizations, per client address", function () {
  this.timeout(60_000);

  it("keep a bounded number of requests of a registered client from one address, and leave another address served (fails if only a URL client_id is counted)", async () => {
    const previous = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
    try {
      const clientId = await registerAgent();
      const authorizeFrom = (address: string) =>
        createClient().get(OAUTH_AUTHORIZE, {
          params: authorizationQuery(clientId, pkcePair().challenge),
          maxRedirects: 0,
          headers: { "x-forwarded-for": address },
        });
      const answers = await Promise.all(
        Array.from({ length: 2 * AUTHORIZATION_BURST }, () =>
          authorizeFrom("203.0.113.20"),
        ),
      );
      const kept = answers.filter(({ status }) => status === HTTP_FOUND);
      expect(kept.length).to.be.within(
        AUTHORIZATION_BURST,
        1.5 * AUTHORIZATION_BURST,
      );
      const refused = answers.find(({ status }) => status !== HTTP_FOUND);
      expect(refused?.status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect(Number(refused?.headers["retry-after"])).to.be.within(1, 60);
      expect((await authorizeFrom("203.0.113.21")).status).to.equal(HTTP_FOUND);
    } finally {
      getAuthConfig().trustedProxies = previous;
    }
  });

  it("are counted per address, so one address past its budget leaves another served and its registered clients uncounted (fails if a URL client_id is not counted, the budget is shared, or a registered client_id is counted)", async () => {
    const previous = getAuthConfig().trustedProxies;
    getAuthConfig().trustedProxies = 1;
    try {
      const authorizeFrom = (address: string, clientId: string) =>
        createClient().get(OAUTH_AUTHORIZE, {
          params: authorizationQuery(clientId, pkcePair().challenge),
          maxRedirects: 0,
          headers: { "x-forwarded-for": address },
        });
      const refusedUrl = `http://agent.example${documentPath()}`;
      let status = HTTP_BAD_REQUEST;
      for (
        let call = 0;
        call <= AUTHORIZATION_BURST && status === HTTP_BAD_REQUEST;
        call++
      ) {
        status = (await authorizeFrom("203.0.113.7", refusedUrl)).status;
      }
      expect(status).to.equal(HTTP_TOO_MANY_REQUESTS);
      expect((await authorizeFrom("203.0.113.8", refusedUrl)).status).to.equal(
        HTTP_BAD_REQUEST,
      );
      expect(
        (await authorizeFrom("203.0.113.7", "unregistered-client")).status,
      ).to.equal(HTTP_BAD_REQUEST);
    } finally {
      getAuthConfig().trustedProxies = previous;
    }
  });
});
