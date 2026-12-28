import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import { mock } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import * as storage from "@antelopejs/interface-file-storage";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { authorizedClient, registerUser } from "../helpers/auth";
import { resetDatabase } from "../helpers/db";
import { captureErrors } from "../helpers/logging";
import { parseBody } from "../helpers/parse-body";

const LOCATION = "/api/capabilities/invoices";
const OTHER_LOCATION = "/api/capabilities/open-invoices";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const POLL_ATTEMPTS = 50;
const POLL_INTERVAL_MS = 100;
const CLOSED_WITHIN_MS = 3000;
const EXPORT_SIZE = 1024 * 1024;

const StartBody = z.object({ jobId: z.string() });

const StatusBody = z.object({ status: z.string() });
const TcpAddress = z.object({ port: z.number() });

let client: AxiosInstance;

async function startExport(location: string): Promise<string> {
  const started = await client.get(`${location}/export/start`, {
    params: { format: "csv" },
  });
  expect(started.status, JSON.stringify(started.data)).to.equal(HTTP_OK);
  return parseBody(StartBody, started).jobId;
}

async function settledStatus(
  jobId: string,
  location = LOCATION,
): Promise<string> {
  for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
    const response = await client.get(`${location}/export/status/${jobId}`);
    expect(response.status, JSON.stringify(response.data)).to.equal(HTTP_OK);
    const { status } = parseBody(StatusBody, response);
    if (status !== "pending") return status;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  return "pending";
}

describe("[integration] table view export access", () => {
  before(async () => {
    await resetDatabase();
    const owner = await registerUser({ owner: true });
    client = authorizedClient(owner.accessToken);
  });

  it("answers an export's status on the table view that started it, and refuses it on another", async () => {
    const jobId = await startExport(LOCATION);
    const otherJobId = await startExport(OTHER_LOCATION);

    expect(await settledStatus(jobId)).to.equal("completed");
    expect(await settledStatus(otherJobId, OTHER_LOCATION)).to.equal(
      "completed",
    );
    const other = await client.get(`${OTHER_LOCATION}/export/status/${jobId}`);
    expect(other.status, JSON.stringify(other.data)).to.equal(HTTP_FORBIDDEN);
  });

  it("serves an export's file on the table view that started it, and refuses it on another", async () => {
    const jobId = await startExport(LOCATION);
    expect(await settledStatus(jobId)).to.equal("completed");

    const other = await client.get(
      `${OTHER_LOCATION}/export/download/${jobId}`,
    );
    expect(other.status, JSON.stringify(other.data)).to.equal(HTTP_FORBIDDEN);
    const own = await client.get(`${LOCATION}/export/download/${jobId}`);
    expect(own.status, JSON.stringify(own.data)).to.equal(HTTP_OK);
  });

  it("lets go of the storage when a download is cut, and keeps the export (fails when the file stays open behind a closed response)", async () => {
    const jobId = await startExport(LOCATION);
    expect(await settledStatus(jobId)).to.equal("completed");
    const opened = Promise.withResolvers<ServerResponse>();
    const store = createServer((_request, response) => {
      response.writeHead(HTTP_OK, { "content-length": EXPORT_SIZE });
      response.write("first,line\n");
      opened.resolve(response);
    });
    store.listen(0, "127.0.0.1");
    await once(store, "listening");
    const { port } = TcpAddress.parse(store.address());
    mock.method(storage, "CreateReadUrl", async () => ({
      url: `http://127.0.0.1:${port}/export.csv`,
    }));
    try {
      const cut = new AbortController();
      const download = client.get(`${LOCATION}/export/download/${jobId}`, {
        responseType: "stream",
        signal: cut.signal,
      });
      const file = await opened.promise;
      const closed = once(file, "close").then(() => "closed");
      (await download).data.on("error", () => undefined);
      cut.abort();

      expect(
        await Promise.race([closed, delay(CLOSED_WITHIN_MS, "open")]),
      ).to.equal("closed");
      expect(await settledStatus(jobId)).to.equal("completed");
    } finally {
      mock.restoreAll();
      store.closeAllConnections();
      store.close();
    }
  });

  it("keeps the job of a downloaded export whose file the storage refuses to delete (fails when no sweep can find the file any more)", async () => {
    const jobId = await startExport(LOCATION);
    expect(await settledStatus(jobId)).to.equal("completed");
    mock.method(storage, "DeleteFile", async () => {
      throw new Error("access denied");
    });
    const logged = captureErrors();
    try {
      const download = await client.get(`${LOCATION}/export/download/${jobId}`);
      expect(download.status).to.equal(HTTP_OK);
      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
        if (logged.messages.some((message) => message.includes(jobId))) break;
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      }
      expect(logged.messages.join("\n")).to.include(jobId);
    } finally {
      logged.restore();
      mock.restoreAll();
    }

    expect(await settledStatus(jobId)).to.equal("completed");
  });
});
