// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { computed, ref } from "vue";
import type { CommandPaletteGroup } from "@nuxt/ui";
import { dmsAppContext, emptyApp } from "./fixtures/dmsAppContext";
import { defined } from "./helpers/defined";

const toast = vi.fn();
const presentError = vi.fn();
let registered: { groups: () => CommandPaletteGroup[] } | undefined;

beforeEach(() => {
  toast.mockReset();
  presentError.mockReset();
  for (const [name, value] of Object.entries({
    computed,
    defineDmsPlugin: (setup: () => void) => setup,
    useDmsApp: () => ({ $i18n: { locales: ref([]), locale: ref("en") } }),
    getAppTranslation: () => ({ t: (key: string) => key }),
    useToast: () => ({ add: toast }),
    useApiErrorPresenter: () => ({ presentError }),
    useLogout: () => ({ logout: vi.fn() }),
    useUserLanguage: () => ({ changeLanguage: vi.fn() }),
    registerCommandPaletteSource: (source: typeof registered) => {
      registered = source;
    },
    ACCOUNT_MENU_ENTRIES: [],
  }))
    vi.stubGlobal(name, value);
});

afterEach(() => {
  registered = undefined;
  vi.unstubAllGlobals();
});

async function copyUrl(): Promise<void> {
  const { default: setup } =
    await import("../layers/dms-layout/app/plugins/command-palette-session.client");
  await setup(dmsAppContext(emptyApp()));
  const item = defined(registered)
    .groups()
    .flatMap((group) => group.items ?? [])
    .find(({ label }) => label === "commandPalette.session.copyUrl");
  defined(item).onSelect?.(new Event("select"));
  await new Promise((done) => setTimeout(done));
}

it("says the URL is copied once the clipboard holds it", async () => {
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  await copyUrl();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(window.location.href);
  expect(toast).toHaveBeenCalledExactlyOnceWith({
    title: "commandPalette.session.urlCopied",
  });
});

it.each([
  ["refuses it", { writeText: () => Promise.reject(new Error("denied")) }],
  ["has no clipboard", undefined],
])(
  "says the copy failed when the browser %s (fails when it announces a copy that never happened)",
  async (_case, clipboard) => {
    vi.stubGlobal("navigator", { clipboard });
    Object.assign(document, { execCommand: () => false });
    await copyUrl();
    expect(toast).not.toHaveBeenCalled();
    expect(presentError).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      fallbackKey: "commandPalette.session.copyFailed",
    });
  },
);
