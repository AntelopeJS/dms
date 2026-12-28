// @vitest-environment jsdom
/**
 * A mounted block follows its `card` option: the frame appears and goes with
 * it, for the block and for the form a section holds.
 *
 * @packageDocumentation
 */
import {
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  ref,
  type App,
  type Component,
} from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ActivityFeed from "../layers/dms-ui/app/components/activity-feed/ActivityFeed.vue";
import MeterBlock from "../layers/dms-ui/app/components/meter/MeterBlock.vue";
import SectionPanel from "../layers/dms-ui/app/components/section/SectionPanel.vue";
import { DMS_SECTION_SURFACE_KEY } from "../layers/dms-ui/app/entries/components/section/context";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";

const card = ref(true);
let app: App | undefined;
let host: HTMLElement;

const Card = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("article", slots.default?.()),
});

function mount(component: Component, slot?: Component) {
  app = createApp({
    render: () =>
      h(
        component,
        { componentId: "block", pageId: "page", card: card.value },
        slot ? { default: () => h(slot) } : {},
      ),
  });
  provideExtraRuntime(app);
  registerTextBoundaries(app);
  app.component("DmsCardPanel", Card);
  app.mount(host);
}

beforeEach(async () => {
  await extraRuntime(vi.fn().mockResolvedValue(null));
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  card.value = true;
  host = document.createElement("div");
});

afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it.each([
  ["activity feed", ActivityFeed],
  ["meter", MeterBlock],
])("frames the %s while card is on only", async (_, component) => {
  mount(component);
  expect(host.querySelector("article")).not.toBeNull();
  card.value = false;
  await nextTick();
  expect(host.querySelector("article")).toBeNull();
  card.value = true;
  await nextTick();
  expect(host.querySelector("article")).not.toBeNull();
});

it("tells the content of a section it is no longer framed (fails when the form inside still drops its own card)", async () => {
  const Content = defineComponent({
    setup() {
      const isFramed = inject(DMS_SECTION_SURFACE_KEY, () => false)();
      return () => h("output", String(isFramed));
    },
  });
  mount(SectionPanel, Content);
  expect(host.querySelector("output")?.textContent).toBe("true");
  card.value = false;
  await nextTick();
  expect(host.querySelector("output")?.textContent).toBe("false");
});
