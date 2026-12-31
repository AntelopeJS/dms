import { beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, ref } from "vue";
import {
  type PdfFetch,
  type PdfJobView,
  type PdfProgress,
  type PdfStartAnswer,
  useMockupPdfExport,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupPdfExport";

const saved: string[] = [];
const JOB_URL = "/api/mockup/fleet-crm/export/job-1";

/** A backend whose job answers `views` in turn, the last one for every later read. */
function backend(start: PdfStartAnswer, views: PdfJobView[]) {
  const reads = [...views];
  return {
    start: vi.fn<PdfFetch["start"]>(() => Promise.resolve(start)),
    status: vi.fn<PdfFetch["status"]>(() => {
      const view = reads.length > 1 ? reads.shift() : reads[0];
      return view === undefined
        ? Promise.reject(new Error("no job"))
        : Promise.resolve(view);
    }),
    download: vi.fn<PdfFetch["download"]>((_url, filename) => {
      saved.push(filename);
      return Promise.resolve();
    }),
  };
}

function exporter(
  tenant: string | undefined,
  fetch: PdfFetch,
  wait: (ms: number) => Promise<void> = () => Promise.resolve(),
) {
  const failures: unknown[] = [];
  const refusals: string[] = [];
  const done: string[] = [];
  const scope = effectScope();
  const pdf = scope.run(() =>
    useMockupPdfExport({
      name: "fleet-crm",
      tenant: ref(tenant),
      fetch,
      onRefused: (message) => refusals.push(message),
      onFailure: (error) => failures.push(error),
      onDone: (undrawn) =>
        done.push([saved.join(), ...undrawn].join(" undrawn ")),
      wait,
    }),
  );
  if (pdf === undefined) throw new Error("the scope ran nothing");
  return { pdf, failures, refusals, done, scope };
}

describe("the viewer's Export PDF button", () => {
  beforeEach(() => {
    saved.length = 0;
  });

  it("starts the job with annotations, the schema and the tenant on screen, reads its progress, then saves <name>.pdf (fails when it waits on one request or drops the SaaS tenant)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [
      { status: "running", drawn: 0, total: 77 },
      { status: "running", drawn: 40, total: 77 },
      { status: "done" },
    ]);
    const seen: (PdfProgress | undefined)[] = [];
    const { pdf } = exporter("acme", api, () => {
      seen.push(pdf.progress.value);
      return Promise.resolve();
    });
    await pdf.run();
    expect(api.start).toHaveBeenCalledWith("/api/mockup/fleet-crm/export", {
      annotations: true,
      includeSchema: true,
      saasTenant: "acme",
    });
    expect(api.status).toHaveBeenCalledWith(JOB_URL);
    expect(seen).toEqual([
      { drawn: 0, total: 77 },
      { drawn: 40, total: 77 },
    ]);
    expect(api.download).toHaveBeenCalledWith(
      `${JOB_URL}/pdf`,
      "fleet-crm.pdf",
    );
    expect(saved).toEqual(["fleet-crm.pdf"]);
    expect(pdf.isExporting.value).toBe(false);
    expect(pdf.progress.value).toBeUndefined();
  });

  it("announces the PDF once, after it was saved (fails when onDone runs before the download, runs twice, or never runs)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [
      { status: "running", drawn: 1, total: 2 },
      { status: "done" },
    ]);
    const { pdf, done } = exporter(undefined, api);
    await pdf.run();
    expect(done).toEqual(["fleet-crm.pdf"]);
  });

  it("names, once the PDF was saved, the pages it has no picture of (fails when a page the export could not draw goes unsaid)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [
      { status: "done", screens: ["home", "devis"], undrawn: ["devis"] },
    ]);
    const { pdf, done } = exporter(undefined, api);
    await pdf.run();
    expect(done).toEqual(["fleet-crm.pdf undrawn devis"]);
  });

  it("announces nothing when the download fails (fails when onDone runs on a download that threw)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [{ status: "done" }]);
    api.download.mockRejectedValue(new Error("blocked"));
    const { pdf, done, failures } = exporter(undefined, api);
    await pdf.run();
    expect(failures).toHaveLength(1);
    expect(done).toEqual([]);
  });
});

describe("the viewer's Export PDF button, refused, failing or left", () => {
  beforeEach(() => {
    saved.length = 0;
  });

  it("sends no tenant in single-tenant mode (fails when a stale tenant draws the pages in SaaS mode)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [{ status: "done" }]);
    const { pdf } = exporter(undefined, api);
    await pdf.run();
    expect(api.start.mock.calls[0]?.[1]).toEqual({
      annotations: true,
      includeSchema: true,
    });
  });

  it("shows the reason the backend refused the export, and saves nothing (fails when the toast shows a generic error)", async () => {
    const reason =
      'No tenant of the spec\'s fixtures.tenants has the id "nope". Its tenants: acme, globex.';
    const api = backend({ ok: false, message: reason }, []);
    const { pdf, refusals, failures, done } = exporter("nope", api);
    await pdf.run();
    expect(refusals).toEqual([reason]);
    expect(done).toEqual([]);
    expect(failures).toEqual([]);
    expect(api.status).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
  });

  it("shows the reason the job failed, and saves nothing (fails when a failed job downloads an error as the PDF)", async () => {
    const reason = "The export could not run: Chromium is not installed";
    const api = backend({ ok: true, id: "job-1" }, [
      { status: "running", drawn: 3, total: 77 },
      { status: "failed", message: reason },
    ]);
    const { pdf, refusals, done } = exporter(undefined, api);
    await pdf.run();
    expect(refusals).toEqual([reason]);
    expect(done).toEqual([]);
    expect(api.download).not.toHaveBeenCalled();
    expect(saved).toEqual([]);
    expect(pdf.isExporting.value).toBe(false);
  });

  it("reports a request that failed and saves nothing (fails when an unreachable job leaves the button spinning)", async () => {
    const api = backend({ ok: true, id: "job-1" }, []);
    api.status.mockRejectedValue(new Error("404"));
    const { pdf, failures, done } = exporter(undefined, api);
    await pdf.run();
    expect(failures).toHaveLength(1);
    expect(done).toEqual([]);
    expect(saved).toEqual([]);
    expect(pdf.isExporting.value).toBe(false);
  });

  it("stops reading the job once the viewer is left (fails when a closed viewer still downloads the PDF)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [
      { status: "running", drawn: 1, total: 77 },
      { status: "done" },
    ]);
    const { pdf, scope } = exporter(undefined, api, () => {
      scope.stop();
      return Promise.resolve();
    });
    await pdf.run();
    expect(api.status).toHaveBeenCalledTimes(1);
    expect(saved).toEqual([]);
  });

  it("saves nothing when the viewer is left while the last read is in flight (fails when a closed viewer downloads the PDF the job just ended with)", async () => {
    const api = backend({ ok: true, id: "job-1" }, [{ status: "done" }]);
    const { pdf, scope, done } = exporter(undefined, api);
    api.status.mockImplementation(() => {
      scope.stop();
      return Promise.resolve({ status: "done" });
    });
    await pdf.run();
    expect(api.download).not.toHaveBeenCalled();
    expect(done).toEqual([]);
  });

  it("runs one export at a time (fails when a double click prints twice)", async () => {
    let finish: () => void = () => undefined;
    const api = backend({ ok: true, id: "job-1" }, [{ status: "done" }]);
    api.start.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ ok: true, id: "job-1" });
        }),
    );
    const { pdf } = exporter(undefined, api);
    const first = pdf.run();
    await pdf.run();
    finish();
    await first;
    expect(api.start).toHaveBeenCalledTimes(1);
  });
});
