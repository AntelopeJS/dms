// @vitest-environment jsdom
import {
  computed,
  createSSRApp,
  h,
  inject,
  onMounted,
  onUnmounted,
  provide,
  ref,
  toRef,
  watch,
  type FunctionalComponent,
} from "vue";
import { createI18n } from "vue-i18n";
import { renderToString } from "vue/server-renderer";
import type { ButtonProps } from "@nuxt/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CatchAllPage from "../layers/dms-layout/app/pages/[...slug].vue";
import { homepageFallback } from "../layers/dms-layout/app/composables/page/useFirstAccessiblePage";
import {
  PAGE_FILL_HEIGHT_CLASSES,
  providePageFillHeight,
  usePageFillHeight,
} from "../layers/dms-layout/app/composables/layout/usePageFillHeight";
import en from "../layers/dms-layout/app/entries/i18n/locales/layout-en-GB.json";
import fr from "../layers/dms-layout/app/entries/i18n/locales/layout-fr-FR.json";
import type { SiteLayoutTree } from "../layers/dms-core/app/types/page";
import { useRealDataEngine } from "./fixtures/dataEngine";

const NOT_FOUND = 404;
const FORBIDDEN = 403;

class HttpError extends Error {
  constructor(readonly statusCode: number) {
    super(`HTTP ${statusCode}`);
  }
}

interface PageSpec {
  slug: string;
  hasAccess?: boolean;
  children?: Record<string, PageSpec>;
}

function childrenOf(
  pages: Record<string, PageSpec>,
): Pick<SiteLayoutTree, "children" | "childrenOrders"> {
  const entries = Object.entries(pages);
  return {
    children: Object.fromEntries(
      entries.map(([id, spec]) => [id, pageNode(id, spec)]),
    ),
    childrenOrders: entries.map(([id]) => id),
  };
}

function pageNode(id: string, spec: PageSpec): SiteLayoutTree {
  return {
    id,
    fullId: id,
    displayName: id,
    fullSlug: spec.slug,
    layoutUrl: `${spec.slug}/pagelayout`,
    hasAccess: spec.hasAccess,
    ...childrenOf(spec.children ?? {}),
  };
}

/** A menu tree of the given pages, each under the root. */
function treeOf(pages: Record<string, PageSpec>): SiteLayoutTree {
  return {
    id: "root",
    fullId: "root",
    displayName: "root",
    fullSlug: "",
    ...childrenOf(pages),
  };
}

interface RuntimeState {
  path: string;
  homepage: string;
  metadata: { fullId: string; hasAccess: boolean } | undefined;
  tree: SiteLayoutTree | undefined;
  isOwner: boolean;
}

const BUILT_IN = {
  modules: { slug: "/modules" },
  settings: { slug: "/settings" },
};

const i18n = createI18n({
  legacy: false,
  locale: "fr",
  fallbackLocale: "en",
  messages: { en, fr },
});

const navigateDms = vi.fn(async () => {});
const showDmsError = vi.fn(({ statusCode }: { statusCode: number }) => {
  return new HttpError(statusCode);
});
const state: RuntimeState = {
  path: "/",
  homepage: "/",
  metadata: undefined,
  tree: undefined,
  isOwner: false,
};

const EmptyState: FunctionalComponent<{
  title: string;
  description: string;
  variant: string;
  actions?: ButtonProps[];
}> = (props) =>
  h("aside", { "data-variant": props.variant }, [
    h("p", { "data-title": "" }, props.title),
    h("p", { "data-description": "" }, props.description),
    ...(props.actions ?? []).map((action) =>
      h(
        "a",
        {
          href: action.to,
          target: action.target,
          "data-variant": action.variant,
        },
        action.label,
      ),
    ),
  ]);
EmptyState.props = ["title", "description", "variant", "actions"];

function installRuntime(): void {
  const pageLayout = ref(null);
  const runtime = {
    computed,
    inject,
    onMounted,
    onUnmounted,
    provide,
    ref,
    toRef,
    watch,
    HTTP_FORBIDDEN: FORBIDDEN,
    HTTP_INTERNAL_SERVER_ERROR: 500,
    HTTP_NOT_FOUND: NOT_FOUND,
    PAGE_FILL_HEIGHT_CLASSES,
    providePageFillHeight,
    usePageFillHeight,
    createDmsError: ({ statusCode }: { statusCode: number }) =>
      new HttpError(statusCode),
    defineDmsPageMeta: vi.fn(),
    homepageFallback,
    navigateDms,
    preloadPageLayoutComponents: vi.fn(),
    providePageRealtime: vi.fn(),
    resolveDmsComponent: () => "div",
    runCustomValidation: vi.fn(),
    showDmsError,
    validateRequiredQueryParams: vi.fn(),
    useDefinedFunctions: () => ({ getFunction: () => undefined }),
    useDmsRoute: () => ({ path: state.path, query: {} }),
    useHomepage: () => state.homepage,
    useI18n: () => ({ t: i18n.global.t }),
    useIsOwner: () => computed(() => state.isOwner),
    useToast: () => ({ add: vi.fn() }),
    usePageLayout: async () => ({ pageLayout }),
    usePageRealtime: () => ({
      pageTopics: ref([]),
      sessionId: ref(undefined),
      subscribe: () => () => {},
    }),
    usePermissions: () => ({
      permissions: ref([]),
      refreshIfStale: async () => {},
    }),
    useSessionRecovery: () => ({
      loggedIn: ref(true),
      reconcileSession: async () => {},
      redirectToAuth: async () => {},
    }),
    useSiteLayout: () => ({
      siteLayout: ref({ pages: {} }),
      siteLayoutTree: ref(state.tree),
      loadingError: ref(null),
      loadSiteLayout: async () => {},
      refresh: async () => {},
      refreshIfStale: async () => {},
      findMatchingRoute: () => ({ metadata: state.metadata, params: {} }),
    }),
  };
  Object.entries(runtime).forEach(([name, value]) =>
    vi.stubGlobal(name, value),
  );
}

interface RenderedPage {
  host: HTMLElement;
  errors: unknown[];
}

async function renderPage(): Promise<RenderedPage> {
  const errors: unknown[] = [];
  const app = createSSRApp(() => h(CatchAllPage));
  app.config.errorHandler = (error) => {
    errors.push(error);
  };
  app.component("DmsEmptyState", EmptyState);
  const host = document.createElement("div");
  host.innerHTML = await renderToString(app);
  return { host, errors };
}

beforeEach(() => {
  useRealDataEngine();
  navigateDms.mockClear();
  showDmsError.mockClear();
  state.path = "/";
  state.homepage = "/";
  state.metadata = undefined;
  state.tree = treeOf(BUILT_IN);
  state.isOwner = false;
  installRuntime();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const screenOf = (host: HTMLElement) =>
  host.querySelector("[data-dms-homepage-empty]");

describe("a homepage without a page, in a project with no page of its own", () => {
  it("offers the owner a mockup and the documentation in development (fails on a neutral screen for the owner, or a button leading anywhere but the new-mockup form)", async () => {
    state.isOwner = true;
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(screenOf(host)?.getAttribute("data-dms-homepage-empty")).toBe(
      "empty-project",
    );
    expect(host.querySelector("[data-title]")?.textContent).toBe(
      "Votre back office est vide",
    );
    const links = [...host.querySelectorAll("a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/mockups?new=1",
      "https://dms.antelopejs.com/docs/building/pages-and-components",
    ]);
    expect(links[0]?.textContent).toBe("Créer une maquette");
    expect(links[1]?.getAttribute("target")).toBe("_blank");
    expect(navigateDms).not.toHaveBeenCalled();
    expect(showDmsError).not.toHaveBeenCalled();
  });

  it("sends anyone else to the first page they can open, settings (fails on an empty screen for a member who can open settings)", async () => {
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(navigateDms).toHaveBeenCalledWith("/settings", { replace: true });
    expect(screenOf(host)).toBeNull();
  });

  it("sends the owner to settings in a production build (fails on a create-mockup button outside development, where mockups do not exist)", async () => {
    vi.stubEnv("DEV", false);
    state.isOwner = true;
    const { host } = await renderPage();
    expect(navigateDms).toHaveBeenCalledWith("/settings", { replace: true });
    expect(screenOf(host)).toBeNull();
  });

  it("speaks English to an English viewer (fails on a hard-coded French title)", async () => {
    state.isOwner = true;
    i18n.global.locale.value = "en";
    try {
      const { host } = await renderPage();
      expect(host.querySelector("[data-title]")?.textContent).toBe(
        "Your back office is empty",
      );
    } finally {
      i18n.global.locale.value = "fr";
    }
  });
});

describe("a module page as the homepage, denied to the viewer", () => {
  it("sends the viewer to settings, the first page they can open, and draws none of the page (fails on staying at the denied address)", async () => {
    state.homepage = "/modules/api/overview";
    state.path = "/modules/api/overview";
    state.metadata = { fullId: "api.overview", hasAccess: false };
    state.tree = treeOf({
      ...BUILT_IN,
      modules: {
        slug: "/modules",
        children: {
          api: {
            slug: "/modules/api",
            hasAccess: false,
            children: {
              overview: { slug: "/modules/api/overview", hasAccess: false },
            },
          },
        },
      },
    });
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(navigateDms).toHaveBeenCalledWith("/settings", { replace: true });
    expect(screenOf(host)).toBeNull();
    expect(host.querySelector(".dms-page-stack")).toBeNull();
  });
});

describe("a homepage without a page, in a project with pages", () => {
  it("replaces the address with the first page the viewer can open (fails on a 404 or a screen where pages exist)", async () => {
    state.tree = treeOf({
      ...BUILT_IN,
      examples: {
        slug: "/examples",
        hasAccess: false,
        children: { overview: { slug: "/examples/overview" } },
      },
    });
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(navigateDms).toHaveBeenCalledWith("/examples/overview", {
      replace: true,
    });
    expect(screenOf(host)).toBeNull();
    expect(showDmsError).not.toHaveBeenCalled();
  });

  it("redirects the same way from a homepage page the viewer is denied (fails on a 403 with an accessible page elsewhere)", async () => {
    state.metadata = { fullId: "home", hasAccess: false };
    state.tree = treeOf({
      ...BUILT_IN,
      home: { slug: "/", hasAccess: false },
      reports: { slug: "/reports" },
    });
    const { errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(navigateDms).toHaveBeenCalledWith("/reports", { replace: true });
  });

  it("says no page is open to the viewer when none is, settings included (fails on the empty-project screen, which blames the project)", async () => {
    state.tree = treeOf({
      ...BUILT_IN,
      settings: { slug: "/settings", hasAccess: false },
      reports: { slug: "/reports", hasAccess: false },
    });
    const { host, errors } = await renderPage();
    expect(errors).toEqual([]);
    expect(screenOf(host)?.getAttribute("data-dms-homepage-empty")).toBe(
      "no-access",
    );
    expect(host.querySelector("[data-title]")?.textContent).toBe(
      "Aucune page ne vous est accessible",
    );
    expect(host.querySelector("a")).toBeNull();
    expect(navigateDms).not.toHaveBeenCalled();
  });
});

describe("an address that is not the homepage", () => {
  it("still answers not found, with no redirect and no screen (fails on a homepage fallback applied to every unknown address)", async () => {
    state.path = "/nowhere";
    state.tree = treeOf({ ...BUILT_IN, reports: { slug: "/reports" } });
    const { host, errors } = await renderPage();
    expect(errors).toEqual([new HttpError(NOT_FOUND)]);
    expect(navigateDms).not.toHaveBeenCalled();
    expect(screenOf(host)).toBeNull();
  });
});
