// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, shallowRef } from "vue";
import { createI18n } from "vue-i18n";
import { useToast } from "@nuxt/ui/composables/useToast";
import type { DmsMiddleware, DmsRoute } from "#dms/frontend-module";

const pageError = shallowRef<{ statusCode: number } | null>(null);
const navigateDms = vi.fn();

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("defineDmsMiddleware", (handler: DmsMiddleware) => handler);
  vi.stubGlobal("useDmsError", () => pageError);
  vi.stubGlobal("abortDmsNavigation", () => false);
  vi.stubGlobal("navigateDms", navigateDms);
  vi.stubGlobal("useSiteLayout", () => ({
    siteLayout: { value: {} },
    findMatchingRoute: () => ({ metadata: {} }),
  }));
  vi.stubGlobal("useDmsUserSession", () => ({ loggedIn: { value: false } }));
  vi.stubGlobal("usePermissions", () => ({ loadPermissions: vi.fn() }));
  vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
});

afterEach(() => {
  pageError.value = null;
  navigateDms.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function loadMiddleware(): Promise<DmsMiddleware> {
  const module = await import("../layers/dms-auth/app/middleware/auth");
  return module.default;
}

const privateRoute: DmsRoute = {
  path: "/projects/project",
  fullPath: "/projects/project",
  query: {},
  params: {},
  matched: [{}],
  meta: { auth: true },
};

describe("auth middleware", () => {
  it("aborts without throwing when the page already raised an error", async () => {
    pageError.value = { statusCode: 404 };
    const middleware = await loadMiddleware();

    await expect(middleware(privateRoute, privateRoute)).resolves.toBe(false);
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("shows a failed permission load and still lets the signed-in user through", async () => {
    const toast = { add: vi.fn(() => ({ id: "failure" })), remove: vi.fn() };
    vi.stubGlobal("useToast", () => toast);
    vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
    vi.stubGlobal("useDmsUserSession", () => ({
      loggedIn: { value: true },
      user: { value: { isValidated: true } },
    }));
    vi.stubGlobal("usePermissions", () => ({
      loadPermissions: () => Promise.reject(new Error("unreachable")),
    }));
    const middleware = await loadMiddleware();

    await expect(
      middleware(privateRoute, privateRoute),
    ).resolves.toBeUndefined();

    expect(toast.add).toHaveBeenCalledTimes(1);
    expect(toast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: "error.500.description" }),
    );
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("resolves the toast inside the app context the engine runs the middleware in", async () => {
    vi.stubGlobal("useToast", useToast);
    vi.stubGlobal("useDmsState", () => ({ value: new WeakMap() }));
    vi.stubGlobal("getPluginI18n", () => ({
      i18n: createI18n({
        legacy: false,
        locale: "en",
        messages: { en: { error: { "500": { description: "Try again" } } } },
      }).global,
    }));
    vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
    vi.stubGlobal("useDmsUserSession", () => ({
      loggedIn: { value: true },
      user: { value: { isValidated: true } },
    }));
    vi.stubGlobal("usePermissions", () => ({
      loadPermissions: () => Promise.reject(new Error("unreachable")),
    }));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const middleware = await loadMiddleware();

    await createApp({}).runWithContext(() =>
      middleware(privateRoute, privateRoute),
    );

    expect(warn).not.toHaveBeenCalledWith(
      expect.stringContaining("inject() can only be used"),
    );
  });

  it("lets the signed-in user through a failed permission load during SSR without a loaded catalog", async () => {
    vi.stubEnv("SSR", true);
    vi.stubGlobal("getPluginI18n", () => ({
      i18n: createI18n({ legacy: false, locale: "en", messages: { en: {} } })
        .global,
    }));
    vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
    vi.stubGlobal("useDmsUserSession", () => ({
      loggedIn: { value: true },
      user: { value: { isValidated: true } },
    }));
    vi.stubGlobal("usePermissions", () => ({
      loadPermissions: () => Promise.reject(new Error("unreachable")),
    }));
    const middleware = await loadMiddleware();

    await expect(
      middleware(privateRoute, privateRoute),
    ).resolves.toBeUndefined();
    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("still sends a signed-out visitor to the login page", async () => {
    const middleware = await loadMiddleware();

    await middleware(privateRoute, privateRoute);

    expect(navigateDms).toHaveBeenCalledWith({
      path: "/auth",
      query: { redirect: "/projects/project" },
    });
  });
});

it("sends a signed-out visitor of a page whose path only starts like the sign-in page's to it (fails when /auth matches /authors)", async () => {
  const middleware = await loadMiddleware();
  const to = { ...privateRoute, path: "/authors", fullPath: "/authors" };

  await middleware(to, privateRoute);

  expect(navigateDms.mock.calls).toEqual([
    [{ path: "/auth", query: { redirect: "/authors" } }],
  ]);
});

describe("auth middleware, for a signed-in user whose email is not validated", () => {
  function signInUnvalidated(mustValidateEmail: boolean) {
    vi.stubGlobal("useDmsRuntimeConfig", () => ({
      public: { dms: { mustValidateEmail } },
    }));
    vi.stubGlobal("useDmsUserSession", () => ({
      loggedIn: { value: true },
      user: { value: { isValidated: false } },
    }));
  }

  it("goes to the validation of a private page's link, though the page the layout hides from them raised a 404", async () => {
    signInUnvalidated(true);
    pageError.value = { statusCode: 404 };
    const middleware = await loadMiddleware();

    await middleware(privateRoute, privateRoute);

    expect(navigateDms.mock.calls).toEqual([
      [{ path: "/auth/validate", query: { redirect: "/projects/project" } }],
    ]);
  });

  it("comes back to the page they asked for, when the route moved on while the middleware waited", async () => {
    signInUnvalidated(true);
    const to = { ...privateRoute };
    vi.stubGlobal("useSiteLayout", () => ({
      siteLayout: { value: undefined },
      loadSiteLayout: async () => {
        to.path = to.fullPath = "/first-public-page";
      },
      findMatchingRoute: () => ({ metadata: {} }),
    }));
    const middleware = await loadMiddleware();

    await middleware(to, privateRoute);

    expect(navigateDms).toHaveBeenCalledWith({
      path: "/auth/validate",
      query: { redirect: "/projects/project" },
    });
  });

  it("reads a public page", async () => {
    signInUnvalidated(true);
    vi.stubGlobal("useSiteLayout", () => ({
      siteLayout: { value: {} },
      findMatchingRoute: () => ({ metadata: { publicAccess: true } }),
    }));
    const middleware = await loadMiddleware();

    await middleware(privateRoute, privateRoute);

    expect(navigateDms).not.toHaveBeenCalled();
  });

  it("opens the page where emails are not validated", async () => {
    signInUnvalidated(false);
    const middleware = await loadMiddleware();

    await middleware(privateRoute, privateRoute);

    expect(navigateDms).not.toHaveBeenCalled();
  });
});
