// @vitest-environment jsdom
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  provide,
  ref,
  shallowRef,
  type App,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import UApp from "@nuxt/ui/components/App.vue";
import UInputNumber from "@nuxt/ui/components/InputNumber.vue";
import MenuPage from "../layers/dms-ui/app/build/components/table/MenuPage.vue";
import { defined } from "./helpers/defined";

let app: App | undefined;

beforeEach(() => {
  vi.stubGlobal("computed", computed);
});

afterEach(() => {
  app?.unmount();
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

async function pageSizeAfterTyping(text: string): Promise<number> {
  const paginationState = ref({ pageIndex: 0, pageSize: 10 });
  const Host = defineComponent({
    setup() {
      provide("tableSharedData", shallowRef({ paginationState }));
      return () => h(UApp, null, () => h(MenuPage));
    },
  });
  app = createApp(Host);
  app.component("UInputNumber", UInputNumber);
  const host = document.createElement("div");
  document.body.append(host);
  app.mount(host);
  await nextTick();
  const input = defined(host.querySelector("input"));
  input.value = text;
  for (const type of ["input", "change", "blur"])
    input.dispatchEvent(new Event(type, { bubbles: true }));
  await nextTick();
  return paginationState.value.pageSize;
}

it("applies the size typed in the field", async () => {
  expect(await pageSizeAfterTyping("25")).toBe(25);
});

it("keeps the page size when the field is emptied (fails when an empty field is stored as NaN)", async () => {
  expect(await pageSizeAfterTyping("")).toBe(10);
});
