import { ref, type Ref } from "vue";
import { mockupEndpoint } from "../../utils/mockup";
import { type MockupTenancy, tenantOf } from "../../utils/mockupTenancy";

/** What `POST /api/mockup/:name/export.pdf` answers: the PDF. */
interface PdfResponse {
  _data?: Blob;
}

/** Posts the export's options with the user's session (`$authFetch.raw`). */
export type PdfFetch = (
  url: string,
  options: {
    method: "POST";
    body: MockupPdfOptions;
    responseType: "blob";
  },
) => Promise<PdfResponse>;

/** The options the viewer exports with: every page, its open annotations, the data model, and the tenant on screen in SaaS mode. */
export interface MockupPdfOptions {
  annotations: true;
  includeSchema: true;
  saasTenant?: string;
}

interface PdfExportOptions {
  name: string;
  tenancy: Readonly<Ref<MockupTenancy>>;
  fetchRaw: PdfFetch;
  /** Saves the file at `url` under `filename`, as the browser downloads it. */
  save: (url: string, filename: string) => void;
  /** Called when the export fails: the backend refused it, or the browser could not reach it. */
  onFailure: (error: Error) => void;
}

/**
 * The viewer's Export PDF button: asks the backend to print the mockup, as
 * `mockup_export_pdf` does, and saves the PDF it answers. One export runs at
 * a time.
 */
export function useMockupPdfExport(options: PdfExportOptions) {
  const isExporting = ref(false);

  async function run(): Promise<void> {
    if (isExporting.value) return;
    isExporting.value = true;
    const url = mockupEndpoint(options.name, "/export.pdf");
    const tenant = tenantOf(options.tenancy.value);
    try {
      const response = await options.fetchRaw(url, {
        method: "POST",
        body: {
          annotations: true,
          includeSchema: true,
          ...(tenant !== undefined && { saasTenant: tenant }),
        },
        responseType: "blob",
      });
      const objectUrl = URL.createObjectURL(response._data ?? new Blob([]));
      try {
        options.save(objectUrl, `${options.name}.pdf`);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (error) {
      options.onFailure(
        error instanceof Error ? error : new Error(String(error)),
      );
    } finally {
      isExporting.value = false;
    }
  }

  return { isExporting, run };
}
