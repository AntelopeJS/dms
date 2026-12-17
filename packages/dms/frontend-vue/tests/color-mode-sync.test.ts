// @vitest-environment jsdom
/**
 * The color-mode plugin in the browser, in boot order: the server-rendered
 * pre-paint script runs while `<head>` parses, Nuxt UI's `useDark()` runs when
 * the app installs Nuxt UI, then the DMS plugins run. The `dms-color-mode`
 * cookie is the source of truth, and vueuse's store, which Nuxt UI's
 * components share, mirrors it both ways.
 *
 * @packageDocumentation
 */
import { runInThisContext } from "node:vm";
import { useHead } from "@unhead/vue";
import {
  createHead as createClientHead,
  renderDOMHead,
} from "@unhead/vue/client";
import {
  createHead as createServerHead,
  renderSSRHead,
} from "@unhead/vue/server";
import { useColorMode, useDark } from "@vueuse/core";
import {
  computed,
  createApp,
  createSSRApp,
  effectScope,
  reactive,
  ref,
  type EffectScope,
} from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dmsAppContext } from "./fixtures/dmsAppContext";
import { supportColorModes } from "./fixtures/dms-design";
import { defined } from "./helpers/defined";

interface ColorSchemeChange {
  matches: boolean;
}

type ColorSchemeListener = (change: ColorSchemeChange) => void;

type ClientHead = ReturnType<typeof createClientHead>;

const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";
const VUEUSE_STORAGE_KEY = "vueuse-color-scheme";
const colorSchemeListeners = new Set<ColorSchemeListener>();
const storedPreference = ref("system");
const cookieWrites = vi.fn();
const preference = computed({
  get: () => storedPreference.value,
  set: (next: string) => {
    cookieWrites(next);
    storedPreference.value = next;
  },
});
const route = reactive({ path: "/" });
let prefersDark = false;
let restoreColorModes: (() => void) | undefined;
let scope: EffectScope;
let clientHead: ClientHead | undefined;

vi.stubGlobal("defineDmsPlugin", <Setup>(setup: Setup) => setup);
vi.stubGlobal("useHead", useHead);
vi.stubGlobal("useDmsCookie", () => preference);
vi.stubGlobal("useDmsRoute", () => route);

const { default: colorModePlugin } =
  await import("../layers/dms-layout/app/plugins/color-mode");

async function renderServerHead(): Promise<string> {
  vi.stubEnv("SSR", true);
  const app = createSSRApp({ render: () => null });
  const head = createServerHead();
  app.use(head);
  await app.runWithContext(() => colorModePlugin(dmsAppContext(app)));
  vi.unstubAllEnvs();
  return (await renderSSRHead(head)).headTags;
}

let serverHead = await renderServerHead();

function stubSystemColorScheme(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === DARK_SCHEME_QUERY && prefersDark;
    },
    addEventListener: (_type: string, listener: ColorSchemeListener) =>
      colorSchemeListeners.add(listener),
    removeEventListener: (_type: string, listener: ColorSchemeListener) =>
      colorSchemeListeners.delete(listener),
  }));
}

function switchSystemColorScheme(isDark: boolean): void {
  prefersDark = isDark;
  colorSchemeListeners.forEach((listener) => listener({ matches: isDark }));
}

/** Parses the server's `<head>`, running its inline script as a browser would. */
function loadDocument(cookie?: string): void {
  if (cookie !== undefined) document.cookie = `dms-color-mode=${cookie}`;
  document.head.innerHTML = serverHead;
  const script = document.querySelector("script#dms-color-mode");
  runInThisContext(script?.textContent ?? "");
}

/** What `@nuxt/ui/vue-plugin` runs when the app installs it. */
function bootNuxtUi() {
  return defined(scope.run(() => useDark()));
}

/** A Nuxt UI color-mode component's store, `UDashboardSearch`'s theme group. */
function mountNuxtUiComponent() {
  return defined(scope.run(() => useColorMode()));
}

async function bootDmsPlugin(): Promise<void> {
  const app = createApp({ render: () => null });
  clientHead = createClientHead();
  app.use(clientHead);
  await scope.run(() =>
    app.runWithContext(() => colorModePlugin(dmsAppContext(app))),
  );
}

function htmlClasses(): string[] {
  return [...document.documentElement.classList];
}

/** Lets the watchers run and unhead patch the document. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve));
  if (clientHead) await renderDOMHead(clientHead);
}

beforeEach(() => {
  scope = effectScope();
  clientHead = undefined;
  prefersDark = false;
  storedPreference.value = "system";
  route.path = "/";
  cookieWrites.mockClear();
  localStorage.clear();
  document.cookie = "dms-color-mode=; max-age=0";
  document.head.innerHTML = "";
  document.documentElement.className = "";
  stubSystemColorScheme();
});

afterEach(async () => {
  scope.stop();
  colorSchemeListeners.clear();
  restoreColorModes?.();
  restoreColorModes = undefined;
  serverHead = await renderServerHead();
});

/** Makes the platform design system support only `modes` for the server render that follows and the client that boots after it. */
async function supportOnly(
  modes: Parameters<typeof supportColorModes>[0],
  path: string,
): Promise<void> {
  restoreColorModes = supportColorModes(modes);
  route.path = path;
  serverHead = await renderServerHead();
}

describe("pre-paint script", () => {
  it("hands vueuse the cookie's mode, so Nuxt UI boots agreeing", () => {
    localStorage.setItem(VUEUSE_STORAGE_KEY, "light");

    document.documentElement.classList.add("light");

    loadDocument("%22dark%22");

    expect(localStorage.getItem(VUEUSE_STORAGE_KEY)).toBe("dark");
    expect(htmlClasses()).toEqual(["dark"]);
    expect(bootNuxtUi().value).toBe(true);
    expect(htmlClasses()).toEqual(["dark"]);
  });

  it.each([
    {
      source: "light as useDmsCookie writes it, on a dark system",
      cookie: "%22light%22",
      prefersDark: true,
      stored: "light",
      painted: "light",
    },
    {
      source: "a raw dark",
      cookie: "dark",
      prefersDark: false,
      stored: "dark",
      painted: "dark",
    },
    {
      source: "system on a dark system",
      cookie: "%22system%22",
      prefersDark: true,
      stored: "auto",
      painted: "dark",
    },
    {
      source: "no cookie on a light system",
      cookie: undefined,
      prefersDark: false,
      stored: "auto",
      painted: "light",
    },
    {
      source: "an unknown value on a dark system",
      cookie: "%22sepia%22",
      prefersDark: true,
      stored: "auto",
      painted: "dark",
    },
  ])(
    "stores $stored and paints $painted for $source",
    ({ cookie, prefersDark: isDark, stored, painted }) => {
      prefersDark = isDark;

      loadDocument(cookie);

      expect(localStorage.getItem(VUEUSE_STORAGE_KEY)).toBe(stored);
      expect(htmlClasses()).toEqual([painted]);
    },
  );

  it("is left in place by the client head, which neither removes nor re-inserts it", async () => {
    loadDocument("%22dark%22");
    bootNuxtUi();
    await bootDmsPlugin();
    await settle();

    expect(document.querySelectorAll("script#dms-color-mode")).toHaveLength(1);
  });

  it("is never inserted by the client head when the page was rendered without it", async () => {
    bootNuxtUi();
    await bootDmsPlugin();
    await settle();

    expect(document.querySelectorAll("script#dms-color-mode")).toHaveLength(0);
  });
});

describe("sync with Nuxt UI's store", () => {
  it("boots without writing either side when the script already agreed", async () => {
    storedPreference.value = "dark";
    loadDocument("%22dark%22");
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    bootNuxtUi();
    await bootDmsPlugin();
    await settle();

    expect(setItem).not.toHaveBeenCalled();
    expect(cookieWrites).not.toHaveBeenCalled();
    expect(htmlClasses()).toEqual(["dark"]);
    setItem.mockRestore();
  });

  it("brings the store in line on boot when the pre-paint script did not run", async () => {
    storedPreference.value = "dark";
    localStorage.setItem(VUEUSE_STORAGE_KEY, "light");

    const isDark = bootNuxtUi();
    await bootDmsPlugin();
    await settle();

    expect(isDark.value).toBe(true);
    expect(htmlClasses()).toEqual(["dark"]);
    expect(cookieWrites).not.toHaveBeenCalled();
  });

  it("mirrors a preference change into the store Nuxt UI's components read", async () => {
    loadDocument();
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();

    preference.value = "dark";
    await settle();

    expect(component.store.value).toBe("dark");
    expect(htmlClasses()).toEqual(["dark"]);
    expect(cookieWrites.mock.calls).toEqual([["dark"]]);

    preference.value = "system";
    await settle();

    expect(component.store.value).toBe("auto");
    expect(htmlClasses()).toEqual(["light"]);
  });

  it("writes a theme picked in a Nuxt UI component back to the cookie", async () => {
    loadDocument();
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();

    component.store.value = "dark";
    await settle();

    expect(cookieWrites.mock.calls).toEqual([["dark"]]);
    expect(htmlClasses()).toEqual(["dark"]);

    component.store.value = "auto";
    await settle();

    expect(cookieWrites.mock.calls).toEqual([["dark"], ["system"]]);
  });

  it.each([true, false])(
    "keeps the class when an explicit mode gives way to a system that resolves the same (dark system: %s)",
    async (isDark) => {
      const mode = isDark ? "dark" : "light";
      prefersDark = isDark;
      storedPreference.value = mode;
      loadDocument(`%22${mode}%22`);
      bootNuxtUi();
      await bootDmsPlugin();
      await settle();

      preference.value = "system";
      await settle();

      expect(htmlClasses()).toEqual([mode]);
    },
  );

  it("follows the system color scheme while the preference is system", async () => {
    loadDocument();
    bootNuxtUi();
    await bootDmsPlugin();
    await settle();
    expect(htmlClasses()).toEqual(["light"]);

    switchSystemColorScheme(true);
    await settle();

    expect(htmlClasses()).toEqual(["dark"]);
  });
});

describe("a design system that supports one mode", () => {
  const DASHBOARD = "/dashboard/orders";
  const STUDIO = "/studio/kora";

  it.each([
    { modes: ["dark"] as const, cookie: "%22light%22", forced: "dark" },
    { modes: ["light"] as const, cookie: "%22dark%22", forced: "light" },
  ])(
    "hands vueuse and paints the $forced mode of a $modes system over the cookie ($cookie), so Nuxt UI boots agreeing",
    async ({ modes, cookie, forced }) => {
      await supportOnly(modes, DASHBOARD);
      prefersDark = forced === "light";

      loadDocument(cookie);

      expect(localStorage.getItem(VUEUSE_STORAGE_KEY)).toBe(forced);
      expect(htmlClasses()).toEqual([forced]);
      expect(bootNuxtUi().value).toBe(forced === "dark");
      expect(htmlClasses()).toEqual([forced]);
    },
  );

  it.each([STUDIO, "/dms-preview"])(
    "hands vueuse the cookie's mode on %s, which the platform's modes do not reach",
    async (path) => {
      await supportOnly(["dark"], path);

      loadDocument("%22light%22");

      expect(localStorage.getItem(VUEUSE_STORAGE_KEY)).toBe("light");
      expect(htmlClasses()).toEqual(["light"]);
    },
  );

  it("holds the store and the class on the forced mode without ever writing the cookie, then follows the choice again on the Studio and back", async () => {
    await supportOnly(["dark"], DASHBOARD);
    storedPreference.value = "light";
    loadDocument("%22light%22");
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();
    await settle();

    expect(component.store.value).toBe("dark");
    expect(htmlClasses()).toEqual(["dark"]);

    route.path = STUDIO;
    await settle();

    expect(component.store.value).toBe("light");
    expect(htmlClasses()).toEqual(["light"]);

    route.path = DASHBOARD;
    await settle();

    expect(component.store.value).toBe("dark");
    expect(htmlClasses()).toEqual(["dark"]);
    expect(cookieWrites).not.toHaveBeenCalled();
    expect(storedPreference.value).toBe("light");
  });

  it("never writes the cookie for a theme a Nuxt UI component stores while the mode is forced, so the user's choice survives", async () => {
    await supportOnly(["dark"], DASHBOARD);
    storedPreference.value = "light";
    loadDocument("%22light%22");
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();
    await settle();

    component.store.value = "auto";
    await settle();

    expect(cookieWrites).not.toHaveBeenCalled();
    expect(storedPreference.value).toBe("light");
  });

  it("still writes a theme picked in a Nuxt UI component back to the cookie on the Studio", async () => {
    await supportOnly(["dark"], STUDIO);
    loadDocument();
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();
    await settle();

    component.store.value = "dark";
    await settle();

    expect(cookieWrites.mock.calls).toEqual([["dark"]]);
    expect(htmlClasses()).toEqual(["dark"]);
  });

  it("follows the cookie again once the system supports both modes", async () => {
    storedPreference.value = "light";
    loadDocument("%22light%22");
    bootNuxtUi();
    await bootDmsPlugin();
    const component = mountNuxtUiComponent();
    await settle();

    expect(component.store.value).toBe("light");
    expect(htmlClasses()).toEqual(["light"]);
  });
});
