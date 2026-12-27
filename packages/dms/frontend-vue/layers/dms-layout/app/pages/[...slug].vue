<script setup lang="ts">
import { withoutTrailingSlash } from "ufo";
import {
  DMS_CARD,
  atomMarker,
  atomTheme,
} from "#dms-ui/app/entries/utils/atoms";
import { holdPageHeaderActions } from "#dms-ui/app/composables/layout/usePageHeaderActions";
import { useDevReloading } from "../build/composables/dev-reload/useDevReloadHolder";
import { usePageLiveHost } from "#dms-ui/app/entries/composables/live/usePageLiveHost";
import { usePageDataRefresh } from "#dms-ui/app/entries/composables/live/usePageDataRefresh";
import { usePageRecordDeletion } from "../composables/page/usePageRecordDeletion";
import HomepageEmptyState from "../build/components/pages/HomepageEmptyState.vue";
import { pageValidationRedirect } from "../build/utils/pageValidationRedirect";
import { resolveComponentChildren } from "#dms-ui/app/utils/componentTree";
import { isFunction, isObject, isString } from "#dms-core/app/utils/type-check";
import type { ValidationRouteContext } from "#dms-core/app/utils/query-validation";

defineOptions({ inheritAttrs: false });

const devReloading = import.meta.env.DEV ? useDevReloading() : ref(false);

function isComponentEventData(value: unknown): value is ComponentEventData {
  return value !== null && isObject(value) && isString(value.component);
}

function normalizePath(path: string): string {
  return withoutTrailingSlash(path) || "/";
}

/**
 * What the homepage shows in place of a page: only at the homepage address,
 * and only while the page there is missing or denied.
 */
const homepageAnswer = computed(() => {
  const metadata = pagelayoutMetadata.value;
  if (
    normalizePath(route.path) !== normalizePath(homepage) ||
    (metadata && metadata.hasAccess !== false)
  ) {
    return undefined;
  }
  return homepageFallback(siteLayout.siteLayoutTree.value, {
    ownerInDevelopment: isOwner.value && import.meta.env.DEV,
  });
});

const emptyHomepageReason = computed(() => {
  const kind = homepageAnswer.value?.kind;
  return kind === "empty-project" || kind === "no-access" ? kind : undefined;
});

/**
 * Answers the homepage with its fallback: a redirect to the first page the
 * person can open, or the empty screen the template draws. False at any other
 * address.
 */
async function settleHomepage(): Promise<boolean> {
  const answer = homepageAnswer.value;
  if (!answer) {
    return false;
  }
  if (answer.kind === "redirect") {
    isLeavingPage.value = true;
    await navigateDms(answer.path, { replace: true });
  }
  return true;
}

async function handleMissingPage(): Promise<void> {
  if (import.meta.env.DEV && devReloading.value) {
    return;
  }
  if (await settleHomepage()) {
    return;
  }
  throw showDmsError({
    statusCode: HTTP_NOT_FOUND,
    statusMessage: "Page not found",
  });
}

async function checkPageMetadata(
  metadata: PageInfo | undefined,
): Promise<void> {
  if (!metadata) {
    await handleMissingPage();
    return;
  }

  if (metadata.hasAccess !== false) {
    return;
  }

  await reconcileSession();

  if (!loggedIn.value) {
    await redirectToAuth();
    return;
  }

  await recheckAccessWithFreshSession();
}

async function recheckAccessWithFreshSession(): Promise<void> {
  const refreshed = await siteLayout
    .refresh()
    .then(() => true)
    .catch(() => false);
  if (!refreshed) {
    return;
  }

  const freshMetadata = pagelayoutMetadata.value;
  if (!freshMetadata) {
    await handleMissingPage();
    return;
  }

  if (freshMetadata.hasAccess !== false) {
    return;
  }

  if (await settleHomepage()) {
    return;
  }

  throw showDmsError({
    statusCode: HTTP_FORBIDDEN,
    statusMessage: "Access denied",
  });
}

function isPageValid(
  metadata: PageInfo | undefined,
  query: ValidationRouteContext["query"],
  params: ValidationRouteContext["params"],
): boolean {
  if (!metadata?.validation) {
    return true;
  }

  const { validation } = metadata;
  const { getFunction } = useDefinedFunctions();

  const isQueryValid = validateRequiredQueryParams(
    validation.requiredQueryParams,
    query,
  );

  const getValidationFunction = (
    id: string,
  ): ValidationFunction | undefined => {
    const validate = getFunction(id);
    return validate && ((route) => validate(route) === true);
  };

  const isCustomValid = runCustomValidation(
    validation.customFunctionId,
    getValidationFunction,
    { query, params },
  );

  return isQueryValid && isCustomValid;
}

const isLeavingPage = ref(false);

async function enforcePageValidation(): Promise<void> {
  const metadata = pagelayoutMetadata.value;
  const query = route.query;
  if (isPageValid(metadata, query, routeParams.value)) {
    return;
  }
  const redirect = pageValidationRedirect(metadata?.validation, route.path, {
    routeParams: routeParams.value,
    routeQuery: query,
  });
  if (!redirect) {
    throw createDmsError({
      statusCode: HTTP_NOT_FOUND,
      statusMessage: "Page not found",
    });
  }
  isLeavingPage.value = true;
  await navigateDms(redirect, { replace: true });
}

defineDmsPageMeta({
  auth: true,
});

const PageContentRendered = holdPageHeaderActions();

const route = useDmsRoute();
const siteLayout = useSiteLayout();

const homepage = useHomepage();
const isOwner = useIsOwner();
const { loggedIn, reconcileSession, redirectToAuth } = useSessionRecovery();

if (!siteLayout.siteLayout.value) {
  await siteLayout.loadSiteLayout();
}

const routeMatch = computed(() => siteLayout.findMatchingRoute(route.path));
const pagelayoutMetadata = computed(() => routeMatch.value?.metadata);
const routeParams = computed(() => routeMatch.value?.params || {});

if (siteLayout.loadingError && siteLayout.loadingError.value) {
  throw createDmsError({
    statusCode: HTTP_INTERNAL_SERVER_ERROR,
    statusMessage: "Error loading site layout",
    message: siteLayout.loadingError.value || "Unknown error occurred",
  });
}

await enforcePageValidation();
await checkPageMetadata(pagelayoutMetadata.value);

if (import.meta.env.DEV) {
  watch(devReloading, async (reloading) => {
    if (!reloading && !pagelayoutMetadata.value) {
      await handleMissingPage();
    }
  });
}

const { pageLayout } = await usePageLayout();

await preloadPageLayoutComponents(pageLayout.value);
watch(pageLayout, (layout) => void preloadPageLayoutComponents(layout));

const { refreshIfStale: refreshPermissionsIfStale } = usePermissions();

watch(
  () => route.path,
  async () => {
    await Promise.all([
      siteLayout.refreshIfStale(),
      refreshPermissionsIfStale(),
    ]);
    isLeavingPage.value = false;
    await enforcePageValidation();
    await checkPageMetadata(pagelayoutMetadata.value);
  },
);

const { permissions: userPermissions } = usePermissions();

const realtimePageId = computed(() => pagelayoutMetadata.value?.fullId ?? "");
const realtime = usePageRealtime(realtimePageId);
providePageRealtime(realtime);

usePageLiveHost(
  () => ({
    pageId: pagelayoutMetadata.value?.fullId,
    live: pagelayoutMetadata.value?.live,
  }),
  { isStreamConnected: () => !!realtime.sessionId.value },
);

usePageDataRefresh(realtime);

usePageRecordDeletion({
  pageLayout: () => pageLayout.value,
  pageTopics: realtime.pageTopics,
  subscribe: realtime.subscribe,
});

/** One run of a page setup function, over once its page is left. */
interface PageSetupRun {
  isOver: boolean;
  cleanups: PageSetupCleanup[];
}

function buildPageSetupContext(
  pageInfo: PageInfo,
  run: PageSetupRun,
): PageSetupContext {
  return {
    pageInfo,
    get permissions() {
      return userPermissions.value;
    },
    on(component, event, handler) {
      if (run.isOver) return () => {};
      const listener = (e: Event) => {
        const detail: unknown = e instanceof CustomEvent ? e.detail : null;
        if (!isComponentEventData(detail) || detail.component !== component) {
          return;
        }
        handler(detail.data);
      };
      window.addEventListener(event, listener);
      const unsubscribe = () => window.removeEventListener(event, listener);
      run.cleanups.push(unsubscribe);
      return unsubscribe;
    },
    emit(component, event, data) {
      if (typeof window === "undefined") {
        return;
      }
      const customEvent = new CustomEvent<ComponentEventData>(event, {
        detail: { component, data },
      });
      window.dispatchEvent(customEvent);
    },
  };
}

let pageSetupRun: PageSetupRun | undefined;

function runPageSetupCleanup(cleanup: PageSetupCleanup): void {
  try {
    cleanup();
  } catch (err) {
    console.error("[dms] page setup cleanup threw", err);
  }
}

async function runPageSetup() {
  const metadata = pagelayoutMetadata.value;
  if (!metadata?.setupId) {
    return;
  }
  const { getFunction } = useDefinedFunctions();
  const setupFn = getFunction(metadata.setupId);
  if (!setupFn) {
    console.warn(
      `[dms] page setup function "${metadata.setupId}" is not registered`,
    );
    return;
  }
  const run: PageSetupRun = { isOver: false, cleanups: [] };
  pageSetupRun = run;
  const context = buildPageSetupContext(metadata, run);
  try {
    const result = await setupFn(context);
    if (!isFunction(result)) return;
    if (run.isOver) runPageSetupCleanup(result);
    else run.cleanups.unshift(result);
  } catch (err) {
    console.error(`[dms] page setup function "${metadata.setupId}" threw`, err);
  }
}

/**
 * Runs the cleanup the page setup returned, then every cleanup it registered.
 * One failed cleanup does not prevent the remaining cleanups. A setup still
 * running is cleaned up when it settles.
 */
function tearDownPageSetup() {
  const run = pageSetupRun;
  pageSetupRun = undefined;
  if (!run) return;
  run.isOver = true;
  run.cleanups.splice(0).forEach(runPageSetupCleanup);
}

watch(
  () => pagelayoutMetadata.value?.setupId,
  async (newId, oldId) => {
    if (newId === oldId) {
      return;
    }
    tearDownPageSetup();
    await runPageSetup();
  },
);

onMounted(runPageSetup);
onUnmounted(tearDownPageSetup);

const components = computed(() =>
  Object.keys(pageLayout.value?.components || {}).map((field) => {
    const componentInfo = pageLayout.value?.components[field];
    return {
      id: field,
      options: componentInfo?.options,
      component: resolveDmsComponent(componentInfo?.componentName),
      componentName: componentInfo?.componentName,
      refreshName: componentInfo?.refreshName,
      children: componentInfo?.children
        ? resolveComponentChildren(componentInfo.children)
        : [],
    } satisfies ResolvedComponentInfo;
  }),
);

const fillHeight = usePageFillHeight();
const fillColumnClass = PAGE_FILL_HEIGHT_CLASSES.column;
const stackClass = computed(() =>
  fillHeight.value ? fillColumnClass : undefined,
);
const fillingComponentId = computed(() =>
  fillHeight.value ? components.value.at(-1)?.id : undefined,
);

const { t } = useI18n();
const hidesEveryBlock = computed(
  () => pageLayout.value?.allComponentsHidden === true,
);

const MODIFIED_HIGHLIGHT_MS = 900;
const freshComponentIds = ref<Set<string>>(new Set());
const animateLayout = ref(false);

if (import.meta.env.DEV) {
  const fingerprintComponents = (
    layout: typeof pageLayout.value,
  ): Map<string, string> => {
    const prints = new Map<string, string>();
    const layoutComponents = layout?.components ?? {};
    for (const id of Object.keys(layoutComponents)) {
      prints.set(id, JSON.stringify(layoutComponents[id]));
    }
    return prints;
  };

  let snapshotPath = route.path;
  let snapshotPrints = fingerprintComponents(pageLayout.value);
  let highlightTimer: ReturnType<typeof setTimeout> | null = null;

  watch(
    () => pageLayout.value,
    (next) => {
      const path = route.path;
      const prints = fingerprintComponents(next);

      if (!next) {
        animateLayout.value = false;
        freshComponentIds.value = new Set();
        snapshotPath = path;
        snapshotPrints = prints;
        return;
      }

      if (path !== snapshotPath) {
        animateLayout.value = false;
        freshComponentIds.value = new Set();
        snapshotPath = path;
        snapshotPrints = prints;
        return;
      }

      const modified = new Set<string>();
      for (const [id, print] of prints) {
        const previous = snapshotPrints.get(id);
        if (previous !== undefined && previous !== print) {
          modified.add(id);
        }
      }

      animateLayout.value = true;
      freshComponentIds.value = modified;
      snapshotPath = path;
      snapshotPrints = prints;

      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        freshComponentIds.value = new Set();
      }, MODIFIED_HIGHLIGHT_MS);
    },
  );

  let lastKnownPageId = pagelayoutMetadata.value?.fullId;
  watch(
    () => pagelayoutMetadata.value?.fullId,
    (id) => {
      if (id) lastKnownPageId = id;
    },
  );

  watch(
    () => siteLayout.siteLayout.value,
    async () => {
      const layout = siteLayout.siteLayout.value;
      if (!layout) return;
      if (pagelayoutMetadata.value) return;
      const moved = lastKnownPageId
        ? Object.entries(layout.pages).find(
            ([, meta]) => meta.fullId === lastKnownPageId,
          )
        : undefined;
      if (moved) {
        void navigateDms(moved[0]);
        return;
      }
      await handleMissingPage();
    },
  );

  onUnmounted(() => {
    if (highlightTimer) clearTimeout(highlightTimer);
  });
}

const cardUi = atomTheme("card", DMS_CARD)();
</script>

<template>
  <template v-if="isLeavingPage" />
  <HomepageEmptyState
    v-else-if="emptyHomepageReason"
    :reason="emptyHomepageReason"
  />
  <div
    v-else-if="hidesEveryBlock"
    :class="cardUi.root({ class: 'overflow-hidden' })"
    v-bind="atomMarker({ card: 'default' })"
  >
    <DmsEmptyState
      variant="no-access"
      :title="t('page.no_visible_blocks.title')"
      :description="t('page.no_visible_blocks.description')"
    />
  </div>
  <TransitionGroup
    v-else
    tag="div"
    name="dms-fresh"
    class="dms-page-stack space-y-6"
    :class="stackClass"
    :css="animateLayout"
  >
    <!-- `empty:hidden`: a block with nothing to show (a fetched Banner the
         route answered `null`) renders a bare comment; its wrapper must not
         take a gap of the stack. -->
    <div
      v-for="component in components"
      :key="component.id"
      :class="[
        'empty:hidden',
        { 'dms-fresh-modified': freshComponentIds.has(component.id) },
        component.id === fillingComponentId && fillColumnClass,
      ]"
    >
      <DmsRecursiveComponent
        :component="component"
        :page-id="pagelayoutMetadata?.fullId ?? ''"
        :component-id="component.id"
        :route-params="routeParams"
        :layout-path="component.id"
        :fills-height="component.id === fillingComponentId"
      />
    </div>
  </TransitionGroup>
  <PageContentRendered />
</template>
