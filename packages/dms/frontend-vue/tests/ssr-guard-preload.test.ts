// @vitest-environment jsdom
/**
 * A server render of a protected page waits on two requests its middlewares
 * make, the onboarding status (`onboarding`) and the permission set (`auth`):
 * both start with the app, through the real renderer runtime, middlewares and
 * composables, and each middleware joins the request already in flight.
 *
 * @packageDocumentation
 */
import { computed, createSSRApp, defineComponent, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { createI18n } from "vue-i18n";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DmsAppContext } from "#dms/frontend-module";
import { defined } from "./helpers/defined";

const engine = await import("#dms/frontend-module");
for (const name of [
  "useDmsState",
  "useDmsApp",
  "useDmsAsyncData",
  "useDmsFetch",
  "useDmsData",
  "useDmsRoute",
  "defineDmsMiddleware",
  "defineDmsPlugin",
  "useDmsError",
  "abortDmsNavigation",
  "navigateDms",
] as const) {
  vi.stubGlobal(name, engine[name]);
}
vi.stubGlobal("useDmsRuntimeConfig", () => ({ public: { dms: {} } }));
vi.stubGlobal("useHomepage", () => "/home");

const session = { loggedIn: { value: true } };
vi.stubGlobal("useDmsUserSession", () => ({
  ...session,
  user: { value: { isValidated: true } },
}));
let pagePublic = false;
vi.stubGlobal("useSiteLayout", () => ({
  siteLayout: { value: {} },
  findMatchingRoute: (path: string) =>
    path === "/orders" ? { metadata: { publicAccess: pagePublic } } : null,
}));

const { useApiData } =
  await import("../layers/dms-core/app/composables/auth/useApiData");
vi.stubGlobal("useApiData", useApiData);
const { usePermissions } =
  await import("../layers/dms-core/app/composables/auth/usePermissions");
vi.stubGlobal("usePermissions", usePermissions);
const { useOnboarding } =
  await import("../layers/dms-onboarding/app/composables/onboarding/useOnboarding");
vi.stubGlobal("useOnboarding", useOnboarding);
const { default: onboardingMiddleware } =
  await import("../layers/dms-onboarding/app/middleware/onboarding.global");
const { default: authMiddleware } =
  await import("../layers/dms-auth/app/middleware/auth");
const { default: onboardingPreload } =
  await import("../layers/dms-onboarding/app/plugins/onboarding-preload");
const { default: permissionsPreload } =
  await import("../layers/dms-auth/app/plugins/permissions-preload");

const ONBOARDING = "/api/onboarding/informations";
const PERMISSIONS = "/dms/permissions";
type PreloadAnswer = { has_onboarded: boolean } | string[];
const ANSWERS = new Map<string, PreloadAnswer>([
  [ONBOARDING, { has_onboarded: true }],
  [PERMISSIONS, ["orders.read"]],
]);

interface PendingRequest {
  url: string;
  resolve: (value: PreloadAnswer) => void;
}

const pending: PendingRequest[] = [];
const asked: string[] = [];

const $authFetch = vi.fn(
  (url: string) =>
    new Promise<PreloadAnswer>((resolve) => {
      asked.push(url);
      pending.push({ url, resolve });
    }),
);
vi.stubGlobal("useAuthFetch", () => ({ $authFetch }));

const settle = async () => {
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

/** The requests waiting at once, each round, until none is left. */
async function answerRounds(): Promise<string[][]> {
  const rounds: string[][] = [];
  for (let round = 0; round < 6; round++) {
    await settle();
    const waiting = pending.splice(0);
    if (waiting.length === 0) continue;
    rounds.push(waiting.map((request) => request.url).sort());
    for (const request of waiting)
      request.resolve(defined(ANSWERS.get(request.url)));
  }
  return rounds;
}

const Page = defineComponent({
  setup() {
    engine.defineDmsPageMeta({ auth: true });
    const { hasPermission } = usePermissions();
    return () =>
      h("p", hasPermission("orders.read") ? "can read" : "cannot read");
  },
});

/** A server runtime, its app set up the way the DMS module registers it. */
function serverRender(path: string) {
  const runtime = engine.createDmsFrontendRuntime(undefined, {}, true);
  const app = createSSRApp(Page);
  const context: DmsAppContext = {
    vueApp: app,
    provide: (key, value) => app.provide(key, value),
    runWithContext: (callback) => app.runWithContext(callback),
    hook: () => undefined,
    $i18n: {
      ...createI18n({ legacy: false }).global,
      locales: computed(() => []),
      setLocale: async () => undefined,
    },
  };
  app.config.globalProperties.$dms = context;
  runtime.appContext = context;
  runtime.route.path = path;
  runtime.route.fullPath = path;
  runtime.route.matched = [{}];
  engine.provideDmsFrontendRuntime(app, runtime);

  const preloads = Promise.all(
    [onboardingPreload, permissionsPreload].map((plugin) =>
      app.runWithContext(async () => plugin(context)),
    ),
  );
  return { app, html: renderToString(app), preloads };
}

beforeEach(async () => {
  pending.length = 0;
  asked.length = 0;
  $authFetch.mockClear();
  session.loggedIn.value = true;
  pagePublic = false;
  await engine.setupFrontendModules([
    {
      options: { public: {} },
      module: {
        setup(sdk) {
          sdk.registerMiddleware("auth", authMiddleware);
          sdk.registerMiddleware("onboarding", onboardingMiddleware, {
            global: true,
          });
        },
      },
    },
  ]);
});

describe("the requests a server render's middlewares wait on", () => {
  it("start together, and each middleware joins its own", async () => {
    const { html, preloads } = serverRender("/orders");
    const rounds = await answerRounds();
    await preloads;

    expect(rounds).toEqual([[PERMISSIONS, ONBOARDING].sort()]);
    expect(asked.sort()).toEqual([PERMISSIONS, ONBOARDING].sort());
    expect(await html).toContain("can read");
  });

  it("ask for no permission set the middleware would not load", async () => {
    pagePublic = true;
    const { html, preloads } = serverRender("/orders");
    await answerRounds();
    await preloads;
    expect(asked).toEqual([ONBOARDING]);
    expect(await html).toContain("cannot read");

    pending.length = 0;
    asked.length = 0;
    pagePublic = false;
    session.loggedIn.value = false;
    const signedOut = serverRender("/orders");
    await answerRounds();
    await signedOut.preloads;
    expect(asked).toEqual([ONBOARDING]);
    await signedOut.html.catch(() => undefined);
  });

  it("ask for no onboarding status in a /dms-preview frame, which the middleware lets through", async () => {
    const { html, preloads } = serverRender("/dms-preview");
    await answerRounds();
    await preloads;
    await html;

    expect(asked).not.toContain(ONBOARDING);
  });
});
