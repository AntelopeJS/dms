import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ref } from "vue";
import {
  type PdfFetch,
  useMockupPdfExport,
} from "../layers/dms-ui/app/entries/composables/block-preview/useMockupPdfExport";
import type { MockupTenancy } from "../layers/dms-ui/app/entries/utils/mockupTenancy";

const saved: string[] = [];

function exporter(tenancy: MockupTenancy, fetchRaw: PdfFetch) {
  const failures: unknown[] = [];
  const pdf = useMockupPdfExport({
    name: "fleet-crm",
    tenancy: ref(tenancy),
    fetchRaw,
    save: (_url, filename) => saved.push(filename),
    onFailure: (error) => failures.push(error),
  });
  return { pdf, failures };
}

describe("the viewer's Export PDF button", () => {
  beforeEach(() => {
    saved.length = 0;
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:pdf",
      revokeObjectURL: () => undefined,
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts the export with annotations, the schema and the tenant on screen, then saves <name>.pdf (fails when it downloads without asking the backend, or drops the SaaS tenant)", async () => {
    const fetchRaw = vi.fn<PdfFetch>(() =>
      Promise.resolve({ _data: new Blob(["%PDF"]) }),
    );
    const { pdf } = exporter({ mode: "saas", tenant: "acme" }, fetchRaw);
    await pdf.run();
    expect(fetchRaw).toHaveBeenCalledWith("/api/mockup/fleet-crm/export.pdf", {
      method: "POST",
      body: { annotations: true, includeSchema: true, saasTenant: "acme" },
      responseType: "blob",
    });
    expect(saved).toEqual(["fleet-crm.pdf"]);
    expect(pdf.isExporting.value).toBe(false);
  });

  it("sends no tenant in single-tenant mode (fails when a stale tenant draws the pages in SaaS mode)", async () => {
    const fetchRaw = vi.fn<PdfFetch>(() => Promise.resolve({}));
    const { pdf } = exporter({ mode: "single" }, fetchRaw);
    await pdf.run();
    expect(fetchRaw.mock.calls[0]?.[1].body).toEqual({
      annotations: true,
      includeSchema: true,
    });
  });

  it("reports a refused export and saves nothing (fails when an error answer is saved as the PDF)", async () => {
    const { pdf, failures } = exporter({ mode: "single" }, () =>
      Promise.reject(new Error("400")),
    );
    await pdf.run();
    expect(failures).toHaveLength(1);
    expect(saved).toEqual([]);
    expect(pdf.isExporting.value).toBe(false);
  });

  it("runs one export at a time (fails when a double click prints twice)", async () => {
    let finish: () => void = () => undefined;
    const fetchRaw = vi.fn<PdfFetch>(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({});
        }),
    );
    const { pdf } = exporter({ mode: "single" }, fetchRaw);
    const first = pdf.run();
    await pdf.run();
    finish();
    await first;
    expect(fetchRaw).toHaveBeenCalledTimes(1);
  });
});
