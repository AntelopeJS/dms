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
  type Component,
  type FunctionalComponent,
  type Ref,
} from "vue";
import { renderToString } from "vue/server-renderer";
import { vi } from "vitest";
import CatchAllPage from "../../layers/dms-layout/app/pages/[...slug].vue";
import {
  PAGE_FILL_HEIGHT_CLASSES,
  providePageFillHeight,
  usePageFillHeight,
} from "../../layers/dms-layout/app/composables/layout/usePageFillHeight";
import type { PageValidation } from "../../layers/dms-core/app/types/page";
import type {
  runCustomValidation,
  validateRequiredQueryParams,
} from "../../layers/dms-core/app/utils/query-validation";
import type { pageValidationRedirect } from "../../layers/dms-layout/app/entries/utils/pageValidationRedirect";

export const PageComponent: FunctionalComponent<{ componentId: string }> = (
  props,
) => h("section", { "data-component": props.componentId });
PageComponent.props = ["componentId"];

export interface PageMetadataFixture {
  fullId: string;
  hasAccess: boolean;
  validation?: PageValidation;
}

export type PageQueryFixture = Parameters<
  typeof pageValidationRedirect
>[2]["routeQuery"];

export interface CatchAllPageRuntimeOptions<
  Layout = object | null,
  Tree = object | undefined,
> {
  path: string;
  query?: () => PageQueryFixture;
  pageLayout: Ref<Layout>;
  siteLayoutTree?: Ref<Tree>;
  metadata: () => PageMetadataFixture;
  navigateDms: ReturnType<typeof vi.fn>;
  createDmsError?: (error: { statusCode: number }) => Error | undefined;
  runCustomValidation?: typeof runCustomValidation;
  validateRequiredQueryParams?: typeof validateRequiredQueryParams;
}

export function installCatchAllPageRuntime<Layout, Tree>(
  options: CatchAllPageRuntimeOptions<Layout, Tree>,
): void {
  const runtime = {
    computed,
    inject,
    onMounted,
    onUnmounted,
    provide,
    ref,
    toRef,
    watch,
    HTTP_FORBIDDEN: 403,
    HTTP_INTERNAL_SERVER_ERROR: 500,
    HTTP_NOT_FOUND: 404,
    PAGE_FILL_HEIGHT_CLASSES,
    providePageFillHeight,
    usePageFillHeight,
    createDmsError: options.createDmsError ?? vi.fn(),
    defineDmsPageMeta: vi.fn(),
    firstAccessiblePagePath: vi.fn(),
    navigateDms: options.navigateDms,
    preloadPageLayoutComponents: vi.fn(),
    providePageRealtime: vi.fn(),
    resolveDmsComponent: () => "div",
    runCustomValidation: options.runCustomValidation ?? vi.fn(),
    showDmsError: vi.fn(),
    validateRequiredQueryParams: options.validateRequiredQueryParams ?? vi.fn(),
    useDefinedFunctions: () => ({ getFunction: () => undefined }),
    useDmsRoute: () => ({
      path: options.path,
      query: options.query ? options.query() : {},
    }),
    useHomepage: () => "/",
    useIsOwner: () => computed(() => false),
    useI18n: () => ({ t: (key: string) => key }),
    useToast: () => ({ add: vi.fn() }),
    usePageLayout: async () => ({ pageLayout: options.pageLayout }),
    usePageRealtime: () => ({
      sessionId: ref(undefined),
      pageTopics: ref([]),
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
      siteLayoutTree: options.siteLayoutTree ?? ref(undefined),
      loadingError: ref(null),
      loadSiteLayout: async () => {},
      refreshIfStale: async () => {},
      findMatchingRoute: () => ({ metadata: options.metadata(), params: {} }),
    }),
  };
  Object.entries(runtime).forEach(([name, value]) =>
    vi.stubGlobal(name, value),
  );
}

export interface RenderedCatchAllPage {
  host: HTMLElement;
  errors: unknown[];
}

export async function renderCatchAllPage(
  components: Record<string, Component> = {},
): Promise<RenderedCatchAllPage> {
  const errors: unknown[] = [];
  const app = createSSRApp(() => h(CatchAllPage));
  app.config.errorHandler = (error) => {
    errors.push(error);
  };
  app.component("DmsRecursiveComponent", PageComponent);
  for (const [name, component] of Object.entries(components)) {
    app.component(name, component);
  }
  const host = document.createElement("div");
  host.innerHTML = await renderToString(app);
  return { host, errors };
}
