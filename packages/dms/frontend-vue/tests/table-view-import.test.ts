import "./helpers/table-runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computed, isVNode, ref, shallowRef, type VNode } from "vue";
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

vi.stubGlobal("shallowRef", shallowRef);
const { useTableViewRowCommands } =
  await import("../layers/dms-ui/app/build/composables/table-view/tableViewActions");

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
  description: string | (() => VNode);
  duration: number;
}

const api = vi.fn();
const toast = { add: vi.fn((_shown: ShownToast) => ({ id: "toast" })) };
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

/** The lines of the list a toast's description draws. */
function shownLines(description: ShownToast["description"]): string[] {
  if (isString(description)) return [description];
  const { children } = description();
  if (!Array.isArray(children)) throw new Error("The description has no list");
  return children.map((child) =>
    isVNode(child) && isString(child.children) ? child.children : "",
  );
}

function lastToast() {
  const [payload] = toast.add.mock.calls.at(-1) ?? [];
  if (!payload) throw new Error("No toast was shown");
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
  vi.stubGlobal("useI18n", () => ({ t }));
  vi.stubGlobal("useTranslation", useTranslation);
  vi.stubGlobal("getPluginI18n", () => ({ i18n: i18n.global }));
  vi.stubGlobal("useApiErrorPresenter", () => ({ presentError }));
  vi.stubGlobal("computed", computed);
  vi.stubGlobal(
    "useTableViewImport",
    (options: Parameters<typeof useTableViewImport>[0]) =>
      useTableViewImport({ ...options, dialog }),
  );
  vi.stubGlobal("useTableViewExport", () => ({ exportTable: vi.fn() }));
  vi.stubGlobal("Color", Color);
});

afterEach(() => {
  vi.unstubAllGlobals();
  api.mockReset();
  toast.add.mockClear();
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

  it("lists the first 20 refusals by line, column and reason, counts the rest and leaves the table alone: a toast that hides the reasons, or an import that refreshes after a refusal, does not", async () => {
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

    const shown = lastToast();
    expect(shown.color).to.equal(Color.error);
    expect(shown.title).to.equal(
      "The file was refused and no row was created. Problems found: 25.",
    );
    const lines = shownLines(shown.description);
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
    expect(onImported).not.toHaveBeenCalled();
  });
});

describe("the table view's menu", () => {
  function menuItems(served: { export: boolean; import: boolean }) {
    const { customNavItems } = useTableViewRowCommands({
      configuration: {
        enableTableExport: served.export,
        enableTableImport: served.import,
        location: LOCATION,
        tableProps: ref({}),
        archiveMode: false,
      },
      tabs: { t },
      urlFilters: { rowSelect: ref({}) },
      rowActions: {
        deleteRowsAction: vi.fn(),
        archiveRowsAction: vi.fn(),
        restoreRowsAction: vi.fn(),
      },
      filterState: { showArchived: ref(false) },
      deferred: { handleExportTable: vi.fn() },
      refresh: { refreshAfterWrite: vi.fn() },
    });
    return customNavItems.value;
  }

  it("offers Import data beside Export data when the import is served: a menu that never reads the flag does not", () => {
    const items = menuItems({ export: true, import: true });
    expect(items.map((item) => item.label)).to.deep.equal([
      "Export data",
      "Import data",
    ]);
    expect(items[1]?.icon).to.equal("i-ph-upload-simple");
  });

  it("leaves Import data out when the import is not served", () => {
    const items = menuItems({ export: true, import: false });
    expect(items.map((item) => item.label)).to.deep.equal(["Export data"]);
  });

  it("opens the file picker when Import data is selected", () => {
    const [item] = menuItems({ export: false, import: true });
    item?.onSelect();
    expect(dialog.opened).to.equal(1);
  });
});
