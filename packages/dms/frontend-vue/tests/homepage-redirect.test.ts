// @vitest-environment jsdom
import { router } from "@inertiajs/vue3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "vue";
import { finishedVisit } from "./fixtures/inertiaVisit";

const engine = await import("#dms/frontend-module");

const visits: { url: unknown; replace: boolean }[] = [];
const askToLeave = vi.fn((): false | undefined => undefined);

function standOn(path: string) {
  const runtime = engine.createDmsFrontendRuntime();
  engine.provideDmsFrontendRuntime(createApp({}), runtime);
  window.history.replaceState(null, "", path);
  runtime.route.path = path;
  runtime.route.fullPath = path;
}

beforeEach(async () => {
  vi.stubGlobal("defineDmsMiddleware", engine.defineDmsMiddleware);
  vi.stubGlobal("navigateDms", engine.navigateDms);
  vi.stubGlobal("useHomepage", () => "/dashboard");
  const { default: homepageRedirect } =
    await import("../layers/dms-layout/app/middleware/homepage-redirect.global");
  await engine.setupFrontendModules([
    {
      options: { public: {} },
      module: {
        setup(sdk) {
          sdk.registerMiddleware("homepage", homepageRedirect, {
            global: true,
          });
          sdk.registerMiddleware(
            "leave-guard",
            (to, from) => (to.path === from.path ? undefined : askToLeave()),
            { global: true },
          );
        },
      },
    },
  ]);
  standOn("/contacts");
  vi.spyOn(router, "visit").mockImplementation((url, options) => {
    visits.push({ url, replace: options?.replace === true });
    options?.onFinish?.(
      finishedVisit({ cancelled: false, interrupted: false }),
    );
  });
});

afterEach(() => {
  visits.length = 0;
  askToLeave.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a link to / followed from another page", () => {
  it("opens the homepage and keeps the page left in the history", async () => {
    await engine.navigateDms("/");
    expect(visits).toEqual([{ url: "/dashboard", replace: false }]);
  });

  it("asks about unsaved changes once when the user stays", async () => {
    askToLeave.mockReturnValue(false);
    await engine.navigateDms("/");
    expect(askToLeave).toHaveBeenCalledTimes(1);
    expect(visits).toEqual([]);
  });
});

it("replaces / in the history when the page is drawn there, so Back does not return to it", async () => {
  standOn("/");
  engine.defineDmsPageMeta({});
  await vi.waitFor(() =>
    expect(visits).toEqual([{ url: "/dashboard", replace: true }]),
  );
});
