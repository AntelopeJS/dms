/**
 * The LiveToggle block as the server renders it: drawn at once on a page that
 * declares `live`, live and without its "updated N s ago" text (the browser's
 * clock writes it once mounted) but in the room it takes, so the toggle holds
 * its place before the page hydrates; nothing on a page without `live`. In a
 * PageToolbar the label keeps the room of its shortest text only.
 *
 * @packageDocumentation
 */
import { createSSRApp, defineComponent, h, type VNode } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { provideServerPageLive } from "../layers/dms-ui/app/entries/composables/live/currentPageLive";
import LiveToggleBlock from "../layers/dms-ui/app/components/blocks/LiveToggleBlock.vue";
import PageToolbarBlock from "../layers/dms-ui/app/components/blocks/PageToolbarBlock.vue";
import { engine } from "./helpers/api-data-runtime";

const t = (key: string) => key;

const VISIBLE_LABEL = /<span class="absolute end-0">([^<]*)<\/span>/;
const RESERVED_LABELS = /aria-hidden="true">(dms\.live\.updated_\w+)</g;

const reservedLabels = (html: string) =>
  [...html.matchAll(RESERVED_LABELS)].map(([, key]) => key);

const EVERY_UNIT = [
  "dms.live.updated_seconds",
  "dms.live.updated_minutes",
  "dms.live.updated_hours",
];
const SHORTEST = ["dms.live.updated_seconds"];

function render(
  isLive: boolean,
  props: Partial<InstanceType<typeof LiveToggleBlock>["$props"]> = {},
): Promise<string> {
  return renderPage(isLive, () =>
    h(LiveToggleBlock, { componentId: "live", pageId: "api.logs", ...props }),
  );
}

async function renderPage(isLive: boolean, draw: () => VNode): Promise<string> {
  const Page = defineComponent({
    setup() {
      provideServerPageLive(() => isLive);
      return draw;
    },
  });
  const app = createSSRApp(Page);
  engine.provideDmsFrontendRuntime(
    app,
    engine.createDmsFrontendRuntime(undefined, {}, true),
  );
  app.component("UIcon", () => h("i"));
  app.component("UButton", (_props, { attrs, slots }) =>
    h("button", attrs, slots.default?.()),
  );
  return renderToString(app);
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ t }));
  vi.stubGlobal("defineShortcuts", () => {});
  vi.stubGlobal("isDmsHydrating", engine.isDmsHydrating);
  vi.stubGlobal("useComponentEvent", () => ({}));
  vi.stubGlobal("useWatch", () => ({}));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("draws the toggle of a live page, live, before the browser mounts it", async () => {
  const html = await render(true);
  expect(html).toContain("dms-live-toggle");
  expect(html).toContain("dms.live.direct");
  expect(html).toContain("dms.live.pause");
  expect(VISIBLE_LABEL.exec(html)?.[1]).toBe("");
});

it("keeps the room of the updated label before the browser writes it", async () => {
  expect(reservedLabels(await render(true))).toEqual(EVERY_UNIT);
  expect(reservedLabels(await render(true, { showUpdatedAt: false }))).toEqual(
    [],
  );
});

it("draws the toolbar's status at once on a page without live", async () => {
  const drawToolbar = () =>
    h(PageToolbarBlock, { componentId: "toolbar", pageId: "api.logs" });
  const still = await renderPage(false, drawToolbar);
  expect(still).toContain('data-action="refresh"');
  expect(reservedLabels(still)).toEqual(SHORTEST);
  expect(await renderPage(true, drawToolbar)).not.toContain(
    "dms-page-toolbar__status",
  );
});

it("keeps only the shortest label's room for a toggle in a toolbar", async () => {
  const html = await renderPage(true, () =>
    h(PageToolbarBlock, { componentId: "toolbar", pageId: "api.logs" }, () =>
      h(LiveToggleBlock, { componentId: "live", pageId: "api.logs" }),
    ),
  );
  expect(reservedLabels(html)).toEqual(SHORTEST);
});

it("draws the pill variant live too", async () => {
  const html = await render(true, { variant: "pill" });
  expect(html).toMatch(/data-value="direct"[^>]*aria-pressed="true"/);
  expect(html).not.toContain('data-action="resume"');
});

it("draws nothing on a page without live", async () => {
  expect(await render(false)).not.toContain("dms-live-toggle");
});
