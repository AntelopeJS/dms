import { createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { JSDOM } from "jsdom";
import { afterEach, expect, it, vi } from "vitest";
import ModuleStoreBanners from "../layers/dms-layout/app/build/components/pages/modules/ModuleStoreBanners.vue";
import { FRONTEND_BUILD_COMMAND } from "../layers/dms-layout/app/build/utils/module-store-catalog";
import type { StoreFrontendNotice } from "../layers/dms-layout/app/composables/page/useModuleStoreActions";
import type { StoreListing } from "../layers/dms-core/app/types/module-store";
import enGb from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";

afterEach(() => vi.unstubAllGlobals());

const FRONTEND_DESCRIPTIONS = new Map([
  [
    "modules.store.frontend.dev.description",
    enGb.modules.store.frontend.dev.description,
  ],
  [
    "modules.store.frontend.production.description",
    enGb.modules.store.frontend.production.description,
  ],
  [
    "modules.store.frontend.unknown.description",
    enGb.modules.store.frontend.unknown.description,
  ],
]);

const I18nTStub = defineComponent({
  props: {
    keypath: { type: String, required: true },
    tag: { type: String, default: "span" },
  },
  setup(props, { slots }) {
    return () => {
      const message = FRONTEND_DESCRIPTIONS.get(props.keypath) ?? props.keypath;
      if (!message.includes("{command}")) {
        return h(props.tag, message);
      }
      const [before, after] = message.split("{command}");
      return h(props.tag, [before, slots.command?.(), after]);
    };
  },
});

const NoticeBannerStub = defineComponent({
  props: {
    title: { type: String, default: undefined },
    description: { type: String, default: undefined },
    tone: { type: String, default: undefined },
  },
  setup(props, { slots }) {
    return () =>
      h("section", { "data-tone": props.tone }, [
        props.title ? h("h2", props.title) : null,
        slots.description ? slots.description() : h("p", props.description),
      ]);
  },
});

async function renderBanners(props: {
  listing?: StoreListing;
  frontendNotice: StoreFrontendNotice | null;
}) {
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => `[${key}]` }));
  const app = createSSRApp({
    render: () =>
      h(ModuleStoreBanners, {
        listing: props.listing,
        frontendNotice: props.frontendNotice,
      }),
  });
  app.component("I18nT", I18nTStub);
  app.component("DmsNoticeBanner", NoticeBannerStub);
  app.component("DmsCopyButton", (buttonProps: { value: string }) =>
    h("button", { "data-copy-value": buttonProps.value }),
  );
  return new JSDOM(await renderToString(app)).window.document;
}

function baseListing(overrides: Partial<StoreListing> = {}): StoreListing {
  return {
    enabled: true,
    modules: [],
    busy: false,
    interfaceVersion: "0.15.0",
    dev: false,
    ...overrides,
  };
}

it.each(["production", "unknown"] as const)(
  "renders a copy button for the build command on the %s frontend notice",
  async (key) => {
    const document = await renderBanners({
      frontendNotice: { key, names: "Media" },
    });
    const copyButton = document.querySelector("button[data-copy-value]");
    expect(copyButton?.getAttribute("data-copy-value")).toBe(
      FRONTEND_BUILD_COMMAND,
    );
    const wrapper = copyButton?.parentElement;
    expect(wrapper?.tagName).toBe("SPAN");
    expect(wrapper?.classList.contains("inline-flex")).toBe(true);
    expect(wrapper?.classList.contains("items-center")).toBe(true);
    expect(wrapper?.classList.contains("gap-1")).toBe(true);
    const code = wrapper?.querySelector("code");
    expect(code?.textContent?.trim()).toBe(FRONTEND_BUILD_COMMAND);
    expect(code?.nextElementSibling).toBe(copyButton);
  },
);

it("does not render a copy button on the dev frontend notice", async () => {
  const document = await renderBanners({
    frontendNotice: { key: "dev", names: "Media" },
  });
  expect(document.querySelector("section")).not.toBeNull();
  expect(document.querySelector("button[data-copy-value]")).toBeNull();
  expect(document.querySelector("code")).toBeNull();
});

it("keeps the config error and disabled banners without a copy button", async () => {
  const configErrorDoc = await renderBanners({
    listing: baseListing({ configError: "Invalid config" }),
    frontendNotice: null,
  });
  expect(configErrorDoc.querySelector("section")?.textContent).toContain(
    "[modules.store.config_error]",
  );
  expect(configErrorDoc.querySelector("button[data-copy-value]")).toBeNull();

  const disabledDoc = await renderBanners({
    listing: baseListing({ enabled: false }),
    frontendNotice: null,
  });
  expect(disabledDoc.querySelector("section")?.textContent).toContain(
    "[modules.store.disabled.title]",
  );
  expect(disabledDoc.querySelector("button[data-copy-value]")).toBeNull();
});
