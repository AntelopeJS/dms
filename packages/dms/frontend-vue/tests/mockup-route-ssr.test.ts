import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSSRApp,
  defineComponent,
  h,
  reactive,
  ref,
  shallowRef,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { useComponentsCanvas } from "../layers/dms-ui/app/entries/composables/block-preview/useComponentsCanvas";
import { useMockupRoutePage } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupRoutePage";
import { buildCanvasCards } from "../layers/dms-ui/app/entries/utils/designComposition";
import { CANVAS_BLOCKS } from "./helpers/component-blocks";

const CARDS = buildCanvasCards(CANVAS_BLOCKS, []);

type Query = Record<string, string>;

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The editor's route state and its Design system canvas, rendered on the server with `?component=` set to `key`. */
async function renderWith(key: string) {
  const route = reactive({ path: "/studio/demo", query: { component: key } });
  const navigations: Query[] = [];
  const navigate = (to: { query: Query }) => {
    navigations.push(to.query);
    return Promise.resolve();
  };
  vi.stubGlobal("useDmsRoute", () => route);
  vi.stubGlobal("useDmsRouter", () => ({ push: navigate, replace: navigate }));
  vi.stubGlobal("useDmsState", <T>(_key: string, init: () => T) => ref(init()));
  const html = await renderToString(
    createSSRApp(
      defineComponent({
        setup() {
          const page = useMockupRoutePage();
          const canvas = useComponentsCanvas({
            name: "shop",
            mode: page.mode,
            cards: shallowRef(CARDS),
            component: page.component,
          });
          return () =>
            h("p", { "data-selected": canvas.selected.value?.card ?? "" });
        },
      }),
    ),
  );
  return { html, navigations };
}

describe("the editor's URL keys on the server", () => {
  it.each(["buttons/zzz:bad", "compositions/..%2F..%2Fetc", "%3Cimg%3E"])(
    "renders with ?component=%s and asks the router for nothing (fails when the server fixes the URL up, whose navigation reads window and crashes the dev server)",
    async (key) => {
      const { html, navigations } = await renderWith(decodeURIComponent(key));
      expect(html).toContain("<p");
      expect(navigations).toEqual([]);
    },
  );
});
