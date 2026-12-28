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
import MenuPage from "../layers/dms-ui/app/entries/components/table/MenuPage";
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

async function pageAfterTyping(text: string) {
  const paginationState = ref({ pageIndex: 4, pageSize: 10 });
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
  return paginationState.value;
}

it("applies the size typed in the field from the first page (fails when page 5 of 10 rows becomes page 5 of 25)", async () => {
  expect(await pageAfterTyping("25")).toEqual({ pageIndex: 0, pageSize: 25 });
});

it("keeps the page size when the field is emptied (fails when an empty field is stored as NaN)", async () => {
  expect(await pageAfterTyping("")).toEqual({ pageIndex: 4, pageSize: 10 });
});
