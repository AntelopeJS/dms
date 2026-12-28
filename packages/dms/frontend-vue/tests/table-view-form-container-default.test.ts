import { ref, shallowRef } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FormContainerType,
  TableRowAction,
} from "../layers/dms-ui/app/entries/composables/table-view/types";
import { fetchClientMock } from "./fixtures/unusedApi";
import { HttpMethod } from "../layers/dms-core/app/types/http";
import { Color } from "../layers/dms-core/app/types/color";
import { interpolateUrl } from "../layers/dms-core/app/utils/url-interpolation";
import { normalizeActionConfig } from "../layers/dms-core/app/utils/row-action-rule-evaluator";
import { useEventedAction } from "../layers/dms-core/app/composables/useEventedAction";

vi.stubGlobal("ref", ref);
vi.stubGlobal("shallowRef", shallowRef);
const { useTableRowActions } =
  await import("../layers/dms-ui/app/entries/composables/table-view/useTableViewRowActions");

type RowActionsConfig = Parameters<typeof useTableRowActions>[0];

interface OpenedModal {
  size?: string;
  componentOptions?: { fetchUrl?: string; submitUrl?: string };
}

const form = {
  componentName: "DmsFormBlock",
  options: {
    componentId: "form",
    pageId: "tasks",
    fetchUrl: "/api/task/get?id={{params.id}}&action=edit",
    submitUrl: "/api/task/edit?id={{params.id}}",
  },
};

const ID = "R&D #1+2";

describe("where a table view opens its forms", () => {
  const openModal = vi.fn<(options: OpenedModal) => { close: () => void }>();
  const navigate = vi.fn();

  beforeEach(() => {
    openModal.mockReset().mockReturnValue({ close: vi.fn() });
    navigate.mockReset().mockResolvedValue(undefined);
    vi.stubGlobal("HttpMethod", HttpMethod);
    vi.stubGlobal("Color", Color);
    vi.stubGlobal("useToast", () => ({ add: vi.fn() }));
    vi.stubGlobal("useApiErrorPresenter", () => ({ presentError: vi.fn() }));
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
      locale: ref("en"),
    }));
    vi.stubGlobal("useConfirm", () => ({ confirm: vi.fn() }));
    vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (value: string) => value,
    }));
    vi.stubGlobal("useModal", () => ({ open: openModal }));
    vi.stubGlobal("useDrawer", () => ({ open: vi.fn() }));
    vi.stubGlobal("useExportJob", () => ({ runJob: vi.fn() }));
    vi.stubGlobal("interpolateUrl", interpolateUrl);
    vi.stubGlobal("navigateDms", navigate);
    vi.stubGlobal("resolveDmsComponent", vi.fn());
    vi.stubGlobal("useDmsRoute", () => ({
      query: { status: "open", other: "1" },
    }));
    vi.stubGlobal("useComponentEvent", () => ({
      sendComponentEvent: vi.fn(),
    }));
    vi.stubGlobal("useEventedAction", useEventedAction);
    vi.stubGlobal("normalizeActionConfig", normalizeActionConfig);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.stubGlobal("ref", ref);
  });

  const rowActions = (formContainer: RowActionsConfig["formContainer"]) =>
    useTableRowActions({
      api: fetchClientMock(),
      location: "/api/task",
      columns: [],
      componentId: "table",
      pageId: "tasks",
      formContainer,
      queryParamFilters: { status: { field: "status" } },
      formPages: {
        new: "/tasks/table/new",
        edit: "/tasks/table/:id/edit",
        view: "/tasks/table/:id/view",
      },
      formComponents: { new: form, edit: form, view: form },
    });

  const openAll = async (formContainer: RowActionsConfig["formContainer"]) => {
    const actions = rowActions(formContainer);
    await actions.newRow();
    await actions.editRow({ id: "7" });
    await actions.openRowById("7", { id: "7" });
    await actions.duplicateRow("7");
  };

  it("opens add, edit, details and duplicate in a modal when formContainer is left out (fails when the default is the page)", async () => {
    await openAll(undefined);

    expect(openModal).toHaveBeenCalledTimes(4);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("opens them in an xl modal when formContainer is left out (fails when the modal takes another default size)", () => {
    rowActions(undefined).createFormContainer({ action: TableRowAction.new });

    expect(openModal.mock.lastCall?.[0].size).toBe("xl");
  });

  it("navigates to the form pages when formContainer is the page, with the table's URL filter for a form that saves (fails when the page container is ignored, or a form forwards no filter)", async () => {
    await openAll({ type: FormContainerType.page });

    const status = "open";
    expect(navigate.mock.calls).toEqual([
      [{ path: "/tasks/table/new", query: { status } }],
      [{ path: "/tasks/table/7/edit", query: { status } }],
      ["/tasks/table/7/view"],
      [{ path: "/tasks/table/new", query: { status, duplicate: "7" } }],
    ]);
    expect(openModal).not.toHaveBeenCalled();
  });

  type RowActions = ReturnType<typeof rowActions>;

  it.each([
    {
      action: "details",
      open: ({ openRowById }: RowActions) => openRowById(ID),
      urls: ["fetchUrl"] as const,
    },
    {
      action: "duplicate",
      open: ({ duplicateRow }: RowActions) => duplicateRow(ID),
      urls: ["fetchUrl"] as const,
    },
    {
      action: "edit",
      open: ({ editRow }: RowActions) => editRow({ id: ID }),
      urls: ["fetchUrl", "submitUrl"] as const,
    },
  ])(
    "names the row in the URLs of its $action form (fails when an id holding & or # cuts them)",
    async ({ open, urls }) => {
      await open(rowActions(undefined));
      const options = openModal.mock.lastCall?.[0].componentOptions;
      const named = urls.map((url) =>
        new URL(options?.[url] ?? "", "http://dms").searchParams.get("id"),
      );
      expect(named).toEqual(urls.map(() => ID));
    },
  );

  it("keeps a named modal as it is", async () => {
    await openAll({ type: FormContainerType.modal });

    expect(openModal).toHaveBeenCalledTimes(4);
    expect(navigate).not.toHaveBeenCalled();
  });
});
