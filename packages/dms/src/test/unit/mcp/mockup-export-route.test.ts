import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { z } from "zod";
import { startMockupExport, stopMockupExport } from "../../../mcp";
import { type ExportOutcome, exportJobs } from "../../../mcp/mockup-export";
import { mockupNameSchema } from "../../../mockup";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { MOCKUP_API } from "../../helpers/mockup-routes";

const DESK = mockupNameSchema.parse("desk");
const PRINTED = { screens: ["home"], undrawn: [], schema: false };
const STORED_PDF = "%PDF-1.7 of an earlier export";
const storedRepliesSchema = z.object({
  annotations: z.array(
    z.object({
      messages: z.array(
        z.object({ id: z.string(), sentAt: z.string().optional() }),
      ),
    }),
  ),
});

function exportRouteIds(): number[] {
  return getRegisteredRoutes()
    .filter((route) => route.location.startsWith(MOCKUP_API))
    .map((route) => Number(route.id));
}

describe("[unit] GET /api/mockup/:name/export/:id/pdf", () => {
  let mockupsDir: string;
  let owner: AxiosInstance;

  before(async () => {
    expect(exportRouteIds()).to.deep.equal([]);
    const { accessToken } = await registerUser({ owner: true });
    owner = authorizedClient(accessToken);
    mockupsDir = await mkdtemp(join(tmpdir(), "dms-export-route-"));
    await mkdir(join(mockupsDir, DESK));
    await writeFile(join(mockupsDir, DESK, "export.pdf"), STORED_PDF);
    await startMockupExport(mockupsDir);
  });

  after(async () => {
    exportRouteIds().forEach(UnregisterRoute);
    await stopMockupExport();
    await rm(mockupsDir, { recursive: true, force: true });
  });

  async function pdfOf(outcome: ExportOutcome) {
    const job = exportJobs.start(DESK, 1, () => Promise.resolve(outcome));
    if (job === undefined) throw new Error("the job did not start");
    await job.finished;
    return owner.get(`${MOCKUP_API}/${DESK}/export/${job.id}/pdf`, {
      responseType: "text",
    });
  }

  it("answers the PDF the job wrote", async () => {
    const answer = await pdfOf({ printed: PRINTED });
    expect(answer.status).to.equal(200);
    expect(answer.data).to.equal(STORED_PDF);
  });

  it("answers 404 for a job that drew pictures and wrote no PDF (fails when it serves the PDF of an earlier export)", async () => {
    const shots = new Map([["home", Buffer.from("png")]]);
    const answer = await pdfOf({ printed: PRINTED, shots });
    expect(answer.status).to.equal(404);
  });
});

describe("[unit] POST /api/mockup/:name/export/:id/sent", () => {
  let mockupsDir: string;
  let owner: AxiosInstance;

  const reply = (id: string) => ({
    id,
    from: "team",
    text: `Reply ${id}`,
    at: "2026-12-30T10:00:00.000Z",
  });

  before(async () => {
    const { accessToken } = await registerUser({ owner: true });
    owner = authorizedClient(accessToken);
    mockupsDir = await mkdtemp(join(tmpdir(), "dms-export-sent-"));
    await mkdir(join(mockupsDir, DESK));
    await writeFile(
      join(mockupsDir, DESK, "annotations.json"),
      JSON.stringify({
        version: 3,
        annotations: [
          {
            id: "customer-comment-1",
            anchor: { page: "home" },
            offset: { x: 0.5, y: 0.5 },
            text: "Bigger",
            status: "open",
            createdAt: "2026-12-29T10:00:00.000Z",
            messages: [
              reply("held"),
              reply("left-out"),
              reply("written-later"),
            ],
          },
        ],
      }),
    );
    await startMockupExport(mockupsDir);
  });

  after(async () => {
    exportRouteIds().forEach(UnregisterRoute);
    await stopMockupExport();
    await rm(mockupsDir, { recursive: true, force: true });
  });

  async function finished(replies?: string[]) {
    const shots = new Map([["home", Buffer.from("png")]]);
    const job = exportJobs.start(DESK, 1, () =>
      Promise.resolve({
        printed: { ...PRINTED, ...(replies && { replies }) },
        shots,
      }),
    );
    if (job === undefined) throw new Error("the job did not start");
    await job.finished;
    return job.id;
  }

  async function sentAtOf(): Promise<Record<string, string | undefined>> {
    const file = storedRepliesSchema.parse(
      JSON.parse(
        await readFile(join(mockupsDir, DESK, "annotations.json"), "utf8"),
      ),
    );
    return Object.fromEntries(
      file.annotations[0].messages.map(({ id, sentAt }) => [id, sentAt]),
    );
  }

  it("stamps only the replies the drawing named and the saved file holds, and answers 404 for an export that named none (fails when a reply no file carried, or one written during the drawing, is marked sent)", async () => {
    const pdf = await finished();
    const refused = await owner.post(
      `${MOCKUP_API}/${DESK}/export/${pdf}/sent`,
      { replies: ["held"] },
    );
    const drawing = await finished(["held", "left-out"]);
    const answer = await owner.post(
      `${MOCKUP_API}/${DESK}/export/${drawing}/sent`,
      { replies: ["held", "written-later"] },
    );
    const sentAt = await sentAtOf();

    expect(refused.status).to.equal(404);
    expect(answer.status).to.equal(200);
    expect(answer.data).to.deep.equal({ sent: ["held"] });
    expect(sentAt.held).to.be.a("string");
    expect(sentAt["left-out"]).to.equal(undefined);
    expect(sentAt["written-later"]).to.equal(undefined);
  });
});
