import { type App, createSSRApp, h, resolveComponent, type VNode } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeAll, describe, expect, it } from "vitest";
import UButton from "@nuxt/ui/runtime/components/Button.vue";
import UInput from "@nuxt/ui/runtime/components/Input.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import { FIELD_TRIGGER_CLASS } from "../layers/dms-ui/app/entries/utils/fieldTrigger";

const RAISED = "shadow-(--dms-control-shadow)";
const FLAT = "shadow-(--dms-control-shadow-flat)";
const TILE = "shadow-(--dms-control-shadow-tile)";

beforeAll(() => {
  Object.assign(useAppConfig().ui, {
    button: dmsAppConfig.ui.button,
    input: dmsAppConfig.ui.input,
  });
});

async function classesOf(
  node: () => VNode,
  tag: string,
  register: (app: App) => void = () => undefined,
): Promise<string[]> {
  const app = createSSRApp({ render: node });
  register(app);
  const html = await renderToString(app);
  const element = new RegExp(`<${tag}\\b[^>]*?class="([^"]*)"`).exec(html);
  return element?.[1]?.split(" ") ?? [];
}

interface ButtonProps {
  color: string;
  variant: string;
}

const button = (props: ButtonProps) =>
  classesOf(() => h(UButton, { label: "Save", ...props }), "button");

const input = (variant: string) =>
  classesOf(
    () => h(resolveComponent("UInput"), { variant }),
    "input",
    (app) => app.component("UInput", UInput),
  );

const shadowClasses = (classes: readonly string[]) =>
  classes.filter((name) => name.startsWith("shadow-"));

describe("the shadow of a UButton", () => {
  it("gives a neutral outline button the raised control shadow and no flat one (fails when the flat shadow, merged after, replaces it, or when the old shadow-xs stays)", async () => {
    const classes = await button({ color: "neutral", variant: "outline" });
    expect(shadowClasses(classes)).toEqual([RAISED]);
  });

  it("gives a primary solid button the shadow of its fill alone, which the primaryFill choice builds on the flat control shadow (fails when the flat class, merged after, drops the fill's glow, or the boxed raised shadow lands on it)", async () => {
    expect(
      shadowClasses(await button({ color: "primary", variant: "solid" })),
    ).toEqual(["shadow-(--dms-accent-fill-shadow)"]);
  });

  it.each([
    { color: "neutral", variant: "solid" },
    { color: "neutral", variant: "soft" },
    { color: "neutral", variant: "subtle" },
    { color: "primary", variant: "outline" },
    { color: "error", variant: "outline" },
    { color: "primary", variant: "soft" },
    { color: "primary", variant: "subtle" },
  ] satisfies ButtonProps[])(
    "gives a $color $variant button the flat control shadow alone (fails when a boxed button takes the raised shadow or none)",
    async (props) => {
      expect(shadowClasses(await button(props))).toEqual([FLAT]);
    },
  );

  it.each(["ghost", "link"] as const)(
    "gives a %s button no control shadow (fails when the shadow lands on the unboxed variants)",
    async (variant) => {
      for (const color of ["neutral", "primary"] as const) {
        expect(shadowClasses(await button({ color, variant }))).toEqual([]);
      }
    },
  );

  it("keeps the inset highlight of the primary solid button and the disabled button's flat shadow (fails when the control shadow replaces either)", async () => {
    const classes = await button({ color: "primary", variant: "solid" });
    expect(classes).toContain("inset-shadow-2xs");
    expect(classes).toContain("disabled:shadow-none");
    expect(classes).toContain("aria-disabled:shadow-none");
  });
});

describe("the shadow of the fields", () => {
  it("gives an outline input the raised control shadow, and a soft or ghost one none (fails when an input keeps shadow-xs, or the other fields take the raised shadow)", async () => {
    expect(shadowClasses(await input("outline"))).toEqual([RAISED]);
    for (const variant of ["soft", "ghost"]) {
      expect(shadowClasses(await input(variant))).toEqual(["shadow-none"]);
    }
  });

  it("gives the trigger of a select the same raised shadow as the text input (fails when the trigger keeps its own shadow-xs)", () => {
    const triggers = FIELD_TRIGGER_CLASS.split(" ");
    expect(triggers).toContain(RAISED);
    expect(triggers).not.toContain("shadow-(--shadow-xs)");
  });
});

describe("the check and radio cards", () => {
  it("give each card the raised control shadow (fails when a card keeps shadow-xs)", () => {
    const { checkbox, radioGroup } = dmsAppConfig.ui;
    for (const card of [
      checkbox.variants.variant.card.root,
      radioGroup.variants.variant.card.item,
    ]) {
      expect(card.split(" ")).toContain(RAISED);
      expect(card).not.toContain("--shadow-xs");
    }
  });
});

describe("the active tile of the pill tabs", () => {
  it("reads the tile shadow of the controls and keeps no step of the scale (fails when the tile keeps shadow-sm)", () => {
    const { indicator } = dmsAppConfig.ui.tabs.variants.variant.pill;
    expect(indicator.split(" ")).toContain(TILE);
    expect(indicator).not.toContain("--shadow-sm");
  });
});

describe("the thumb of a slider", () => {
  it("reads the tile shadow of the controls and keeps no step of the scale (fails when the thumb keeps shadow-sm)", () => {
    const { thumb } = dmsAppConfig.ui.slider.slots;
    expect(thumb.split(" ")).toContain(TILE);
    expect(thumb).not.toContain("shadow-sm");
  });
});
