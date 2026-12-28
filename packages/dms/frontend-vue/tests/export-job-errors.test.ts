// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ref } from "vue";
import { useEventedAction } from "../layers/dms-core/app/composables/useEventedAction";
import { TableViewEvents } from "../layers/dms-ui/app/composables/table-view/types";
import { useTableViewExport } from "../layers/dms-ui/app/composables/table-view/useTableViewExport";
import { useExportJob } from "../layers/dms-ui/app/composables/useExportJob";
import { requestRefusal } from "./helpers/api-error-runtime";
import { defined } from "./helpers/defined";

const add = vi.fn(() => ({ id: "export" }));
interface ToastUpdate {
  actions: Array<{ label: string; onClick: () => void }>;
}

const update = vi.fn<(id: string, payload: ToastUpdate) => void>();
const remove = vi.fn();
const authFetch = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("SSR", false);
  const toasts = ref([{ id: "export" }]);
  vi.stubGlobal("useToast", () => ({ add, remove, update, toasts }));
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: authFetch }));
  vi.stubGlobal("Color", { info: "info", success: "success" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each([
  [
    JSON.stringify({ status: 500, body: "Failed to upload export: HTTP 403" }),
    "dms.table.export.error_title",
  ],
  [
    JSON.stringify({ status: 500, body: { message: "error.read_only_demo" } }),
    "error.read_only_demo",
  ],
  [
    JSON.stringify({ status: 500, body: { debug: "private" } }),
    "dms.table.export.error_title",
  ],
  ['{"status":500,broken', "dms.table.export.error_title"],
])(
  "replaces progress with a resolved stored failure, never the envelope %s",
  async (error, title) => {
    authFetch
      .mockResolvedValueOnce({ jobId: "job" })
      .mockResolvedValueOnce({ status: "failed", error });
    const job = useExportJob().runJob({ startUrl: "/export/start" });
    await vi.advanceTimersByTimeAsync(400);
    await job;
    expect(add).toHaveBeenCalledOnce();
    expect(update).toHaveBeenCalledExactlyOnceWith(
      "export",
      expect.objectContaining({
        title,
        color: "error",
        description: undefined,
      }),
    );
    const [id, payload] = defined(update.mock.calls[0]);
    expect(id).toBe("export");
    expect(defined(payload.actions[0]).label).toBe("dms.table.export.retry");
    authFetch.mockRejectedValueOnce(requestRefusal());
    defined(payload.actions[0]).onClick();
    await vi.advanceTimersByTimeAsync(0);
    expect(authFetch).toHaveBeenCalledTimes(3);
    expect(remove).toHaveBeenCalledWith("export");
    expect(update).toHaveBeenLastCalledWith(
      "export",
      expect.objectContaining({
        title: "error.read_only_demo",
        color: "warning",
      }),
    );
  },
);

it("removes progress when starting the export is cancelled", async () => {
  authFetch.mockRejectedValueOnce(new DOMException("Aborted", "AbortError"));
  await useExportJob().runJob({ startUrl: "/export/start" });
  expect(add).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledWith("export");
  expect(update).not.toHaveBeenCalled();
});

it("asks for the status one request at a time, so the failure is the last thing shown (fails when polls overlap and an older running answer comes after the failure)", async () => {
  const slow = Promise.withResolvers<{ status: string; progress: number }>();
  authFetch
    .mockResolvedValueOnce({ jobId: "job" })
    .mockReturnValueOnce(slow.promise)
    .mockResolvedValueOnce({ status: "failed", progress: 0 });
  const job = useExportJob().runJob({ startUrl: "/export/start" });
  await vi.advanceTimersByTimeAsync(1000);
  slow.resolve({ status: "running", progress: 40 });
  await vi.advanceTimersByTimeAsync(400);
  await job;
  expect(update).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenLastCalledWith(
    "export",
    expect.objectContaining({ color: "error" }),
  );
});

it("sends ExportError, with the reason, for a table export that failed, and resolves once the toast shows it (fails when the table view says ExportSuccess)", async () => {
  const sendComponentEvent = vi.fn();
  for (const [name, value] of Object.entries({
    ref,
    useComponentEvent: () => ({ sendComponentEvent }),
    useEventedAction,
    useExportJob,
    TableViewEvents,
  }))
    vi.stubGlobal(name, value);
  authFetch
    .mockResolvedValueOnce({ jobId: "job" })
    .mockResolvedValueOnce({ status: "failed", error: "boom" });
  const query = { offset: 0, limit: 10 };
  const exported = useTableViewExport({ componentId: "orders" }).exportTable(
    "/orders",
    query,
  );
  await vi.advanceTimersByTimeAsync(400);
  await expect(exported).resolves.toBeUndefined();
  expect(sendComponentEvent.mock.calls).toEqual([
    [TableViewEvents.EXPORT, "orders", { query, ids: undefined }],
    [
      TableViewEvents.EXPORT_ERROR,
      "orders",
      { query, ids: undefined, error: "boom" },
    ],
  ]);
  expect(update).toHaveBeenCalledOnce();
});

it("follows and downloads a job started at a URL with a query (fails when the selected rows' ids stay in the status and download addresses)", async () => {
  const raw = vi.fn().mockRejectedValue(new DOMException("", "AbortError"));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: Object.assign(authFetch, { raw }),
  }));
  authFetch
    .mockResolvedValueOnce({ jobId: "job" })
    .mockResolvedValueOnce({ status: "completed", progress: 100 });
  const job = useExportJob().runJob({
    startUrl: "/orders/export/start?ids=a&ids=b/start#top",
  });
  await vi.advanceTimersByTimeAsync(400);
  await job;
  expect(authFetch).toHaveBeenLastCalledWith("/orders/export/status/job");
  expect(raw.mock.calls[0]?.[0]).toBe("/orders/export/download/job");
});
