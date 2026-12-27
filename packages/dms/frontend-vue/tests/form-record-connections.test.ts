// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { nextTick, reactive } from "vue";
import UForm from "@nuxt/ui/components/Form.vue";
import { host, mountForm, unmountForm } from "./helpers/form-runtime";
import { engine } from "./helpers/api-data-runtime";
import { deferred } from "./helpers/block-save-harness";
import {
  inputOf,
  openForm,
  settle,
  submitForm,
  textField,
  typeIn,
} from "./helpers/live-form";
import { defined } from "./helpers/defined";

it("rejects a form cache shared across record URLs or a successful record reset to idle", async () => {
  await engine.setupFrontendModules([]);
  const runtime = engine.createDmsFrontendRuntime();
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  const fetch = vi.fn(async (url: string) => ({
    name: url.endsWith("ada") ? "Ada" : "Grace",
  }));
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: fetch }));
  const setup = (app: Parameters<typeof engine.provideDmsFrontendRuntime>[0]) =>
    engine.provideDmsFrontendRuntime(app, runtime);
  await mountForm({ fetchUrl: "/api/people/ada" }, undefined, setup);
  expect(host.querySelector("input")?.value).toBe("Ada");
  unmountForm();
  await mountForm({ fetchUrl: "/api/people/grace" }, undefined, setup);
  expect(host.querySelector("input")?.value).toBe("Grace");
  expect(Object.values(engine.serializeDmsAsyncData(runtime))).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ values: { name: "Ada" } }),
      expect.objectContaining({ values: { name: "Grace" } }),
    ]),
  );
  unmountForm();
  await mountForm({ fetchUrl: "/api/people/ada" }, undefined, setup);
  expect(host.querySelector("input")?.value).toBe("Ada");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/people/ada",
    "/api/people/grace",
    "/api/people/ada",
  ]);
});

it("takes a later read of the record after an instant save", async () => {
  await engine.setupFrontendModules([]);
  const runtime = engine.createDmsFrontendRuntime();
  const stored = { name: "Ada", city: "Liège" };
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: async (
      url: string,
      options?: { body?: Partial<typeof stored> },
    ) => {
      if (url === "/api/save") Object.assign(stored, options?.body);
      return { ...stored };
    },
  }));
  await mountForm(
    {
      saveMode: "instant",
      fetchUrl: "/api/people/ada",
      fields: ["name", "city"].map((id) => ({
        id,
        label: id,
        type: "select",
        component: { componentName: "Text" },
      })),
    },
    undefined,
    (app) => {
      engine.provideDmsFrontendRuntime(app, runtime);
      app.component("UForm", UForm);
    },
  );
  const [name, city] = [...host.querySelectorAll("input")];
  defined(name).value = "Grace";
  defined(name).dispatchEvent(new Event("input", { bubbles: true }));
  await vi.waitFor(() => expect(stored.name).toBe("Grace"));

  stored.city = "Namur";
  await engine.refreshDmsData();
  await vi.waitFor(() => expect(defined(city).value).toBe("Namur"));
});

it("sends the edited field alone when the record read again while the user types holds another value elsewhere (fails when the late read counts as what the form shows)", async () => {
  const runtime = engine.createDmsFrontendRuntime();
  const props: Parameters<typeof openForm>[0] = {
    fields: [textField("name"), textField("city")],
    schema: {
      type: "object",
      properties: { name: { type: "string" }, city: { type: "string" } },
    },
    fetchUrl: "/api/people/get?id=p1",
  };
  await openForm(props, () => ({ name: "Ada", city: "Paris" }), runtime);
  unmountForm();
  await settle();

  const read = deferred<{ name: string; city: string }>();
  const { saves } = await openForm(
    props,
    ({ method }) => (method === "GET" ? read.promise : { success: true }),
    runtime,
  );
  await typeIn("name", "Grace");
  read.resolve({ name: "Ada", city: "Lyon" });
  await settle();
  expect(inputOf("city").value).toBe("Paris");
  await submitForm();
  expect(saves()).toEqual([{ name: "Grace" }]);
});

it("opens the record the query moves to, never saving the one before into it", async () => {
  await engine.setupFrontendModules([]);
  const runtime = engine.createDmsFrontendRuntime();
  const route = reactive({
    path: "/people/edit",
    query: { id: "ada" },
    params: {},
  });
  const saves: unknown[] = [];
  const fetch = vi.fn(async (url: string, options?: { body?: unknown }) => {
    if (url.startsWith("/api/save")) saves.push([url, options?.body]);
    return { name: url.endsWith("ada") ? "Ada" : "Grace" };
  });
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: fetch }));
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  await mountForm(
    {
      fetchUrl: "/api/people?id={{query.id}}",
      submitUrl: "/api/save?id={{query.id}}",
      schema: { type: "object", properties: { name: {} } },
      fields: [
        { id: "name", label: "Name", component: { componentName: "Text" } },
      ],
    },
    undefined,
    (app) => {
      engine.provideDmsFrontendRuntime(app, runtime);
      app.component("UForm", UForm);
    },
  );
  const type = async (text: string) => {
    const input = defined(host.querySelector("input"));
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
  };
  await type("Ada Lovelace");
  route.query = { id: "grace" };
  await vi.waitFor(() =>
    expect(host.querySelector("input")?.value).toBe("Grace"),
  );
  await type("Grace Hopper");
  defined(host.querySelector("form")).dispatchEvent(
    new Event("submit", { bubbles: true, cancelable: true }),
  );
  await vi.waitFor(() =>
    expect(saves).toEqual([["/api/save?id=grace", { name: "Grace Hopper" }]]),
  );

  const reads = fetch.mock.calls.length;
  Object.assign(route, { path: "/teams/edit", query: { id: "blue" } });
  await nextTick();
  await nextTick();
  expect(fetch.mock.calls.slice(reads)).toEqual([]);
});
