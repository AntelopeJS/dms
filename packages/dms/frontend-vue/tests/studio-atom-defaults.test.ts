// @vitest-environment jsdom
import { createHead } from "@unhead/vue/client";
import {
  type App,
  createApp,
  type FunctionalComponent,
  h,
  nextTick,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UButton from "@nuxt/ui/components/Button.vue";
import { useAppConfig } from "@nuxt/ui/runtime/vue/composables/useAppConfig.js";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import MockupLayout from "../layers/dms-layout/app/custom-layouts/MockupLayout.vue";
import { designUi } from "../layers/dms-layout/app/theme/design";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import design from "./fixtures/dms-design";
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
const dmsButton = dmsAppConfig.ui.button;

/** The app config's `ui.button` of a platform design system whose button setting draws every button soft. */
const softPlatformButton = designUi(
  { button: dmsButton },
  { ...design, ui: { button: { defaultVariants: { variant: "soft" } } } },
).button;

let app: App | undefined;

async function mounted(render: () => ReturnType<typeof h>): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  app = createApp({ render });
  app.use(createHead());
  app.component("UDashboardGroup", DashboardGroup);
  app.component("UButton", UButton);
  app.mount(host);
  await nextTick();
  return host;
}

async function buttonClass(
  render: (button: () => ReturnType<typeof h>) => ReturnType<typeof h>,
  props: Record<string, string> = {},
): Promise<string | undefined> {
  const host = await mounted(() =>
    render(() => h(UButton, { label: "Save", ...props })),
  );
  const drawn = host.querySelector("button")?.className;
  app?.unmount();
  app = undefined;
  host.remove();
  return drawn;
}

const alone = (button: () => ReturnType<typeof h>) => button();
const inStudio = (button: () => ReturnType<typeof h>) =>
  h(MockupLayout, null, button);

beforeEach(() => {
  stubMockupRuntime();
  nuxtUi.button = dmsButton;
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("data-dms-studio");
  nuxtUi.button = dmsButton;
  vi.unstubAllGlobals();
});

describe("a platform design system's button setting", () => {
  it("leaves a Studio button that names no variant as the DMS default draws it (fails when the platform's default variant reaches the Studio's chrome)", async () => {
    const dmsDefault = await buttonClass(alone);
    nuxtUi.button = softPlatformButton;
    expect(await buttonClass(inStudio)).toBe(dmsDefault);
  });

  it("still draws a button outside the Studio with the platform's variant (fails when the Studio's scope reaches the rest of the DMS)", async () => {
    const dmsDefault = await buttonClass(alone);
    nuxtUi.button = softPlatformButton;
    const platform = await buttonClass(alone);
    expect(platform).not.toBe(dmsDefault);
    expect(platform).toBe(await buttonClass(alone, { variant: "soft" }));
  });
});
