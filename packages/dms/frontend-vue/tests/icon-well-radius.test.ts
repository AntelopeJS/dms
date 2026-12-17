import { createSSRApp, defineComponent, h, ref, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import IconWell, {
  type IconWellSize,
} from "../layers/dms-ui/app/components/icon-well/IconWell.vue";
import TopListCard from "../layers/dms-ui/app/components/top-list/TopListCard.vue";
import StatCell from "../layers/dms-ui/app/build/components/stat/StatCell.vue";
import type { ApiAnswer } from "./helpers/api-data-runtime";
import { chartRuntime } from "./helpers/charts-runtime";

const LARGE = "rounded-(--dms-icon-well-radius)";
const SMALL = "rounded-(--dms-icon-well-radius-sm)";
const SCALE_STEPS = /(?:^|\s)rounded-(?:xs|sm|md|lg|xl|2xl|full)(?:\s|")/;

const SIZES: readonly (readonly [IconWellSize, string])[] = [
  ["2xs", SMALL],
  ["xs", SMALL],
  ["sm", SMALL],
  ["md", SMALL],
  ["lg", LARGE],
  ["xl", LARGE],
  ["2xl", LARGE],
];

const Plain = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h("div", slots.default?.()),
});

const Skeleton = defineComponent({
  setup:
    (_, { attrs }) =>
    () =>
      h("i", { "data-skeleton": "", ...attrs }),
});

function register(app: ReturnType<typeof createSSRApp>) {
  for (const name of [
    "DmsCardPanel",
    "DmsLink",
    "UBadge",
    "UIcon",
    "UButton",
    "UAvatar",
  ]) {
    app.component(name, Plain);
  }
  app.component("USkeleton", Skeleton);
  app.component("DmsIconWell", IconWell);
  return app;
}

/** The class of the first element of `html` whose class holds `marker`. */
function classOfElementWith(html: string, marker: string): string {
  const found = [...html.matchAll(/class="([^"]*)"/g)]
    .map((match) => match[1] ?? "")
    .find((classes) => classes.includes(marker));
  return found ?? "";
}

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
  vi.stubGlobal("useTranslation", () => ({ processI18n: String }));
  vi.stubGlobal("useComponentEvent", () => ({}));
  vi.stubGlobal("useWatch", () => ({ state: ref({}) }));
});

afterEach(() => vi.unstubAllGlobals());

describe("the corners of an icon well", () => {
  it.each(SIZES)(
    "draw a %s well with %s and no step of the radius scale, so the corners setting reaches it (fails when a size keeps rounded-md or rounded-lg, or reads the other well's variable)",
    async (size, radius) => {
      const html = await renderToString(
        register(
          createSSRApp({ render: () => h(IconWell, { icon: "i-ph-x", size }) }),
        ),
      );
      const well = classOfElementWith(html, "ring-inset");
      expect(well.split(" ")).toContain(radius);
      expect(well).not.toMatch(SCALE_STEPS);
    },
  );
});

describe("the corners of the tiles of a top list", () => {
  const rows = shallowRef<ApiAnswer[]>([]);

  async function render(): Promise<string> {
    const app = register(
      createSSRApp({
        render: () =>
          h(TopListCard, {
            title: "Slowest routes",
            componentId: "slowest",
            pageId: "overview",
            showDelta: false,
            valuePrecision: 0,
            fetchUrl: "/routes",
          }),
      }),
    );
    await chartRuntime(app, { items: rows.value });
    return renderToString(app);
  }

  it("draws the rank tile and the icon chip of a row with the small well radius (fails when either keeps rounded-md, or reads the large radius)", async () => {
    rows.value = [
      { id: "a", title: "GET /orders", value: 1864, icon: "i-ph-package" },
      { id: "b", title: "GET /cart", value: 296, icon: "i-ph-package" },
    ] satisfies ApiAnswer[];
    const html = await render();
    const rank = classOfElementWith(html, "font-bold");
    const chip = classOfElementWith(
      html,
      "bg-(--ui-bg-elevated) @[22rem]:grid",
    );
    for (const tile of [rank, chip]) {
      expect(tile.split(" ")).toContain(SMALL);
      expect(tile).not.toMatch(SCALE_STEPS);
    }
  });
});

describe("the skeleton of a stat cell", () => {
  type CellProps = InstanceType<typeof StatCell>["$props"];

  async function render(props: CellProps): Promise<string> {
    return renderToString(
      register(
        createSSRApp({
          render: () => h(StatCell, { icon: "i-ph-package", ...props }),
        }),
      ),
    );
  }

  it.each([
    ["md", "xl", LARGE],
    ["sm", "sm", SMALL],
  ] as const)(
    "stands for the %s cell's %s well with the radius of that well (fails when a skeleton keeps rounded-lg or rounded-md, or reads the radius of the other size)",
    async (size, wellSize, radius) => {
      const loading = await render({ size, loading: true });
      const skeleton = classOfElementWith(loading, "shrink-0");
      expect(skeleton.split(" ")).toContain(radius);
      expect(skeleton).not.toMatch(SCALE_STEPS);
      const loaded = await render({ size });
      const well = SIZES.find(([name]) => name === wellSize)?.[1];
      expect(classOfElementWith(loaded, "ring-inset").split(" ")).toContain(
        well,
      );
    },
  );
});
