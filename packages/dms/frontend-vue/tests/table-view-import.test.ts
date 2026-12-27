import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isVNode, type VNode } from "vue";
import { createI18n } from "vue-i18n";
import { Color } from "../layers/dms-core/app/types/color";
import { useTranslation } from "../layers/dms-core/app/composables/translation/useTranslation";
import { isObject, isString } from "../layers/dms-core/app/utils/type-check";
import core from "../layers/dms-core/app/entries/i18n/locales/core-en-GB.json";
import ui from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import {
  type FileDialog,
  MAX_SHOWN_IMPORT_REFUSALS,
  useTableViewImport,
} from "../layers/dms-ui/app/composables/table-view/useTableViewImport";
import { tableTransferItems } from "../layers/dms-ui/app/composables/table-view/tableTransferItems";

const LOCATION = "/api/orders";

type Messages = { [key: string]: string | Messages };
const merge = (target: Messages, source: Messages): Messages => {
  for (const [key, value] of Object.entries(source)) {
    const current = Object.hasOwn(target, key) ? target[key] : undefined;
    target[key] =
      isObject(current) && isObject(value)
        ? merge({ ...current }, value)
        : value;
  }
  return target;
};

const i18n = createI18n({
  legacy: false,
  locale: "en",
  missingWarn: false,
  fallbackWarn: false,
  messages: { en: merge(merge({}, core), ui) },
});
const { t } = i18n.global;

type ChosenHandler = Parameters<FileDialog["onChange"]>[0];

/** A file picker the test drives: it records its opening and answers a file on demand. */
class FakeDialog implements FileDialog {
  opened = 0;
  private handler: ChosenHandler | undefined;

  open(): void {
    this.opened += 1;
  }

  onChange(handler: ChosenHandler): void {
    this.handler = handler;
  }

  async choose(file: File): Promise<void> {
    await this.handler?.({ item: () => file });
  }
}

interface RefusedBody {
  message: string;
  params?: Record<string, string | number>;
  refusals?: {
    row: number;
    column?: string;
    reason: string;
    params?: Record<string, string | number>;
  }[];
}

/** A toast as the import shows it. */
interface ShownToast {
  color: string;
  icon: string;
  title: string;
  description: string;
  duration: number;
}

/** The dialog the import opens to explain a refused file. */
interface ShownDialog {
  title: string;
  color: string;
  icon: string;
  blocked: boolean;
  body: () => VNode;
}

const api = vi.fn();
const toast = { add: vi.fn((_shown: ShownToast) => ({ id: "toast" })) };
const confirm = vi.fn(async (_shown: ShownDialog) => true);
const presentError = vi.fn();
const onImported = vi.fn();
let dialog = new FakeDialog();

function fetchError(status: number, data: RefusedBody) {
  return Object.assign(new Error(`[POST] "${LOCATION}/import": ${status}`), {
    name: "FetchError",
    statusCode: status,
    data,
  });
}

/** The lines of the list a dialog's body draws. */
function shownLines(body: ShownDialog["body"]): string[] {
  const { children } = body();
  if (!Array.isArray(children)) throw new Error("The body has no list");
  return children.map((child) =>
    isVNode(child) && isString(child.children) ? child.children : "",
  );
}

function lastToast() {
  const [payload] = toast.add.mock.calls.at(-1) ?? [];
  if (!payload) throw new Error("No toast was shown");
  return payload;
}

function lastDialog() {
  const [payload] = confirm.mock.calls.at(-1) ?? [];
  if (!payload) throw new Error("No dialog was opened");
  return payload;
}

const csvFile = (text: string) =>
  new File([text], "orders.csv", { type: "text/csv" });

const importer = () =>
  useTableViewImport({ location: LOCATION, onImported, dialog });

beforeEach(() => {
  dialog = new FakeDialog();
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: api }));
  vi.stubGlobal("useToast", () => toast);
  vi.stubGlobal("useConfirm", () => ({ confirm }));
  vi.stubGlobal("useI18n", () => ({ t }));
  vi.stubGlobal("useTranslation", useTranslation);
  vi.stubGlobal("getPluginI18n", () => ({ i18n: i18n.global }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  vi.stubGlobal("Color", Color);
});

afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
  toast.add.mockClear();
  confirm.mockClear();
  presentError.mockReset();
  onImported.mockReset();
});

describe("the import of a CSV file into a table view", () => {
  it("posts the picked file as text/csv to the table's import route and refreshes the table: an import that never refreshes leaves the new rows unseen", async () => {
    api.mockResolvedValue({ created: 2, ids: ["a", "b"] });

    await importer().importFile(csvFile("reference\nA\nB"));

    expect(api).toHaveBeenCalledExactlyOnceWith(`${LOCATION}/import`, {
      method: "POST",
      body: "reference\nA\nB",
      headers: { "Content-Type": "text/csv" },
    });
    expect(onImported).toHaveBeenCalledOnce();
    expect(lastToast()).toMatchObject({
      color: Color.success,
      title: "Import completed",
      description: "2 rows created",
    });
  });

  it("imports the file the picker answers: a picker wired to nothing never imports", async () => {
    api.mockResolvedValue({ created: 1, ids: ["a"] });
    importer();

    await dialog.choose(csvFile("reference\nA"));

    expect(api).toHaveBeenCalledOnce();
    expect(onImported).toHaveBeenCalledOnce();
  });

  it("lists the first 20 refusals by line, column and reason, counts the rest and leaves the table alone: a notice that hides the reasons, wears the error colour's delete icon, or refreshes after a refusal, does not", async () => {
    const refusals = Array.from(
      { length: MAX_SHOWN_IMPORT_REFUSALS + 5 },
      (_, index) =>
        index === 0
          ? {
              row: 3,
              column: "total",
              reason: "$dms.refusals.table.import_too_many_decimals",
              params: { currency: "EUR", decimals: 2 },
            }
          : {
              row: index + 3,
              reason: "$dms.refusals.table.import_malformed_csv",
            },
    );
    api.mockRejectedValue(
      fetchError(400, {
        message: "$dms.refusals.table.import_refused",
        params: { count: refusals.length },
        refusals,
      }),
    );

    await importer().importFile(csvFile("reference,total\nA,12.345"));

    const shown = lastDialog();
    expect(shown.color).to.equal("error");
    expect(shown.icon).to.equal("i-ph-warning-circle");
    expect(shown.blocked).to.equal(true);
    expect(shown.title).to.equal(
      "The file was refused and no row was created. Problems found: 25.",
    );
    const lines = shownLines(shown.body);
    expect(lines).to.have.length(MAX_SHOWN_IMPORT_REFUSALS + 1);
    expect(lines[0]).to.equal(
      "Line 3, total: More decimals than EUR allows (2).",
    );
    expect(lines[1]).to.equal("Line 4: This line is not valid CSV.");
    expect(lines.at(-1)).to.equal("and 5 more");
    expect(onImported).not.toHaveBeenCalled();
    expect(presentError).not.toHaveBeenCalled();
  });

  it("hands a failure that names no refusals to the error presenter, as the other table writes do", async () => {
    const forbidden = fetchError(403, {
      message: "$dms.refusals.permissions.missing_permission",
    });
    api.mockRejectedValue(forbidden);

    await importer().importFile(csvFile("reference\nA"));

    expect(presentError).toHaveBeenCalledExactlyOnceWith(forbidden, {
      fallbackKey: "dms.table.import.error_title",
    });
    expect(toast.add).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(onImported).not.toHaveBeenCalled();
  });
});

describe("a picked file the browser cannot read", () => {
  it("is told to the user and posts nothing (fails when the read sits outside the handled failures)", async () => {
    const unreadable = new DOMException("gone", "NotReadableError");
    const file = csvFile("reference\nA");
    file.text = () => Promise.reject(unreadable);
    importer();

    await dialog.choose(file);

    expect(presentError).toHaveBeenCalledExactlyOnceWith(unreadable, {
      fallbackKey: "dms.table.import.error_title",
    });
    expect(api).not.toHaveBeenCalled();
  });
});

describe("the table view's export and import menu", () => {
  const exportTable = vi.fn();

  function menuItems(served: { export: boolean; import: boolean }) {
    const { openImport } = importer();
    return tableTransferItems({
      canExport: served.export,
      canImport: served.import,
      t: (key) => t(key),
      onExport: exportTable,
      onImport: openImport,
    });
  }

  it("offers Import data beside Export data when the import is served: a menu that never reads the flag does not", () => {
    const items = menuItems({ export: true, import: true });
    expect(items.map((item) => item.label)).to.deep.equal([
      "Export data",
      "Import data",
    ]);
    expect(items[1]?.icon).to.equal("i-ph-upload-simple");
  });

  it("leaves Import data out when the import is not served, and Export data out when the export is not", () => {
    expect(
      menuItems({ export: true, import: false }).map((item) => item.label),
    ).to.deep.equal(["Export data"]);
    expect(
      menuItems({ export: false, import: true }).map((item) => item.label),
    ).to.deep.equal(["Import data"]);
  });

  it("opens the file picker when Import data is selected, and runs the export when Export data is", async () => {
    const [exporting, importing] = menuItems({ export: true, import: true });
    await exporting?.onSelect();
    expect(exportTable).toHaveBeenCalledOnce();
    expect(dialog.opened).to.equal(0);
    await importing?.onSelect();
    expect(dialog.opened).to.equal(1);
  });
});
