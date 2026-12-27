// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { host, mountForm, t, unmountForm } from "./helpers/form-runtime";
import { engine } from "./helpers/api-data-runtime";
import { deferred } from "./helpers/block-save-harness";
import { openForm, settle, textField } from "./helpers/live-form";

interface WireRowEvent {
  type: string;
  payload: { ids: string | string[] | number[] };
  actorId: string | null;
}

type Delivered = WireRowEvent | null | undefined;

let deliver: (event: Delivered) => void;

beforeEach(() => {
  vi.stubGlobal(
    "useRealtimeTopic",
    (_topic: string, handler: (event: Delivered) => void) => {
      deliver = handler;
    },
  );
});

async function openRowForm() {
  await engine.setupFrontendModules([]);
  const runtime = engine.createDmsFrontendRuntime();
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: vi.fn(async () => ({ name: "Ada" })),
  }));
  await mountForm(
    { fetchUrl: "/api/invoices/get?id=r1&_presence=1" },
    undefined,
    (app) => engine.provideDmsFrontendRuntime(app, runtime),
  );
}

async function receive(event: Delivered) {
  deliver(event);
  await nextTick();
}

const bannerShown = () =>
  host.textContent?.includes(t("dms.realtime.concurrent_edit_banner_title"));

describe("a realtime event on the row a form edits", () => {
  it("warns of a concurrent edit when another user updated the row", async () => {
    await openRowForm();
    await receive({
      type: "updated",
      payload: { ids: ["r1"] },
      actorId: "u1",
    });
    expect(bannerShown()).toBe(true);
  });

  it("warns of a concurrent edit when the event names no actor", async () => {
    await openRowForm();
    await receive({ type: "updated", payload: { ids: ["r1"] }, actorId: null });
    expect(bannerShown()).toBe(true);
  });

  it("is ignored when there is no event", async () => {
    await openRowForm();
    await receive(null);
    await receive(undefined);
    expect(bannerShown()).toBe(false);
  });

  it("is ignored when its ids are not a list of ids", async () => {
    await openRowForm();
    await receive({ type: "updated", payload: { ids: "r1" }, actorId: "u1" });
    await receive({ type: "updated", payload: { ids: [1] }, actorId: "u1" });
    expect(bannerShown()).toBe(false);
  });
});

const ROW_FORM = {
  fields: [textField("name"), textField("note"), textField("city")],
  schema: { type: "object", properties: {} },
  fetchUrl: "/api/invoices/get?id=r1&_presence=1",
} as const;

describe("the row a form holds open", () => {
  it("is released when the form closes before the row was acquired, once it is (fails when the row stays held, or the release goes first)", async () => {
    vi.stubGlobal("useUserRealtime", () => ({
      sessionId: ref("s1"),
      pageId: ref("page"),
    }));
    const acquired = deferred<{ ok: boolean }>();
    const { calls } = await openForm(
      { ...ROW_FORM, fields: [...ROW_FORM.fields] },
      ({ url }) =>
        url === "/api/realtime/acquire" ? acquired.promise : { name: "Ada" },
    );
    const released = () =>
      calls.filter(({ url }) => url === "/api/realtime/release");
    unmountForm();
    await settle();
    expect(released()).toEqual([]);
    acquired.resolve({ ok: true });
    await settle();
    expect(released().map(({ body }) => body)).toEqual([
      { pageId: "page", topic: "tableview:presence:/api/invoices", key: "r1" },
    ]);
  });
});
