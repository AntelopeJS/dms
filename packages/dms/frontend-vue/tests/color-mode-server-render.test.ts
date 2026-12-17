/**
 * The color-mode plugin as the server runs it: the `<html>` tag of the rendered
 * document already carries an explicit preference, so the first paint is right
 * without waiting for JavaScript, and `system` is left to the pre-paint script.
 *
 * @packageDocumentation
 */
import { useHead } from "@unhead/vue";
import { createHead, renderSSRHead } from "@unhead/vue/server";
import { type Ref, createSSRApp, reactive, ref } from "vue";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dmsAppContext } from "./fixtures/dmsAppContext";
import { supportColorModes } from "./fixtures/dms-design";
import { defined } from "./helpers/defined";

interface CookieOptions {
  default: () => string;
  maxAge?: number;
}

const COLOR_MODE_COOKIE = "dms-color-mode";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;
const requestCookies = new Map<string, unknown>();
const cookieRefs: Ref<unknown>[] = [];
const cookieReads = vi.fn<(name: string, options: CookieOptions) => void>();
const route = reactive({ path: "/" });
let restoreColorModes: (() => void) | undefined;

vi.stubGlobal("defineDmsPlugin", <Setup>(setup: Setup) => setup);
vi.stubGlobal("useHead", useHead);
vi.stubGlobal("useDmsRoute", () => route);
vi.stubGlobal("useDmsCookie", (name: string, options: CookieOptions) => {
  cookieReads(name, options);
  const cookie = ref(
    requestCookies.has(name) ? requestCookies.get(name) : options.default(),
  );
  cookieRefs.push(cookie);
  return cookie;
});

const { default: colorModePlugin } =
  await import("../layers/dms-layout/app/plugins/color-mode");

async function renderHead(preference?: string) {
  if (preference !== undefined)
    requestCookies.set(COLOR_MODE_COOKIE, preference);
  const app = createSSRApp({ render: () => null });
  const head = createHead();
  app.use(head);
  await app.runWithContext(() => colorModePlugin(dmsAppContext(app)));
  return renderSSRHead(head);
}

beforeEach(() => {
  requestCookies.clear();
  cookieRefs.length = 0;
  cookieReads.mockClear();
  route.path = "/";
});

afterEach(() => {
  restoreColorModes?.();
  restoreColorModes = undefined;
});

it.each(["light", "dark"])(
  "renders the %s class on <html> for an explicit preference",
  async (preference) => {
    const { htmlAttrs } = await renderHead(preference);

    expect(htmlAttrs).toContain(` class="${preference}"`);
  },
);

it.each([undefined, "system", "sepia"])(
  "leaves the class to the browser for a %s preference",
  async (preference) => {
    const { htmlAttrs } = await renderHead(preference);

    expect(htmlAttrs).not.toContain("class");
  },
);

it("reads the dms-color-mode cookie, kept a year and defaulting to system", async () => {
  await renderHead();

  expect(cookieReads).toHaveBeenCalledOnce();
  const [name, options] = defined(cookieReads.mock.calls[0]);
  expect(name).toBe(COLOR_MODE_COOKIE);
  expect(options.maxAge).toBe(ONE_YEAR_IN_SECONDS);
  expect(options.default()).toBe("system");
});

it("ships the pre-paint script as a classic inline script in <head>", async () => {
  const { headTags, bodyTags, bodyTagsOpen } = await renderHead("dark");

  expect(headTags).toMatch(/<script id="dms-color-mode">\(\(\) => \{/);
  expect(bodyTags + bodyTagsOpen).toBe("");
});

it.each([
  { modes: ["dark"] as const, cookie: "light", rendered: "dark" },
  { modes: ["light"] as const, cookie: "dark", rendered: "light" },
  { modes: ["dark"] as const, cookie: "system", rendered: "dark" },
  { modes: ["light"] as const, cookie: undefined, rendered: "light" },
])(
  "renders the $rendered class of a $modes system on the dashboard whatever the cookie says ($cookie)",
  async ({ modes, cookie, rendered }) => {
    restoreColorModes = supportColorModes(modes);
    route.path = "/dashboard/orders";

    const { htmlAttrs } = await renderHead(cookie);

    expect(htmlAttrs).toContain(` class="${rendered}"`);
  },
);

it.each(["/studio", "/studio/kora", "/dms-preview"])(
  "keeps the cookie's mode on %s under a dark-only system, which the Studio and its frames draw under their own scheme",
  async (path) => {
    restoreColorModes = supportColorModes(["dark"]);
    route.path = path;

    const { htmlAttrs } = await renderHead("light");

    expect(htmlAttrs).toContain(' class="light"');
  },
);

it("leaves the class to the browser on the Studio under a single-mode system and a system preference", async () => {
  restoreColorModes = supportColorModes(["dark"]);
  route.path = "/studio/kora";

  const { htmlAttrs } = await renderHead("system");

  expect(htmlAttrs).not.toContain("class");
});

it("keeps the user's choice when the system supports both modes", async () => {
  route.path = "/dashboard/orders";

  const { htmlAttrs } = await renderHead("light");

  expect(htmlAttrs).toContain(' class="light"');
});

it("never writes the cookie to force a mode, so the choice comes back with both modes", async () => {
  restoreColorModes = supportColorModes(["dark"]);
  route.path = "/dashboard/orders";

  await renderHead("light");

  expect(cookieRefs.map((cookie) => cookie.value)).toEqual(["light"]);
});
