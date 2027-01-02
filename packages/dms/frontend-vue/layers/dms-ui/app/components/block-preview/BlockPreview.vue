<script setup lang="ts">
import { isString } from "../../../../dms-core/app/utils/type-check";
import { markRaw, provide, type Component } from "vue";
import BlockPreviewIssue from "../../build/components/block-preview/BlockPreviewIssue.vue";
import BlockPreviewSketch from "../../build/components/block-preview/BlockPreviewSketch.vue";
import BlockPreviewWindow from "../../build/components/block-preview/BlockPreviewWindow.vue";
import MockupModuleStore from "../../build/components/block-preview/MockupModuleStore.vue";
import PreviewFixtureData from "../../build/components/block-preview/PreviewFixtureData.vue";
import PreviewFrozenBlock from "../../build/components/block-preview/PreviewFrozenBlock.vue";
import {
  previewHeader,
  previewNavigation,
  previewPageLayout,
} from "../../build/composables/block-preview/previewNavigation";
import {
  type PreviewLocaleSetter,
  useBlockPreviewEmbed,
} from "../../build/composables/block-preview/useBlockPreviewEmbed";
import {
  collectPreviewIssues,
  decodePreviewState,
  resolvePreviewTree,
  type PreviewBlockTypes,
  type PreviewIssue,
  type PreviewResolvedNode,
  type PreviewTree,
} from "../../build/utils/blockPreview";
import { useFrozenNotice } from "../../build/composables/block-preview/useFrozenNotice";
import { whenSettled } from "../../build/composables/block-preview/previewCapture";
import { previewFrameOf } from "../../build/utils/previewPageLayout";
import {
  FIXTURES_ONLY_QUERY,
  FIXTURES_ONLY_VALUE,
  IN_BLOCK_PREVIEW_KEY,
  MOCKUP_OVERVIEW_FRAME_VALUE,
  MOCKUP_PAGE_FRAME_QUERY,
  MOCKUP_PAGE_FRAME_VALUE,
} from "../../build/utils/previewFixturesOnly";
import {
  previewRouteQuery,
  STATE_QUERY,
} from "../../build/utils/previewPageQuery";
import { detach } from "../../build/composables/detach";
import { childComponentId } from "../../utils/componentId";

const { resolveError } = useApiErrorPresenter();

/**
 * Draws a tree of registered DMS blocks exactly as a page would.
 *
 * In a dashboard, hand it the tree: `<DmsBlockPreview :tree="node" />`. On
 * `/dms-preview` (`embed`), it reads `?state=` and the parent window's
 * `postMessage` instead, and reports back its height. There, `transparent`
 * marks the root so the preview layout paints no background.
 *
 * Only registered block types are drawn; any other node, a block needing a
 * backend resource, or one whose URL options are not relative paths of this
 * site, renders an inline notice.
 */
const props = withDefaults(
  defineProps<{
    tree?: PreviewTree;
    /** The allowlist; fetched from the backend when absent. */
    blockTypes?: PreviewBlockTypes;
    /** Driven by `?state=` and `postMessage`, as `/dms-preview` is. */
    embed?: boolean;
    /** Pads the blocks off the edges, outside an embed; an embed's padding is `?state=`'s or a render's, padded when neither names one. */
    padding?: boolean;
    pageId?: string;
    componentId?: string;
  }>(),
  {
    padding: false,
    pageId: "dms-preview",
    componentId: "preview",
  },
);

const BLOCK_TYPES_ENDPOINT = "/api/block-preview/types";

provide(IN_BLOCK_PREVIEW_KEY, true);

const { t, locale, locales, setLocale } = useI18n();
const route = useDmsRoute();
const root = useTemplateRef<HTMLElement>("root");

const stateParam = route.query[STATE_QUERY];
const initialState =
  props.embed && isString(stateParam)
    ? decodePreviewState(stateParam)
    : undefined;
const isStateInvalid = props.embed && !!stateParam && !initialState;

/** The language of the dashboard this frame opened in, which a page that names none shows: the one it has when it first switches. */
let ownLocale: string | undefined;
const switchLocale: PreviewLocaleSetter = (code, options) => {
  ownLocale ??= locale.value;
  const next = code ?? ownLocale;
  const known = locales.value.some((entry) => entry.code === next);
  if (known && next !== locale.value) void setLocale(next, options);
};

const isFixturesOnly = route.query[FIXTURES_ONLY_QUERY] === FIXTURES_ONLY_VALUE;
const frameKind = route.query[MOCKUP_PAGE_FRAME_QUERY];
const isMockupPage = frameKind === MOCKUP_PAGE_FRAME_VALUE;
const isOverviewFrame = frameKind === MOCKUP_OVERVIEW_FRAME_VALUE;

/** What tells the user a built block of the viewer's page frame is drawn read-only; there is none in any other frame. */
const notifyFrozen = isMockupPage ? useFrozenNotice() : undefined;

const embed = props.embed
  ? useBlockPreviewEmbed({
      root,
      brand: useDmsAppConfig().branding,
      ui: useDmsAppConfig().ui,
      initialState,
      setLocale: switchLocale,
      fixturesOnly: isFixturesOnly,
      isMockupPage,
      onFrozen: notifyFrozen,
      isMockupFrame: isMockupPage || isOverviewFrame,
      settle: isOverviewFrame ? whenSettled : undefined,
    })
  : undefined;

const PAGE_HEADER_COMPONENT = "DmsPreviewPageHeader";

/** How the page's layout frames it; the dashboard frame outside a mockup. */
const frame = computed(() =>
  previewFrameOf(embed ? previewPageLayout.value : undefined),
);

/** The dashboard's page header, when a mockup's render asked the preview to draw one above the blocks and its layout has one. */
const headerComponent = computed(() =>
  embed && previewHeader.value && frame.value.header
    ? resolveDmsComponent(PAGE_HEADER_COMPONENT)
    : undefined,
);

/** The padding of a preview drawn in a page; an embedded one's layout pads it instead (`PreviewLayout`). */
const PADDING_CLASS = "p-4 sm:p-6";
/** The flex column a page filling its frame is laid out in, down to its last block. */
const FILL_COLUMN_CLASS = "flex min-h-0 flex-1 flex-col";

const paddingClass = computed(() =>
  !embed && props.padding ? PADDING_CLASS : undefined,
);
const fillClass = computed(() =>
  frame.value.fillHeight ? FILL_COLUMN_CLASS : undefined,
);

/** The installed modules, while a mockup's module store is open in place of the blocks. */
const storeModules = computed(() =>
  embed && previewNavigation.value?.store
    ? (previewNavigation.value.modules ?? [])
    : undefined,
);

const fetchedBlockTypes = ref<PreviewBlockTypes>();
/** Why the block types could not be read, outside an embed. */
const blockTypesFailure = ref<string>();
const blockTypes = computed(() => props.blockTypes ?? fetchedBlockTypes.value);
const tree = computed(() => (embed ? embed.tree.value : props.tree));
const scope = computed(() => embed?.scope.value ?? "");
const routeParams = computed(() => embed?.params.value);
const isTransparent = computed(() => embed?.transparent.value ?? false);

watch(
  () => embed?.query.value,
  (pageQuery) => {
    const next = previewRouteQuery(route.query, pageQuery);
    if (next) detach(useDmsRouter().replace({ query: next }));
  },
);

const resolved = computed<PreviewResolvedNode[]>(() =>
  tree.value && blockTypes.value
    ? resolvePreviewTree(tree.value, blockTypes.value, {
        fixturesOnly: isFixturesOnly,
      })
    : [],
);

/** The notice of a real block whose component this dashboard does not register, in place of an empty box. */
function unregisteredIssue(
  node: PreviewResolvedNode,
): PreviewIssue | undefined {
  return node.live && !resolveDmsComponent(node.componentName)
    ? { key: "unknown_block", name: node.componentName ?? node.live.key }
    : undefined;
}

function componentFor(node: PreviewResolvedNode): Component | undefined {
  if (node.issue || unregisteredIssue(node)) {
    return markRaw(BlockPreviewIssue);
  }
  if (node.sketch) return markRaw(BlockPreviewSketch);
  if (node.window) return markRaw(BlockPreviewWindow);
  return resolveDmsComponent(node.componentName);
}

function optionsFor(node: PreviewResolvedNode) {
  const issue = node.issue ?? unregisteredIssue(node);
  if (issue) return { issue };
  if (node.sketch) return { sketch: node.sketch };
  if (node.window) return { window: node.window };
  return node.options;
}

function toPageComponent(node: PreviewResolvedNode): ResolvedComponentInfo {
  const page: ResolvedComponentInfo = {
    id: node.id,
    component: componentFor(node),
    componentName: node.componentName,
    options: optionsFor(node),
    children: node.children.map(toPageComponent),
  };
  if (node.slot) page.slot = node.slot;
  if (node.colSpan !== undefined) page.colSpan = node.colSpan;
  return page;
}

const components = computed(() => resolved.value.map(toPageComponent));

/** The registered page and key of each root that is a real block, by root id: it is drawn under them, as that page draws it. */
const liveRoots = computed(
  () =>
    new Map(
      resolved.value.flatMap((node) =>
        node.live ? [[node.id, node.live]] : [],
      ),
    ),
);

/** Whether the root `id` is a built block the viewer's page frame draws read-only: it is a real block, which a click or a key press would reach the real backend through. */
function isFrozen(id: string): boolean {
  return !!embed && isMockupPage && liveRoots.value.has(id);
}

/** The block that takes the height left, when the page fills its frame. */
const fillingId = computed(() =>
  frame.value.fillHeight ? components.value.at(-1)?.id : undefined,
);

function describeIssue(issue: PreviewIssue): string {
  return t(`dms.block_preview.${issue.key}`, {
    name: issue.name,
    value: issue.value ?? "",
  });
}

function reportIssues(nodes: PreviewResolvedNode[]): void {
  const issues = collectPreviewIssues(nodes);
  if (issues.length) embed?.reportError(issues.map(describeIssue).join("\n"));
}

watch(resolved, reportIssues);

onMounted(async () => {
  if (isStateInvalid) embed?.reportError(t("dms.block_preview.invalid_state"));
  reportIssues(resolved.value);

  if (props.blockTypes || props.embed) return;
  const { $authFetch } = useAuthFetch();
  try {
    fetchedBlockTypes.value =
      await $authFetch<PreviewBlockTypes>(BLOCK_TYPES_ENDPOINT);
  } catch (error: unknown) {
    const notice = resolveError(error, {
      fallbackKey: "dms.blocks.load_error_hint",
    });
    blockTypesFailure.value = notice?.message;
  }
});
</script>

<template>
  <div
    ref="root"
    data-dms-block-preview
    :data-dms-preview-transparent="isTransparent || undefined"
    :data-dms-inspecting="embed?.inspecting.value || undefined"
    :class="[paddingClass, fillClass]"
  >
    <component
      :is="headerComponent"
      v-if="headerComponent && previewHeader"
      :header="previewHeader"
    />
    <UAlert
      v-if="isStateInvalid"
      color="error"
      variant="subtle"
      icon="i-ph-warning-circle"
      :title="t('dms.block_preview.invalid_state')"
    />
    <UAlert
      v-else-if="blockTypesFailure && !blockTypes"
      color="error"
      variant="subtle"
      icon="i-ph-warning-circle"
      :title="t('dms.blocks.load_error')"
      :description="blockTypesFailure"
    />
    <MockupModuleStore v-else-if="storeModules" :modules="storeModules" />
    <p
      v-else-if="!components.length && embed"
      class="text-muted py-8 text-center text-sm"
    >
      {{ t("dms.block_preview.empty") }}
    </p>
    <div
      v-else
      :key="scope"
      class="dms-page-stack space-y-6"
      :class="fillClass"
    >
      <div
        v-for="component in components"
        :key="component.id"
        class="empty:hidden"
        :class="component.id === fillingId && FILL_COLUMN_CLASS"
        data-dms-preview-block
      >
        <PreviewFrozenBlock
          :frozen="isFrozen(component.id)"
          :fill-class="
            component.id === fillingId ? FILL_COLUMN_CLASS : undefined
          "
          @blocked="notifyFrozen?.()"
        >
          <PreviewFixtureData
            :fixtures="isFixturesOnly && !liveRoots.has(component.id)"
          >
            <DmsRecursiveComponent
              :component="component"
              :page-id="liveRoots.get(component.id)?.page ?? pageId"
              :component-id="
                liveRoots.get(component.id)?.key ??
                childComponentId(componentId, component.id)
              "
              :layout-path="component.id"
              :route-params="routeParams"
            />
          </PreviewFixtureData>
        </PreviewFrozenBlock>
      </div>
    </div>
  </div>
</template>

<style>
[data-dms-inspecting] * {
  cursor: pointer;
}

[data-dms-block-preview] [data-dms-preview-frozen-layer] {
  cursor: not-allowed;
}

[data-dms-inspecting] iframe {
  pointer-events: none;
}

[data-dms-inspecting] [data-dms-inspect-target],
[data-dms-inspecting] [data-dms-preview-header-selected] {
  outline: 2px solid var(--ui-primary);
  outline-offset: -2px;
}
</style>
