import { computed, type Ref } from "vue";
import type {
  PreviewNavigation,
  PreviewRenderMessage,
} from "../../utils/blockPreviewMessages";
import type { PreviewTheme } from "../../utils/blockPreview";
import type { MockupPageState } from "../../utils/mockup";
import { activationScope, STORE_SCOPE } from "../../utils/mockupActivation";
import {
  mockupPageRender,
  mockupRenderScope,
  mockupStoreRender,
  withRenderData,
} from "../../utils/mockupFrame";
import { mockupPageParams } from "../../utils/mockupLinks";
import type { MockupPageStateEntry } from "../../utils/mockupPageStateEntry";
import { withTenantFixtures } from "../../utils/mockupTenancy";
import type { PreviewHeader } from "../../utils/previewHeader";
import {
  fixturesForRender,
  useFixtureBatches,
  useFixtureFailureReport,
} from "./useFixtureBatches";
import type { MockupSketchStatesChoice } from "./useMockupSketchStates";

/** What the page view's frame is posted for the page on screen. */
export interface FrameRender {
  message: PreviewRenderMessage;
  /** The activation the render belongs to, as `activationScope` names it. */
  activation: string;
  /** The scope the frame names when it says it drew the render. */
  scope: string;
}

/** What the render of the page view's frame reads. */
export interface FrameRenderOptions {
  /** The mockup's folder name, which its fixture routes are under. */
  name: string;
  /** The row the page shows. */
  record: Readonly<Ref<string | undefined>>;
  /** The query of the page, as its URL gives it. */
  query: Readonly<Ref<Record<string, string> | undefined>>;
  /** The tenant the page is drawn as in SaaS mode, which reads its fixtures as that tenant; none in single-tenant mode. */
  tenant: Readonly<Ref<string | undefined>>;
  /** The state the page is drawn in; none for the page itself. */
  pageState: Readonly<Ref<MockupPageStateEntry | undefined>>;
  navigation: Readonly<Ref<PreviewNavigation>>;
  /** Whether the module store is drawn in place of the page. */
  isStoreOpen: Readonly<Ref<boolean>>;
  /** Light or dark, the canvas's scheme, for a page that names none. */
  scheme: Readonly<Ref<PreviewTheme>>;
  /** The only color mode of the mockup's design system, which every page is drawn in; undefined while it supports both. */
  fixedScheme: Readonly<Ref<PreviewTheme | undefined>>;
}

/** The header the module store is drawn under, in the viewer's language. */
function useStoreHeader() {
  const { t } = useI18n();
  return computed<PreviewHeader>(() => ({
    title: t("dms.mockup.store_title"),
    icon: "i-ph-squares-four",
    description: t("dms.mockup.store_description"),
  }));
}

/**
 * What the page view's frame draws, as a render to post: the page, as the
 * tenant sees it, with the fixtures it reads from its batch, or the module
 * store while it is open. A page is rendered only once its batch is read,
 * since the frame has no other way to answer its reads.
 */
export function useMockupFrameRender(
  options: FrameRenderOptions,
  sketchStates: Pick<MockupSketchStatesChoice, "treeOf">,
) {
  const batches = useFixtureBatches(useAuthFetch().$authFetch);
  const reportFailure = useFixtureFailureReport();
  const storeHeader = useStoreHeader();

  function storeRender(page: MockupPageState): FrameRender {
    return {
      message: withRenderData(
        mockupStoreRender(
          page,
          options.navigation.value,
          storeHeader.value,
          options.scheme.value,
          options.fixedScheme.value,
        ),
        { scope: STORE_SCOPE },
      ),
      activation: STORE_SCOPE,
      scope: STORE_SCOPE,
    };
  }

  async function pageRender(
    page: MockupPageState,
  ): Promise<FrameRender | undefined> {
    const tenant = options.tenant.value;
    const picked = sketchStates.treeOf(page);
    const tree =
      tenant === undefined
        ? picked
        : withTenantFixtures(picked, options.name, tenant);
    const params = mockupPageParams(page, options.record.value);
    const read = await fixturesForRender(batches, page, tenant, reportFailure);
    if (!read) return undefined;
    const scope = mockupRenderScope(page.id, tenant, tree, params);
    return {
      message: withRenderData(
        mockupPageRender(
          page,
          tree,
          options.navigation.value,
          options.scheme.value,
          {
            params,
            query: options.query.value,
            fixed: options.fixedScheme.value,
          },
        ),
        { scope, fixtures: read.fixtures },
      ),
      activation: activationScope(
        page.id,
        tenant,
        options.pageState.value?.name,
      ),
      scope,
    };
  }

  return {
    /** The header of the module store, which a change of language redraws. */
    storeHeader,
    /**
     * The render of `page`, or of the module store when it is open; undefined
     * when the page's fixtures could not be read, which is reported.
     */
    renderOf: (page: MockupPageState): Promise<FrameRender | undefined> =>
      options.isStoreOpen.value
        ? Promise.resolve(storeRender(page))
        : pageRender(page),
  };
}
