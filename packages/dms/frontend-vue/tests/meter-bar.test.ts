import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MeterBar from "../layers/dms-ui/app/components/meter/MeterBar.vue";

type MeterProps = InstanceType<typeof MeterBar>["$props"];

const render = (props: MeterProps) =>
  renderToString(createSSRApp({ render: () => h(MeterBar, props) }));

beforeEach(() => {
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-US"), t: String }));
});

afterEach(() => vi.unstubAllGlobals());

describe("a MeterBar's thresholds", () => {
  it.each([
    [29, 100],
    [57, 100],
    [58, 100],
    [0.29, 1],
  ])(
    "turn the fill at exactly the threshold (%d of %d)",
    async (value, max) => {
      const threshold = Math.round((value / max) * 100);
      expect(await render({ value, max, warnAt: threshold })).toContain(
        "bg-warning",
      );
      expect(await render({ value, max, errorAt: threshold })).toContain(
        "bg-error",
      );
    },
  );

  it("turn the written amount when segments add up to the threshold", async () => {
    const html = await render({
      segments: [{ value: 0.7 }, { value: 0.2 }],
      max: 1,
      warnAt: 90,
      format: "percent",
    });
    expect(html).toContain("text-warning");
  });

  it("leave the fill alone just under the threshold", async () => {
    const html = await render({ value: 28.99, warnAt: 29, errorAt: 57 });
    expect(html).not.toContain("bg-warning");
    expect(html).not.toContain("bg-error");
  });
});
