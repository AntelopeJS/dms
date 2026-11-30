import { expect } from "chai";
import {
  createExportJobs,
  type ExportWork,
  type PrintedExport,
} from "../../../mcp/mockup-export/jobs";
import { type MockupName, parseMockupName } from "../../../mockup";

function mockupName(raw: string): MockupName {
  const name = parseMockupName(raw);
  if (name === undefined) throw new Error(`${raw} is not a mockup name`);
  return name;
}

const FLEET = mockupName("fleet-crm");
const PRINTED: PrintedExport = {
  pdf: Buffer.from("%PDF"),
  screens: ["orders", "vehicles"],
  undrawn: ["vehicles"],
  schema: true,
};

/** An export the test drives: it draws a screen, then ends, when told to. */
function controlledWork() {
  let draw: (drawn: number) => void = () => undefined;
  let signal: AbortSignal | undefined;
  let settle: { finish: () => void; fail: (error: Error) => void } | undefined;
  const work: ExportWork = (onDrawn, abort) => {
    draw = onDrawn;
    signal = abort;
    return new Promise<PrintedExport>((resolve, reject) => {
      settle = { finish: () => resolve(PRINTED), fail: reject };
    });
  };
  return {
    work,
    draw: (drawn: number) => draw(drawn),
    finish: () => settle?.finish(),
    fail: (error: Error) => settle?.fail(error),
    aborted: () => signal?.aborted,
  };
}

describe("mockup export jobs", () => {
  it("answers progress while the job runs, then the outcome and the PDF (fails when the request waits for the PDF or progress never moves)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 2, export_.work);
    if (started === undefined) throw new Error("the job did not start");
    expect(jobs.status(FLEET, started.id)).to.deep.equal({
      status: "running",
      drawn: 0,
      total: 2,
    });
    expect(jobs.pdf(FLEET, started.id)).to.equal(undefined);
    export_.draw(1);
    expect(jobs.status(FLEET, started.id)).to.deep.equal({
      status: "running",
      drawn: 1,
      total: 2,
    });
    export_.finish();
    const done = {
      status: "done",
      screens: ["orders", "vehicles"],
      undrawn: ["vehicles"],
      schema: true,
    };
    expect(await started.finished).to.deep.equal(done);
    expect(jobs.status(FLEET, started.id)).to.deep.equal(done);
    expect(jobs.pdf(FLEET, started.id)?.toString()).to.equal("%PDF");
  });

  it("answers the reason a job failed and keeps no PDF (fails when a failed export reads as running or done)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 2, export_.work);
    if (started === undefined) throw new Error("the job did not start");
    export_.fail(new Error("Chromium is not installed"));
    const failed = {
      status: "failed",
      message: "The export could not run: Chromium is not installed",
    };
    expect(await started.finished).to.deep.equal(failed);
    expect(jobs.status(FLEET, started.id)).to.deep.equal(failed);
    expect(jobs.pdf(FLEET, started.id)).to.equal(undefined);
  });

  it("refuses a second export of a mockup while one runs, and starts one once it ended (fails when two exports write one export.pdf)", async () => {
    const jobs = createExportJobs();
    const first = controlledWork();
    const started = jobs.start(FLEET, 2, first.work);
    expect(jobs.start(FLEET, 2, controlledWork().work)).to.equal(undefined);
    expect(
      jobs.start(mockupName("other"), 1, controlledWork().work),
    ).to.not.equal(undefined);
    first.finish();
    await started?.finished;
    const next = jobs.start(FLEET, 2, controlledWork().work);
    if (started === undefined || next === undefined) {
      throw new Error("a job did not start");
    }
    expect(jobs.status(FLEET, started.id)).to.equal(undefined);
    expect(jobs.pdf(FLEET, started.id)).to.equal(undefined);
    expect(jobs.status(FLEET, next.id)?.status).to.equal("running");
  });

  it("knows no job by another mockup's name (fails when a job id alone opens another mockup's PDF)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 1, export_.work);
    if (started === undefined) throw new Error("the job did not start");
    export_.finish();
    await started.finished;
    expect(jobs.status(mockupName("other"), started.id)).to.equal(undefined);
    expect(jobs.pdf(mockupName("other"), started.id)).to.equal(undefined);
  });

  it("aborts the running jobs as the module stops (fails when a capture outlives the module)", () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    jobs.start(FLEET, 2, export_.work);
    jobs.stop();
    expect(export_.aborted()).to.equal(true);
  });
});
