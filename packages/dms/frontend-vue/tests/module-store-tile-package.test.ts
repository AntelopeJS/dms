// @vitest-environment jsdom
/**
 * A store module that is not installed shows its npm package with a copy
 * button, which copies the whole name, not the truncated text.
 *
 * @packageDocumentation
 */
import { computed, createApp, h, ref, watch, type App } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import ModuleStoreTile from "../layers/dms-layout/app/entries/components/pages/modules/ModuleStoreTile";
import { toModuleStoreEntry } from "../layers/dms-layout/app/entries/utils/module-store-catalog";
import { listingEntry } from "./helpers/module-store-catalog-fixtures";
import { UButton } from "./helpers/mockup-ui-stubs";

const LONG_PACKAGE = "@antelopejs/dms-a-module-name-long-enough-to-truncate";

let app: App | undefined;
let host: HTMLDivElement;

beforeEach(() => {
  Object.entries({ computed, ref, watch }).forEach(([key, value]) =>
    vi.stubGlobal(key, value),
  );
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (value: string) => value,
  }));
  host = document.createElement("div");
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  vi.unstubAllGlobals();
});

function mountTile(overrides: Parameters<typeof listingEntry>[1] = {}) {
  const entry = {
    ...toModuleStoreEntry(listingEntry("media", overrides)),
    catalogCategory: "Content",
  };
  app = createApp({ render: () => h(ModuleStoreTile, { entry }) });
  for (const name of ["DmsIconWell", "DmsStatusPill", "UIcon", "ULink"])
    app.component(name, () => null);
  app.component("UTooltip", (_props, { slots }) => slots.default?.());
  app.component("UButton", UButton);
  app.mount(host);
}

function copyButton(): HTMLButtonElement | null {
  return host.querySelector("button[aria-label^='dms.button.cop']");
}

/**
 * jsdom has no `ClipboardItem`, so `@vueuse/core` falls back to copying through
 * a selected textarea, which this records.
 */
function stubExecCommand() {
  const copied: string[] = [];
  Object.defineProperty(window.navigator, "clipboard", {
    value: {},
    configurable: true,
  });
  Object.defineProperty(document, "execCommand", {
    value: vi.fn(() => {
      copied.push(document.querySelector("textarea")?.value ?? "");
      return true;
    }),
    configurable: true,
  });
  return copied;
}

it("copies the full package name and shows the copied state", async () => {
  const copied = stubExecCommand();
  mountTile({ package: LONG_PACKAGE });
  const button = copyButton();
  expect(button?.getAttribute("aria-label")).toBe("dms.button.copy");

  button?.click();
  await vi.waitFor(() => expect(copied).toHaveLength(1));
  expect(copied).toEqual([LONG_PACKAGE]);
  await vi.waitFor(() =>
    expect(copyButton()?.getAttribute("aria-label")).toBe("dms.button.copied"),
  );
});

it.each([
  ["an installed module", { state: "active", installedVersion: "0.5.0" }],
  ["a working copy", { isWorkingCopy: true }],
] as const)("offers no copy button on %s", (_label, overrides) => {
  mountTile(overrides);
  expect(copyButton()).toBeNull();
});
