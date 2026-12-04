import { expect, it, vi } from "vitest";
import { createSSRApp, h } from "vue";
import { renderToString } from "vue/server-renderer";
import EmailLayout from "../layers/dms-layout/app/emails/components/EmailLayout.vue";

vi.mock("virtual:dms-design", () => ({
  default: { uiColors: {}, inputRoles: {}, brand: {}, preview: true },
}));

it("draws, in a preview, the logo the local dashboard serves under publicLogoOnly; a layout that ignores the preview fails it", async () => {
  vi.stubGlobal("useDmsAppConfig", () => ({
    branding: { logo: { email: { light: "/assets/logo-email.png" } } },
  }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({
    public: { dms: { clientBaseUrl: "http://127.0.0.1:3457" } },
  }));
  const app = createSSRApp({
    render: () =>
      h(
        EmailLayout,
        { publicLogoOnly: true },
        { default: () => h("p", "Body") },
      ),
  });
  for (const name of [
    "EHtml",
    "EHead",
    "EBody",
    "EContainer",
    "ESection",
    "EHeading",
    "EHr",
    "EPreview",
  ])
    app.component(name, (_, { slots }) => h("div", slots.default?.()));
  app.component("EImg", (_, { attrs }) => h("img", { src: attrs.src }));
  const html = await renderToString(app);
  vi.unstubAllGlobals();
  expect(html).toContain('src="http://127.0.0.1:3457/assets/logo-email.png"');
});
