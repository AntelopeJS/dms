import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getRegisteredRoutes,
  UnregisterRoute,
} from "@antelopejs/interface-api";
import type { AxiosInstance } from "axios";
import { expect } from "chai";
import { type ExportOutcome, exportJobs } from "../../../mcp/mockup-export";
import { registerMockupExportRoute } from "../../../mcp/mockup-export/route";
import { mockupNameSchema } from "../../../mockup";
import { authorizedClient, registerUser } from "../../helpers/auth";
import { MOCKUP_API } from "../../helpers/mockup-routes";

const DESK = mockupNameSchema.parse("desk");
const PRINTED = { screens: ["home"], undrawn: [], schema: false };
const STORED_PDF = "%PDF-1.7 of an earlier export";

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
    registerMockupExportRoute(mockupsDir);
  });

  after(async () => {
    exportRouteIds().forEach(UnregisterRoute);
    await exportJobs.stop();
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
