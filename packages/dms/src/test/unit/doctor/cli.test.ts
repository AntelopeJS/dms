import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "chai";
import { z } from "zod";
import type { DoctorReport } from "../../../doctor/findings";
import { publishBridge } from "../../../mcp/project-files";

const TOKEN = "doctor-test-token";
const LAUNCHER = join("node_modules", ".cache", "dms", "doctor.cjs");

const CallBody = z.object({
  method: z.string(),
  params: z.object({ name: z.string() }),
});

const FINDINGS: DoctorReport = {
  done: false,
  findings: [
    {
      check: "unguarded-route",
      subject: "POST /api/orders/:id/refund",
      source: {
        symbol: "OrderController.refund",
        file: "src/orders.ts",
        line: 12,
      },
      message: "Anyone can call POST /api/orders/:id/refund.",
      fix: "Guard it.",
      pages: [],
    },
    {
      check: "default-routes",
      subject: "GET /api/orders/get",
      source: { symbol: "OrderAPI" },
      message: "DefaultRoutes checks nothing.",
      fix: "Mount TableViewRoutes.Get.",
      pages: [],
    },
  ],
};

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** What the stub backend answers to a `tools/call`. */
interface ToolAnswer {
  result: {
    content: { type: "text"; text: string }[];
    isError?: boolean;
  };
}

interface Request {
  authorization: string | undefined;
  call: z.infer<typeof CallBody>;
}

function runLauncher(projectPath: string): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [LAUNCHER], { cwd: projectPath });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/** A loopback server standing in for the DMS backend: answers each call with `answer`, and keeps what it was sent. */
async function stubBackend(
  answer: ToolAnswer,
  requests: Request[],
): Promise<http.Server> {
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      requests.push({
        authorization: request.headers.authorization,
        call: CallBody.parse(JSON.parse(Buffer.concat(chunks).toString())),
      });
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify({ jsonrpc: "2.0", id: 1, ...answer }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

function reportAnswer(report: DoctorReport, isError = false): ToolAnswer {
  return {
    result: {
      content: [{ type: "text", text: JSON.stringify(report) }],
      isError,
    },
  };
}

function urlOf(server: http.Server): string {
  const { port } = z
    .object({ port: z.number() })
    .parse(server.address() satisfies AddressInfo | string | null);
  return `http://127.0.0.1:${port}/dms/mcp`;
}

describe("[unit] doctor CLI", () => {
  let projectPath: string;
  let servers: http.Server[];
  let requests: Request[];

  beforeEach(async () => {
    projectPath = await mkdtemp(join(tmpdir(), "dms-doctor-cli-"));
    servers = [];
    requests = [];
  });

  afterEach(async () => {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
    );
    await rm(projectPath, { recursive: true, force: true });
  });

  async function startedProject(answer: ToolAnswer): Promise<void> {
    const server = await stubBackend(answer, requests);
    servers.push(server);
    await publishBridge({
      projectPath,
      url: urlOf(server),
      token: TOKEN,
      writeMcpJson: false,
      writeCodexConfig: false,
    });
  }

  it("prints one compiler-style line per finding and exits 1, after one dms_doctor call carrying the bridge's bearer (fails when a finding without a file loses its symbol, a line is printed for a clean run, or the call goes out without the credential)", async () => {
    await startedProject(reportAnswer(FINDINGS));

    const run = await runLauncher(projectPath);

    expect(run.stdout.split("\n").filter(Boolean)).to.deep.equal([
      "src/orders.ts:12: unguarded-route POST /api/orders/:id/refund",
      "OrderAPI: default-routes GET /api/orders/get",
    ]);
    expect(run.code).to.equal(1);
    expect(requests).to.deep.equal([
      {
        authorization: `Bearer ${TOKEN}`,
        call: { method: "tools/call", params: { name: "dms_doctor" } },
      },
    ]);
  });

  it("prints nothing and exits 0 when no finding is left (fails when a clean run exits 1 or prints a summary)", async () => {
    await startedProject(reportAnswer({ done: true, findings: [] }));

    const run = await runLauncher(projectPath);

    expect(run).to.deep.equal({ code: 0, stdout: "", stderr: "" });
  });

  it("exits 2 and prints what the tool refused on stderr, such as a suppressions file that does not parse (fails when a refused run exits 0 or 1, or prints on stdout)", async () => {
    await startedProject({
      result: {
        content: [
          {
            type: "text",
            text: "/app/dms-doctor.suppressions.json does not parse: 0.check: Invalid option",
          },
        ],
        isError: true,
      },
    });

    const run = await runLauncher(projectPath);

    expect(run.code).to.equal(2);
    expect(run.stdout).to.equal("");
    expect(run.stderr).to.include(
      "dms-doctor.suppressions.json does not parse",
    );
  });

  it("exits 2 with a message on stderr when the backend does not answer (fails when an unreachable backend reads as a clean project)", async () => {
    const server = await stubBackend({ result: { content: [] } }, requests);
    const url = urlOf(server);
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await publishBridge({
      projectPath,
      url,
      token: TOKEN,
      writeMcpJson: false,
      writeCodexConfig: false,
    });

    const run = await runLauncher(projectPath);

    expect(run.code).to.equal(2);
    expect(run.stdout).to.equal("");
    expect(run.stderr).to.include("ajs project dev");
  });

  it("exits 2 with a message on stderr when the project was never started, so no credential exists (fails when a missing credential throws instead of exiting 2)", async () => {
    await publishBridge({
      projectPath,
      url: "http://127.0.0.1:1/dms/mcp",
      token: TOKEN,
      writeMcpJson: false,
      writeCodexConfig: false,
    });
    await rm(join(projectPath, "node_modules", ".cache", "dms", "mcp.json"));

    const run = await runLauncher(projectPath);

    expect(run.code).to.equal(2);
    expect(run.stderr).to.include("no bridge credential");
  });
});
