// @vitest-environment jsdom
/**
 * The form of a row in a drawer or a modal stays mounted while its panel
 * animates out: once saved, it reads nothing more and gives the row back,
 * unless another form of the tab is still open on that row.
 *
 * @packageDocumentation
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";
import Input from "@nuxt/ui/components/Input.vue";
import { engine, serverRender } from "./helpers/api-data-runtime";
import { deferred } from "./helpers/block-save-harness";
import {
  type FormPlace,
  openRowForm,
  ROW_FORM,
} from "./helpers/container-form";
import { host, registerFormComponents } from "./helpers/form-runtime";
import { inputOf, settle, submitForm, typeIn } from "./helpers/live-form";

interface Person {
  name: string;
}

const CONTAINERS: FormPlace[] = ["drawer", "modal"];
const ACQUIRE = "POST /api/realtime/acquire";
const RELEASE = "POST /api/realtime/release";
const READ = `GET ${ROW_FORM.fetchUrl}`;

let runtime: ReturnType<typeof engine.createDmsFrontendRuntime>;
let calls: string[];
let stored: Person;
/** Whether the edit route answers the record, as a table's does. */
let answersRecord: boolean;
let refusesAcquire: boolean;
let reading: Promise<null> | undefined;
const sent = (call: string) => calls.filter((entry) => entry === call).length;

async function answer(url: string, method: string, body?: Partial<Person>) {
  calls.push(`${method} ${url}`);
  if (url === "/api/save") {
    Object.assign(stored, body);
    return answersRecord ? { ...stored } : { success: true };
  }
  if (url === ROW_FORM.fetchUrl) {
    await reading;
    return { ...stored };
  }
  if (refusesAcquire && url.endsWith("/acquire")) throw new Error("offline");
  return { ok: true };
}

/** An event on the page's topics, the save's own among them. */
async function refreshPage() {
  await engine.refreshDmsPageData();
  await settle();
}

async function save(name: string) {
  await typeIn("name", name);
  await submitForm();
  expect(stored.name).toBe(name);
}

beforeEach(async () => {
  await engine.setupFrontendModules([]);
  runtime = engine.createDmsFrontendRuntime();
  calls = [];
  stored = { name: "Ada" };
  answersRecord = true;
  refusesAcquire = false;
  reading = undefined;
  vi.stubGlobal("useDmsAsyncData", engine.useDmsAsyncData);
  vi.stubGlobal("useToast", () => ({ add: () => ({ id: "toast" }) }));
  vi.stubGlobal("resolveDmsComponent", () => Input);
  vi.stubGlobal("useEventedAction", () => ({
    execute: <Result>(action: () => Promise<Result>) => action(),
  }));
  vi.stubGlobal("useUserRealtime", () => ({
    sessionId: ref("s1"),
    pageId: ref("people"),
  }));
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: (
      url: string,
      options: { method?: string; body?: Partial<Person> } = {},
    ) => answer(url, options.method ?? "GET", options.body),
  }));
});

describe.each(CONTAINERS)("a row's form saved in a %s", (place) => {
  it("gives the row back once it is gone (fails when it leaves that to the save, after which a read took the row again)", async () => {
    const form = await openRowForm(place, runtime);
    expect(sent(ACQUIRE)).toBe(1);
    await save("Grace");
    await refreshPage();
    await form.leave();
    expect(sent(RELEASE)).toBe(1);
  });

  it("is not read again while it animates out (fails when the page's refresh still reads it, or when a save that answers no record does)", async () => {
    for (const answers of [true, false]) {
      answersRecord = answers;
      const form = await openRowForm(place, runtime);
      calls = [];
      await save(`Grace ${answers}`);
      await refreshPage();
      expect(sent(READ), `the save answers the record: ${answers}`).toBe(0);
      await form.leave();
    }
  });

  it("never shows the value from before the save when it opens again (fails when the closing form keeps what it read first, or drops it only once it has animated out)", async () => {
    for (const animates of [true, false]) {
      stored = { name: "Ada" };
      const form = await openRowForm(place, runtime, { animates });
      expect(inputOf("name").value).toBe("Ada");
      await save("Grace");
      await refreshPage();
      await form.leave();
      const read = deferred<null>();
      reading = read.promise;
      const reopened = await openRowForm(place, runtime);
      expect(host.querySelector("input")?.value).not.toBe("Ada");
      read.resolve(null);
      reading = undefined;
      await settle();
      expect(inputOf("name").value).toBe("Grace");
      await reopened.leave();
    }
  });

  it("still follows the page when it stays open (fails when a save alone stops its reads)", async () => {
    await openRowForm(place, runtime, { closesOnSave: false });
    await save("Grace");
    stored.name = "Lin";
    await refreshPage();
    expect(inputOf("name").value).toBe("Lin");
  });
});

describe("a row that two forms of the tab have open", () => {
  it("stays held when it was opened again before the saved form was gone (fails when the late release frees it)", async () => {
    const saved = await openRowForm("drawer", runtime);
    await save("Grace");
    const reopened = await openRowForm("drawer", runtime);
    await saved.leave();
    expect(sent(RELEASE)).toBe(0);
    reopened.close();
    await reopened.leave();
    expect(sent(RELEASE)).toBe(1);
  });

  it("stays held by the page's form when the drawer over it closes, saved or not (fails when the form opened last frees it)", async () => {
    const page = await openRowForm("page", runtime, {
      componentId: "people-page",
    });
    const cancelled = await openRowForm("drawer", runtime);
    cancelled.close();
    await cancelled.leave();
    const saved = await openRowForm("drawer", runtime);
    await save("Grace");
    await refreshPage();
    await saved.leave();
    expect(sent(RELEASE)).toBe(0);
    expect(inputOf("name").value).toBe("Grace");
    await page.leave();
    expect(sent(RELEASE)).toBe(1);
  });

  it("is given back by the form that holds it once the other, which failed to take it, is gone (fails when a failed acquire leaves its mark)", async () => {
    const holder = await openRowForm("drawer", runtime);
    refusesAcquire = true;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const refused = await openRowForm("drawer", runtime);
    await refused.leave();
    expect(sent(RELEASE)).toBe(0);
    await holder.leave();
    expect(sent(RELEASE)).toBe(1);
  });

  it("is not marked by a server's render, which serves every user (fails when the render itself marks it)", async () => {
    const { default: FormBlock } =
      await import("../layers/dms-ui/app/components/form/FormBlock.vue");
    const { html } = await serverRender(
      defineComponent(() => () => h(FormBlock, ROW_FORM)),
      registerFormComponents,
    );
    expect(html).toContain("<form");
    calls = [];
    const form = await openRowForm("drawer", runtime);
    await form.leave();
    expect(sent(RELEASE)).toBe(1);
  });
});
