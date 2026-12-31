import { expect } from "chai";
import {
  createExportJobs,
  type ExportOutcome,
  type ExportWork,
  type PrintedExport,
  type Ticker,
  UNREAD_JOB_REASON,
} from "../../../mcp/mockup-export";
import { mockupNameSchema } from "../../../mockup";

const FLEET = mockupNameSchema.parse("fleet-crm");
const OTHER = mockupNameSchema.parse("other");
const PRINTED: PrintedExport = {
  screens: ["orders", "vehicles"],
  undrawn: ["vehicles"],
  schema: true,
};

function controlledWork(outcome: ExportOutcome = { printed: PRINTED }) {
  let draw: (drawn: number) => void = () => undefined;
  let signal: AbortSignal | undefined;
  let settle: { finish: () => void; fail: (error: Error) => void } | undefined;
  const work: ExportWork = (onDrawn, abort) => {
    draw = onDrawn;
    signal = abort;
    return new Promise<ExportOutcome>((resolve, reject) => {
      settle = { finish: () => resolve(outcome), fail: reject };
    });
  };
  return {
    work,
    draw: (drawn: number) => draw(drawn),
    finish: () => settle?.finish(),
    fail: (error: Error) => settle?.fail(error),
    aborted: () => signal?.aborted,
    reason: () =>
      signal?.reason instanceof Error ? signal.reason.message : "",
  };
}

/** A ticker the test fires by hand, which counts the jobs it still ticks for. */
function manualTicker() {
  const ticking = new Set<() => void>();
  const ticker: Ticker = (tick) => {
    ticking.add(tick);
    return () => ticking.delete(tick);
  };
  return {
    ticker,
    fire: (times: number) => {
      for (let time = 0; time < times; time += 1) {
        for (const tick of ticking) tick();
      }
    },
    running: () => ticking.size,
  };
}

describe("mockup export jobs", () => {
  it("answers progress while the job runs, then its outcome (fails when the request waits for the PDF or progress never moves)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 2, export_.work);
    if (started === undefined) throw new Error("the job did not start");
    expect(jobs.status(FLEET, started.id)).to.deep.equal({
      status: "running",
      drawn: 0,
      total: 2,
    });
    export_.draw(1);
    expect(jobs.status(FLEET, started.id)).to.deep.equal({
      status: "running",
      drawn: 1,
      total: 2,
    });
    export_.finish();
    const done = { status: "done", ...PRINTED };
    expect(await started.finished).to.deep.equal(done);
    expect(jobs.status(FLEET, started.id)).to.deep.equal(done);
  });

  it("answers the reason a job failed (fails when a failed export reads as running or done)", async () => {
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
  });

  it("refuses a second export of a mockup while one runs, and starts one once it ended (fails when two exports write one export.pdf)", async () => {
    const jobs = createExportJobs();
    const first = controlledWork();
    const started = jobs.start(FLEET, 2, first.work);
    expect(jobs.start(FLEET, 2, controlledWork().work)).to.equal(undefined);
    expect(jobs.start(OTHER, 1, controlledWork().work)).to.not.equal(undefined);
    first.finish();
    await started?.finished;
    const next = jobs.start(FLEET, 2, controlledWork().work);
    if (started === undefined || next === undefined) {
      throw new Error("a job did not start");
    }
    expect(jobs.status(FLEET, started.id)).to.equal(undefined);
    expect(jobs.status(FLEET, next.id)?.status).to.equal("running");
  });

  it("knows no job by another mockup's name (fails when a job id alone opens another mockup's PDF)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 1, export_.work);
    if (started === undefined) throw new Error("the job did not start");
    export_.finish();
    await started.finished;
    expect(jobs.status(OTHER, started.id)).to.equal(undefined);
  });

  it("keeps the pictures of a done job for the viewer, by the job's own id and mockup, and leaves them out of its view (fails when a status answer carries every PNG, or a replaced job's id opens the next one's pictures)", async () => {
    const jobs = createExportJobs();
    const orders = Buffer.from("orders");
    const first = controlledWork({
      printed: PRINTED,
      shots: new Map([["orders", orders]]),
    });
    const started = jobs.start(FLEET, 2, first.work);
    if (started === undefined) throw new Error("the job did not start");
    expect(jobs.shot(FLEET, started.id, "orders")).to.equal(undefined);
    first.finish();
    expect(await started.finished).to.deep.equal({
      status: "done",
      ...PRINTED,
    });
    expect(jobs.shot(FLEET, started.id, "orders")).to.equal(orders);
    expect(jobs.shot(FLEET, started.id, "vehicles")).to.equal(undefined);
    expect(jobs.shot(OTHER, started.id, "orders")).to.equal(undefined);
    const next = controlledWork({ printed: PRINTED });
    const second = jobs.start(FLEET, 2, next.work);
    next.finish();
    await second?.finished;
    expect(jobs.shot(FLEET, started.id, "orders")).to.equal(undefined);
  });

  it("aborts the running jobs as the module stops, and waits until each one ended (fails when a capture outlives the module)", async () => {
    const jobs = createExportJobs();
    const export_ = controlledWork();
    jobs.start(FLEET, 2, export_.work);
    let stopped = false;
    const stopping = jobs.stop().then(() => {
      stopped = true;
    });
    expect(export_.aborted()).to.equal(true);
    await Promise.resolve();
    expect(stopped).to.equal(false);
    export_.fail(new Error("This operation was aborted"));
    await stopping;
    expect(stopped).to.equal(true);
  });
});

describe("mockup export jobs a Studio follows", () => {
  it("stops a polled job once nobody read its status for 10 ticks, with a reason the Studio shows (fails when a left Studio keeps Chromium drawing, or the job stops a tick early)", async () => {
    const ticks = manualTicker();
    const jobs = createExportJobs(ticks.ticker);
    const export_ = controlledWork();
    const started = jobs.start(FLEET, 2, export_.work, { polled: true });
    if (started === undefined) throw new Error("the job did not start");
    ticks.fire(9);
    expect(export_.aborted()).to.equal(false);
    ticks.fire(1);
    expect(export_.aborted()).to.equal(true);
    export_.fail(new Error(export_.reason()));
    expect(await started.finished).to.deep.equal({
      status: "failed",
      message: `The export could not run: ${UNREAD_JOB_REASON}`,
    });
    expect(ticks.running()).to.equal(0);
  });

  it("keeps a polled job read once a minute, as a hidden tab reads it, and a job its caller awaits unread (fails when a hidden tab or mockup_export_pdf loses its export)", async () => {
    const ticks = manualTicker();
    const jobs = createExportJobs(ticks.ticker);
    const polled = controlledWork();
    const read = jobs.start(FLEET, 2, polled.work, { polled: true });
    const awaited = controlledWork();
    jobs.start(OTHER, 2, awaited.work);
    if (read === undefined) throw new Error("the job did not start");
    for (let minute = 0; minute < 30; minute += 1) {
      ticks.fire(2);
      jobs.status(FLEET, read.id);
    }
    expect(polled.aborted()).to.equal(false);
    expect(awaited.aborted()).to.equal(false);
    polled.finish();
    awaited.finish();
    await read.finished;
    expect(ticks.running()).to.equal(0);
  });
});
