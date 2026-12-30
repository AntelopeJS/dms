import { type Component, createSSRApp, defineComponent, h } from "vue";
import { renderToString } from "vue/server-renderer";
import { vi } from "vitest";
import { createI18n } from "vue-i18n";
import type { DmsBrandingLogo } from "../../layers/dms-core/app/entries/shared/types/app-config";
import en from "../../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import fr from "../../layers/dms-layout/app/entries/i18n/locales/layout-fr-FR.json";

const EMAIL_ELEMENTS = {
  EHtml: "html",
  EHead: "head",
  EBody: "body",
  EContainer: "div",
  ESection: "section",
  EHeading: "h1",
  EText: "p",
  EButton: "a",
  EImg: "img",
  EHr: "hr",
  EPreview: "span",
};

function emailElement(tag: string) {
  return defineComponent({
    inheritAttrs: false,
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(tag, { src: attrs.src }, slots.default?.()),
  });
}

export interface EmailRenderOptions {
  locale?: string;
  appConfig?: {
    branding?: {
      logo?: Partial<DmsBrandingLogo> | { default?: { light: string } };
    };
  };
  runtimeConfig?: { public: { dms?: { clientBaseUrl?: string } } };
}

/** Server-renders a built-in email component with plain HTML stubs for `E*` tags. */
export async function renderEmailTemplate(
  component: Component,
  props: Parameters<typeof createSSRApp>[1],
  options: EmailRenderOptions = {},
): Promise<string> {
  const {
    locale = "en",
    appConfig = {},
    runtimeConfig = { public: {} },
  } = options;
  vi.stubGlobal("useDmsAppConfig", () => appConfig);
  vi.stubGlobal("useDmsRuntimeConfig", () => runtimeConfig);
  try {
    const app = createSSRApp(component, props);
    app.use(
      createI18n({
        legacy: false,
        locale,
        fallbackLocale: "en",
        messages: { en, fr },
      }),
    );
    for (const [name, tag] of Object.entries(EMAIL_ELEMENTS)) {
      app.component(name, emailElement(tag));
    }
    return await renderToString(app);
  } finally {
    vi.unstubAllGlobals();
  }
}
