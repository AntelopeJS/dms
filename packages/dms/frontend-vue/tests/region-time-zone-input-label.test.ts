// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { computed, createApp, h, ref, type App } from "vue";
import SelectMenu from "@nuxt/ui/components/SelectMenu.vue";
import FormField from "@nuxt/ui/components/FormField.vue";
import { host, t } from "./helpers/form-runtime";
import { defined } from "./helpers/defined";

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  vi.unstubAllGlobals();
});

it("names the time zone trigger by its field label and keeps 'Show options' as a description; fails on an aria-label that hides the label", async () => {
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("useI18n", () => ({ t, locale: ref("en-GB") }));
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref({}) }));
  const { default: Input } =
    await import("../layers/dms-layout/app/build/components/pages/settings/region/RegionTimeZoneInput.vue");
  app = createApp({
    render: () =>
      h(FormField, { name: "zone", label: "Time zone" }, () =>
        h(Input),
      ),
  });
  app.component("USelectMenu", SelectMenu);
  app.mount(host);
  const trigger = defined(
    host.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]'),
  );
  expect(trigger.getAttribute("aria-label")).toBeNull();
  expect([...(trigger.labels ?? [])].map((label) => label.textContent)).toEqual(
    [expect.stringContaining("Time zone")],
  );
  expect(trigger.getAttribute("aria-description")).toBe(
    t("dms.a11y.show_options"),
  );
});
