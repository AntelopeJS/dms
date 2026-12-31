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
const storedQuestionSchema = z.object({
  number: z.string(),
  sentAt: z.string().optional(),
});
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

const reply = (id: string) => ({
  id,
  from: "team",
  text: `Reply ${id}`,
  at: "2026-12-30T10:00:00.000Z",
});

/** Serves the export routes over a mockup `desk` whose customer comment holds three replies not sent, and answers the calls the tests make. */
function useSentRoute() {
  let mockupsDir = "";
  let owner: AxiosInstance;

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

  async function finished(replies?: string[], onSaved?: () => Promise<void>) {
    const shots = new Map([["home", Buffer.from("png")]]);
    const job = exportJobs.start(DESK, 1, () =>
      Promise.resolve({
        printed: { ...PRINTED, ...(replies && { replies }) },
        shots,
        ...(onSaved && { onSaved }),
      }),
    );
    if (job === undefined) throw new Error("the job did not start");
    await job.finished;
    return job.id;
  }

  return {
    mockupsDir: () => mockupsDir,
    finished,
    sent: (job: string, body: { replies: string[]; questions?: number[] }) =>
      owner.post(`${MOCKUP_API}/${DESK}/export/${job}/sent`, body),
  };
}

describe("[unit] POST /api/mockup/:name/export/:id/sent: replies", () => {
  const { mockupsDir, finished, sent } = useSentRoute();

  async function sentAtOf(): Promise<Record<string, string | undefined>> {
    const file = storedRepliesSchema.parse(
      JSON.parse(
        await readFile(join(mockupsDir(), DESK, "annotations.json"), "utf8"),
      ),
    );
    return Object.fromEntries(
      file.annotations[0].messages.map(({ id, sentAt }) => [id, sentAt]),
    );
  }

  it("stamps only the replies the drawing named and the saved file holds, and answers 404 for an export that named none (fails when a reply no file carried, or one written during the drawing, is marked sent)", async () => {
    const pdf = await finished();
    const refused = await sent(pdf, { replies: ["held"] });
    const drawing = await finished(["held", "left-out"]);
    const answer = await sent(drawing, { replies: ["held", "written-later"] });
    const sentAt = await sentAtOf();

    expect(refused.status).to.equal(404);
    expect(answer.status).to.equal(200);
    expect(answer.data).to.deep.equal({ sent: ["held"], questions: [] });
    expect(sentAt.held).to.be.a("string");
    expect(sentAt["left-out"]).to.equal(undefined);
    expect(sentAt["written-later"]).to.equal(undefined);
  });
});

describe("[unit] POST /api/mockup/:name/export/:id/sent: the version and the questions", () => {
  const { mockupsDir, finished, sent } = useSentRoute();

  it("marks the drawn version sent once the saved file is reported, and once, never when no saved file is reported (fails when a drawing the customer never received is marked sent, or one file marks it twice)", async () => {
    let marked = 0;
    const onSaved = () => {
      marked += 1;
      return Promise.resolve();
    };
    const unsaved = await finished([], onSaved);
    const before = marked;
    const saved = await finished([], onSaved);
    await sent(saved, { replies: [] });
    await sent(saved, { replies: [] });
    const stale = await sent(unsaved, { replies: [] });

    expect(before).to.equal(0);
    expect(marked).to.equal(1);
    expect(stale.status).to.equal(404);
  });

  it("stamps sent the questions the saved file holds, never a draft, each with the number it shows written down (fails when a draft is marked sent, or a sent question keeps a number its file does not hold)", async () => {
    const folder = join(mockupsDir(), DESK, "questions");
    const question = (id: number, number: string, status: string) => ({
      id,
      number,
      text: `Question ${id}`,
      status,
      by: "team",
      createdAt: new Date(id).toISOString(),
    });
    await mkdir(folder, { recursive: true });
    for (const stored of [
      question(1_767_000_000_000, "1", "open"),
      question(1_767_000_001_000, "2", "draft"),
      question(1_767_000_002_000, "1", "open"),
    ]) {
      await writeFile(
        join(folder, `${stored.id}.json`),
        JSON.stringify(stored),
      );
    }
    const drawing = await finished([]);

    const answer = await sent(drawing, {
      replies: [],
      questions: [1_767_000_000_000, 1_767_000_001_000, 1_767_000_002_000],
    });
    const read = async (id: number) =>
      storedQuestionSchema.parse(
        JSON.parse(await readFile(join(folder, `${id}.json`), "utf8")),
      );

    expect(answer.data).to.deep.equal({
      sent: [],
      questions: [1_767_000_000_000, 1_767_000_002_000],
    });
    expect(await read(1_767_000_001_000)).to.not.have.property("sentAt");
    const younger = await read(1_767_000_002_000);
    expect(younger.number).to.equal("3");
    expect(younger.sentAt).to.be.a("string");
  });
});
