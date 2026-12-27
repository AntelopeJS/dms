import { useFileDialog } from "@vueuse/core";
import { h } from "vue";
import { z } from "zod";
import { Color } from "../../../../dms-core/app/types/color";

/** The most refusals the notice of a refused import lists; the rest are counted. */
export const MAX_SHOWN_IMPORT_REFUSALS = 20;

const SUCCESS_DURATION_MS = 5000;
const CSV_ACCEPT = ".csv,text/csv";

const MessageParams = z.record(z.string(), z.union([z.string(), z.number()]));

/**
 * One reason the server refused an import file: the line it sits on (the
 * header is line 1), the column when one cell is at fault, and a translation
 * key with its parameters.
 */
const ImportRefusal = z.object({
  row: z.number(),
  column: z.string().optional(),
  reason: z.string(),
  params: MessageParams.optional(),
});

/** The answer of a refused import: the message key, and every refusal. */
const ImportRefusedFailure = z.object({
  data: z.object({
    message: z.string().optional(),
    params: MessageParams.optional(),
    refusals: z.array(ImportRefusal),
  }),
});

const ImportCreated = z.object({ created: z.number() });

export type TableImportRefusal = z.infer<typeof ImportRefusal>;

/** The files a picker answers: the one the user chose, when they chose one. */
interface PickedFiles {
  item(index: number): File | null;
}

/** A file picker: opened on demand, it tells when a file was chosen. */
export interface FileDialog {
  open(): void;
  onChange(handler: (files: PickedFiles | null) => void | Promise<void>): void;
}

interface UseTableViewImportOptions {
  /** The table view's data route; the file is posted to `<location>/import`. */
  location: string;
  /** Runs once the rows are created, to show them. */
  onImported: () => void | Promise<void>;
  /** The picker of the file; the browser's own file dialog when left out. */
  dialog?: FileDialog;
}

/**
 * The import of a CSV file into a table view: a file picker, the upload to
 * `<location>/import`, and the notice of what came of it. A refused file
 * lists its first {@link MAX_SHOWN_IMPORT_REFUSALS} refusals by line, column
 * and reason, and counts the rest.
 */
export const useTableViewImport = (options: UseTableViewImportOptions) => {
  const { $authFetch } = useAuthFetch();
  const toast = useToast();
  const { confirm } = useConfirm();
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  const presenter = useApiErrorPresenter();

  function refusalLine(refusal: TableImportRefusal): string {
    const reason = processI18n(refusal.reason, refusal.params);
    return refusal.column === undefined
      ? t("dms.table.import.refusal_line", { row: refusal.row, reason })
      : t("dms.table.import.refusal_line_column", {
          row: refusal.row,
          column: refusal.column,
          reason,
        });
  }

  async function showRefused({
    data,
  }: z.infer<typeof ImportRefusedFailure>): Promise<void> {
    const lines = data.refusals
      .slice(0, MAX_SHOWN_IMPORT_REFUSALS)
      .map(refusalLine);
    const hidden = data.refusals.length - lines.length;
    if (hidden > 0) {
      lines.push(t("dms.table.import.refusals_more", { count: hidden }));
    }
    await confirm({
      title: data.message
        ? processI18n(data.message, data.params)
        : t("dms.table.import.error_title"),
      color: "error",
      icon: "i-ph-warning-circle",
      blocked: true,
      body: () =>
        h(
          "div",
          lines.map((line) => h("p", line)),
        ),
    });
  }

  async function importFile(file: File): Promise<void> {
    try {
      const csv = await file.text();
      const { created } = ImportCreated.parse(
        await $authFetch(`${options.location}/import`, {
          method: "POST",
          body: csv,
          headers: { "Content-Type": "text/csv" },
        }),
      );
      toast.add({
        color: Color.success,
        icon: "i-ph-check-circle",
        title: t("dms.table.import.success_title"),
        description: t(
          "dms.table.import.success_message",
          { count: created },
          created,
        ),
        duration: SUCCESS_DURATION_MS,
      });
      await options.onImported();
    } catch (error) {
      const refused = ImportRefusedFailure.safeParse(error);
      if (refused.success) {
        await showRefused(refused.data);
        return;
      }
      presenter.presentError(error, {
        fallbackKey: "dms.table.import.error_title",
      });
    }
  }

  const dialog =
    options.dialog ??
    useFileDialog({ accept: CSV_ACCEPT, multiple: false, reset: true });
  dialog.onChange(async (files) => {
    const file = files?.item(0);
    if (file) await importFile(file);
  });

  return { openImport: () => dialog.open(), importFile };
};
