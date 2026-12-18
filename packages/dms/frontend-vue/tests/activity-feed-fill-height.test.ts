import { createSSRApp, defineComponent, h, ref, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ActivityFeed from "../layers/dms-ui/app/components/activity-feed/ActivityFeed.vue";
import type { ApiAnswer } from "./helpers/api-data-runtime";
import { chartRuntime } from "./helpers/charts-runtime";

type FeedProps = InstanceType<typeof ActivityFeed>["$props"];
const items = shallowRef<ApiAnswer[]>([]);

const Slot = defineComponent({
  props: { title: { type: String, default: undefined } },
  setup:
    (props, { slots, attrs }) =>
    () =>
      h("div", attrs, [props.title, slots.default?.()]),
});

async function render(props: FeedProps): Promise<string> {
  const app = createSSRApp({
    render: () =>
      h(ActivityFeed, {
        componentId: "activity",
        pageId: "settings",
        title: "Recent account activity",
        fetchUrl: "/settings/activity",
        ...props,
      }),
  });
  for (const name of [
    "DmsCardPanel",
    "UIcon",
    "USkeleton",
    "UButton",
    "ULink",
    "NuxtLink",
  ]) {
    app.component(name, Slot);
  }
  await chartRuntime(app, { items: items.value });
  return renderToString(app);
}

/** The opening tag of the feed's scroll area, if it has one. */
function scrollArea(html: string): string | undefined {
  return html.match(/<div[^>]*role="region"[^>]*>/)?.[0];
}

beforeEach(() => {
  items.value = Array.from({ length: 25 }, (_, index) => ({
    id: `e${index}`,
    title: `Entry ${index}`,
    date: new Date(Date.UTC(2026, 9, 9, 23 - index)).toISOString(),
  })) satisfies FeedProps["items"];
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
});

afterEach(() => vi.unstubAllGlobals());

it("filling its cell, scrolls the entries in a focusable region sized to nothing", async () => {
  const area = scrollArea(await render({ fillHeight: true }));
  expect(area).toBeDefined();
  expect(area).toContain('tabindex="0"');
  expect(area).toContain('aria-label="Recent account activity"');

  expect(area).toMatch(/\bcontain-size\b/);
  expect(area).toMatch(/\boverflow-y-auto\b/);
  expect(area).toMatch(/\bh-full\b/);

  expect(area).toContain("[@container_style(--dms-grid-tracks:1)]:max-h-96");
  expect(area).toContain(
    "[@container_style(--dms-grid-tracks:1)]:contain-none",
  );
});

it("keeps each day's separator on top of the scrolled entries", async () => {
  const html = await render({ fillHeight: true });
  expect(html).toMatch(/<div[^>]*class="[^"]*\bsticky top-0\b[^"]*"[^>]*><h3/);
});

it("covers what scrolls under a day's separator and the fold button with the cover surface, not the card's translucent one, and filters no backdrop of its own (fails when a sticky head reads --dms-surface-card, which shows the entries through it)", async () => {
  const html = await render({ fillHeight: true, visibleItems: 3 });
  const sticky = [
    ...html.matchAll(/class="([^"]*\bsticky (?:top|bottom)-0\b[^"]*)"/g),
  ].map(([, classes]) => classes ?? "");
  expect(sticky.length).toBeGreaterThanOrEqual(2);
  for (const classes of sticky) {
    expect(classes).toContain("bg-(--dms-surface-cover)");
    expect(classes).not.toContain("--dms-surface-card");
    expect(classes).not.toContain("dms-surface-backdrop");
  }
});

it("keeps the fold button in sight at the foot of the scrolled entries", async () => {
  const html = await render({ fillHeight: true, visibleItems: 3 });
  expect(html).toMatch(
    /class="dms-activity-feed__fold[^"]+\bsticky bottom-0\b[^"]*"/,
  );
});

it("names the region after the feed when it has no title", async () => {
  const area = scrollArea(await render({ fillHeight: true, title: undefined }));
  expect(area).toContain('aria-label="dms.activity_feed.list_label"');
});

it("grows with its entries by default, without a scroll area", async () => {
  const html = await render({});
  expect(scrollArea(html)).toBeUndefined();
  expect(html).not.toContain("contain-size");
  expect(html).not.toContain("sticky");
});

it("shows only the latest `maxItems` entries", async () => {
  const html = await render({ fillHeight: true, maxItems: 20 });
  expect(html).toContain("Entry 0");
  expect(html).toContain("Entry 19");
  expect(html).not.toContain("Entry 20");
  expect(new Set(html.match(/Entry \d+/g)).size).toBe(20);
});
