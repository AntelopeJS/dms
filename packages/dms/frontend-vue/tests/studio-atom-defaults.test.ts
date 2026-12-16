// @vitest-environment jsdom
import { createHead } from "@unhead/vue/client";
import {
  type App,
  type Component,
  createApp,
  defineComponent,
  type FunctionalComponent,
  h,
  nextTick,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UButton from "@nuxt/ui/components/Button.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import UBadge from "@nuxt/ui/components/Badge.vue";
import UInput from "@nuxt/ui/components/Input.vue";
import { COMPONENT_ATOMS } from "@antelopejs/dms-design";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import MockupLayout from "../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import { designUi } from "../layers/dms-layout/app/theme/design";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import design from "./fixtures/dms-design";
import DesignSurfaceAtoms from "../layers/dms-ui/app/entries/components/block-preview/design-system/components/DesignSurfaceAtoms";
import StudioAppWrapper from "../layers/dms-layout/app/entries/components/layout/StudioAppWrapper";
import { useStudioAtoms } from "../layers/dms-ui/app/entries/composables/layout/studioAtoms";
import { DMS_ATOM_DEFAULTS } from "../layers/dms-ui/app/entries/utils/designComponents";
import { stubMockupRuntime } from "./helpers/mockup-runtime";

const DashboardGroup: FunctionalComponent = (_, { attrs, slots }) =>
  h("div", { ...attrs, "data-group": "" }, slots.default?.());

function nuxtUiThemes() {
  const config: unknown = useAppConfig();
  if (!isObject(config) || !isObject(config.ui))
    throw new Error("Nuxt UI draws without an app config");
  return config.ui;
}

const nuxtUi = nuxtUiThemes();
const { button: dmsButton, badge: dmsBadge, input: dmsInput } = dmsAppConfig.ui;

/** The app config's `ui.button` of a platform design system whose button setting draws every button soft. */
const softPlatformButton = designUi(
  { button: dmsButton },
  { ...design, ui: { button: { defaultVariants: { variant: "soft" } } } },
).button;

/** The atoms a design system's settings give a fill to, by Nuxt UI key. */
const TUNED = new Map<string, Component>([
  ["button", UButton],
  ["badge", UBadge],
  ["input", UInput],
]);

let app: App | undefined;

type Render = (atom: () => ReturnType<typeof h>) => ReturnType<typeof h>;

/** The props an atom is drawn with: its variant and color by name. */
type AtomProps = Readonly<Record<string, string>>;

/** The markup of `ui`'s atom, drawn alone or inside what `render` draws around it. */
async function drawn(
  render: Render,
  props: AtomProps = {},
  ui = "button",
): Promise<string> {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp({
    render: () => render(() => h(TUNED.get(ui) ?? UButton, props)),
  });
  app.use(createHead());
  app.component("UDashboardGroup", DashboardGroup);
  app.component("UButton", UButton);
  app.mount(host);
  await nextTick();
  const markup = host.querySelector(`.dms-atom--${ui}`)?.outerHTML;
  app.unmount();
  app = undefined;
  host.remove();
  if (markup === undefined) throw new Error(`No ${ui} was drawn`);
  return markup;
}

const alone: Render = (atom) => atom();
const inStudio: Render = (atom) => h(MockupLayout, null, atom);

function drawWithDmsThemes(): void {
  Object.assign(nuxtUi, {
    button: dmsButton,
    badge: dmsBadge,
    input: dmsInput,
  });
}

beforeEach(() => {
  stubMockupRuntime();
  drawWithDmsThemes();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-dms-studio");
  drawWithDmsThemes();
  vi.unstubAllGlobals();
});

describe("a platform design system's button setting", () => {
  it("leaves a Studio button that names no variant as the DMS default draws it (fails when the platform's default variant reaches the Studio's chrome)", async () => {
    const dmsDefault = await drawn(alone);
    nuxtUi.button = softPlatformButton;
    expect(await drawn(inStudio)).toBe(dmsDefault);
  });

  it("still draws a button outside the Studio with the platform's variant (fails when the Studio's scope reaches the rest of the DMS)", async () => {
    const dmsDefault = await drawn(alone);
    nuxtUi.button = softPlatformButton;
    const platform = await drawn(alone);
    expect(platform).not.toBe(dmsDefault);
    expect(platform).toBe(await drawn(alone, { variant: "soft" }));
  });

  it("keeps the platform's variant on a design surface of the Studio, which draws the design (fails when the Studio's defaults reach the samples of the Components canvas)", async () => {
    nuxtUi.button = softPlatformButton;
    const platform = await drawn(alone);
    expect(
      await drawn((atom) => inStudio(() => h(DesignSurfaceAtoms, null, atom))),
    ).toBe(platform);
  });

  it.each([
    ["/studio", true],
    ["/studio/orders", true],
    ["/orders", false],
  ])(
    "follows the route in a component the Studio draws outside its layout, such as the side panel or a confirmation, at %s (fails on an overlay of the Studio that takes the platform's variant, or one of the app that loses it)",
    async (path, isStudio) => {
      const dmsDefault = await drawn(alone);
      nuxtUi.button = softPlatformButton;
      const platform = await drawn(alone);
      vi.stubGlobal("useDmsRoute", () => ({ path }));
      const Overlay = defineComponent({
        setup(_, { slots }) {
          useStudioAtoms();
          return () => slots.default?.();
        },
      });
      expect(await drawn((atom) => h(Overlay, null, atom))).toBe(
        isStudio ? dmsDefault : platform,
      );
    },
  );
});

describe("the app wrapper of the Studio, around the shell's UApp", () => {
  it.each([
    ["/studio/orders", true],
    ["/orders", false],
  ])(
    "gives the toasts and overlays of %s the Studio's button variant only in the Studio (fails when the wrapper themes a route outside the Studio, or leaves the Studio's toast action on the platform's variant)",
    async (path, isStudio) => {
      const dmsDefault = await drawn(alone);
      nuxtUi.button = softPlatformButton;
      const platform = await drawn(alone);
      vi.stubGlobal("useDmsRoute", () => ({ path }));
      expect(await drawn((atom) => h(StudioAppWrapper, null, atom))).toBe(
        isStudio ? dmsDefault : platform,
      );
    },
  );
});

describe("the DMS default of the Studio's atoms", () => {
  const defaults = new Map<string, AtomProps>(
    Object.entries(DMS_ATOM_DEFAULTS),
  );
  const tuned = [...COMPONENT_ATOMS.values()].filter(({ keys }) =>
    keys.includes("fill"),
  );

  it.each(tuned)(
    "names every default variant a design system can set on $ui (fails when the Studio leaves a fill or a color to the platform)",
    ({ ui, keys }) => {
      expect(Object.keys(defaults.get(ui) ?? {}).sort()).toEqual(
        keys.includes("color") ? ["color", "variant"] : ["variant"],
      );
    },
  );

  it.each(tuned)(
    "draws $ui as it draws when it names nothing under the DMS's themes (fails when a theme's default changes without the Studio's)",
    async ({ ui }) => {
      expect(await drawn(alone, defaults.get(ui), ui)).toBe(
        await drawn(alone, {}, ui),
      );
    },
  );
});
