// @vitest-environment jsdom
import * as vue from "vue";
import { afterEach, expect, it, vi } from "vitest";
import CascaderPath from "../layers/dms-ui/app/components/table-view/CascaderPath.vue";

const SHOES_FOR_MEN = { _id: "shoes1", name: "Shoes" };
const SHOES_FOR_WOMEN = { _id: "shoes2", name: "Shoes" };
const HATS = { _id: "hats", name: "Hats" };

let app: vue.App;

afterEach(() => {
  app.unmount();
  vi.unstubAllGlobals();
});

it("draws one badge per pick after the value changes, when two picks share a path (fails when the path keys the badges)", async () => {
  vi.stubGlobal("computed", vue.computed);
  vi.stubGlobal("useI18n", () => ({ t: String }));
  vi.stubGlobal("useDmsApp", () => app);
  vi.stubGlobal("useAuthFetch", () => ({ $authFetch: vi.fn() }));
  vi.stubGlobal("useDmsAsyncData", async () => ({ data: vue.ref() }));
  const value = vue.ref([SHOES_FOR_MEN, SHOES_FOR_WOMEN, HATS]);
  app = vue.createApp(() =>
    vue.h(vue.Suspense, null, {
      default: () =>
        vue.h(CascaderPath, {
          value: value.value,
          keyMapping: { label: "name", value: "_id", parent: "parent" },
        }),
    }),
  );
  app.component("UBadge", (props: { label: string }) =>
    vue.h("i", props.label),
  );
  const host = document.createElement("div");
  app.mount(host);
  const labels = () =>
    [...host.querySelectorAll("i")].map((badge) => badge.textContent);
  await vi.waitFor(() => expect(labels()).toEqual(["Shoes", "Shoes", "Hats"]));

  value.value = [HATS, SHOES_FOR_MEN, SHOES_FOR_WOMEN];
  await vue.nextTick();
  expect(labels()).toEqual(["Hats", "Shoes", "Shoes"]);
});
