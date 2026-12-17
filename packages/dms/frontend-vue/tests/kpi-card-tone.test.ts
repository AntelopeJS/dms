// @vitest-environment jsdom
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "vue/server-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import KpiCard from "../layers/dms-ui/app/components/kpi/KpiCard.vue";
import { DMS_TONE_CARD } from "../layers/dms-ui/app/entries/utils/tone";
import { TONES } from "@antelopejs/interface-dms/tones";
import {
  extraRuntime,
  provideExtraRuntime,
  registerTextBoundaries,
} from "./helpers/chart-extra-runtime";

type CardResponse =
  import("../layers/dms-ui/app/composables/chart/types").KpiCardResponse;
const response = ref<CardResponse | null>({ value: 4 });

async function render(
  props: Partial<InstanceType<typeof KpiCard>["$props"]> = {},
) {
  const app = createSSRApp({
    render: () =>
      h(KpiCard, {
        title: "Approvals",
        componentId: "kpi",
        pageId: "page",
        fetchUrl: "/approvals",
        ...props,
      }),
  });
  provideExtraRuntime(app, true);
  registerTextBoundaries(app);
  return renderToString(app);
}

function cardRoot(html: string): string {
  const root = /^<[^>]+>/.exec(html.trim())?.[0];
  if (root === undefined) throw new Error(`no root element in ${html}`);
  return root;
}

const WASH = DMS_TONE_CARD.success.split(" ");

beforeEach(async () => {
  await extraRuntime(async () => response.value);
  vi.stubGlobal("useI18n", () => ({ locale: ref("en-GB"), t: String }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the wash of a toned KPI card", () => {
  it.each(["default", "stat"] as const)(
    "tints the %s variant's root with the tone's wash (fails when a variant drops the class)",
    async (variant) => {
      const root = cardRoot(await render({ variant, tone: "success" }));
      for (const name of WASH) expect(root).toContain(name);
    },
  );

  it.each(["default", "stat"] as const)(
    "leaves the %s variant untinted with no tone (fails when a default tone is washed in)",
    async (variant) => {
      const root = cardRoot(await render({ variant }));
      expect(root).not.toContain("--dms-wash-");
      expect(root).not.toContain("-line)");
    },
  );

  it.each(TONES)(
    "lays the %s tint over the card's surface as a gradient and sets no background colour, so the surface shows through the translucent tint (fails when a wash replaces the surface with a bg colour)",
    (tone) => {
      const classes = DMS_TONE_CARD[tone].split(" ");
      expect(classes).toContain(`bg-(image:--dms-wash-${tone}-image)`);
      expect(classes.filter((name) => /^bg-(?!\(image:)/.test(name))).toEqual(
        [],
      );
    },
  );

  it("gives each tone a wash of its own (fails when two tones share a class)", () => {
    expect(new Set(TONES.map((tone) => DMS_TONE_CARD[tone])).size).toBe(
      TONES.length,
    );
  });

  it("draws the default variant's icon in the tone's text colour, and dimmed without a tone (fails when the icon ignores the tone)", async () => {
    expect(await render({ tone: "success" })).toContain("text-success");
    expect(await render()).toContain("text-dimmed");
  });

  it("draws the stat variant's icon well in the tone, primary without one (fails when the well stays primary)", async () => {
    expect(await render({ variant: "stat", tone: "success" })).toContain(
      "--dms-success-tint",
    );
    expect(await render({ variant: "stat" })).toContain("--dms-accent-tint");
  });
});
