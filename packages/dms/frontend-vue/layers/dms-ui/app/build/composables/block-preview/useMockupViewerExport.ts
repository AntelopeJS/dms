import type { Ref } from "vue";
import type { MockupPageState } from "../../utils/mockup";
import { saveDownload } from "../../utils/fileDownload";
import {
  type PdfJobView,
  type PdfStartAnswer,
  useMockupPdfExport,
} from "./useMockupPdfExport";

/**
 * The viewer's Export PDF: the mockup printed as `mockup_export_pdf` prints
 * it, through the user's session. A refusal of the export raises a warning,
 * and a failure of its requests is presented as an API error, both under the
 * export's own title; a saved PDF is announced with a success toast, then
 * a warning that names, by their titles in `pages`, the pages it has no
 * picture of.
 */
export function useMockupViewerExport(
  name: string,
  tenant: Readonly<Ref<string | undefined>>,
  pages: Readonly<Ref<readonly MockupPageState[]>>,
) {
  const { t } = useI18n();
  const toast = useToast();
  const { $authFetch } = useAuthFetch();
  const presenter = useApiErrorPresenter();
  return useMockupPdfExport({
    name,
    tenant,
    fetch: {
      start: (url, body) =>
        $authFetch<PdfStartAnswer>(url, { method: "POST", body }),
      status: (url) => $authFetch<PdfJobView>(url),
      download: (url, filename) =>
        saveDownload({ url, filename }, (raw, init) =>
          $authFetch.raw(raw, init),
        ),
    },
    onRefused: (message) =>
      toast.add({
        color: "warning",
        title: t("dms.mockup.export_pdf_failed"),
        description: message,
      }),
    onDone: (undrawn) => {
      toast.add({ color: "success", title: t("dms.mockup.export_pdf_done") });
      if (!undrawn.length) return;
      toast.add({
        color: "warning",
        title: t("dms.mockup.export_pdf_undrawn"),
        description: undrawn
          .map((id) => pages.value.find((page) => page.id === id)?.title ?? id)
          .join(", "),
      });
    },
    onFailure: (error) =>
      presenter.presentError(error, {
        fallbackKey: "dms.mockup.export_pdf_failed",
      }),
  });
}
