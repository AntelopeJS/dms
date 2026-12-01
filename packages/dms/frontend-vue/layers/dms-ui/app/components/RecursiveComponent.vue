<script setup lang="ts">
import type { ComponentPublicInstance, useAttrs } from "vue";
import type { ResolvedComponentInfo } from "#dms-core/app/types/page";
import { usePermissionPreview } from "#dms-core/app/entries/composables/auth/usePermissionPreview";
import { childLayoutPath } from "#dms-core/app/entries/utils/permission-preview";
import { childComponentId } from "../utils/componentId";
import {
  GRID_DECLARED_COLUMNS,
  type GridDeclaredColumns,
} from "./grid/constants";
import DmsPermissionVeil from "../build/components/permission/PermissionVeil.vue";
import BlockPreviewIssue from "../build/components/block-preview/BlockPreviewIssue.vue";
import { registerBlockAnchor } from "../build/composables/page/blockAnchors";
import { BLOCK_PATH_KEY } from "../build/composables/blocks/blockDataState";
import type { PreviewIssue } from "../build/utils/blockPreview";
import {
  isComponentCode,
  isUnsafeOptionKey,
} from "../build/utils/renderSafety";

interface Props {
  component: ResolvedComponentInfo;
  pageId: string;
  componentId: string;
  routeParams?: Record<string, string>;
  /**
   * Position in the page layout: the component key, then each child id. Lets
   * a role preview veil this block; without it the block is never veiled.
   */
  layoutPath?: string;
  /**
   * Props handed to this block only, as they are (functions included), over
   * its options: what an action target's container gives its block.
   */
  rootProps?: Record<
    keyof ReturnType<typeof useAttrs>,
    ReturnType<typeof useAttrs>[string]
  >;
}

const props = defineProps<Props>();

/**
 * Why the node is not drawn: its component is not code (an unregistered
 * name, or a tag the data names), or an option would write markup, script or
 * style into the page.
 */
function refusal(): PreviewIssue | undefined {
  const name = props.component.componentName ?? "";
  if (!isComponentCode(props.component.component)) {
    return { key: "unknown_component", name };
  }
  const option = Object.keys(props.component.options ?? {}).find(
    isUnsafeOptionKey,
  );
  return option ? { key: "unsafe_option", name, value: option } : undefined;
}

/** The component the node draws and its props: its own, or the issue that refused it. */
const drawn = computed(() => {
  const issue = refusal();
  if (issue) return { is: BlockPreviewIssue, props: { issue } };
  return {
    is: props.component.component,
    props: {
      ...JSON.parse(JSON.stringify(props.component.options || {})),
      ...props.rootProps,
    },
  };
});

let anchored: ComponentPublicInstance | null = null;
function anchorBlock(instance: ComponentPublicInstance | null): void {
  const block = instance ?? null;
  registerBlockAnchor(props.layoutPath, block, anchored);
  anchored = block;
}

provide(
  BLOCK_PATH_KEY,
  computed(() => props.layoutPath),
);

const { t } = useI18n();
const preview = usePermissionPreview();
const previewBlock = computed(() => preview.blockFor(props.layoutPath));
const veilLabel = computed(() => {
  const block = previewBlock.value;
  if (!block) return "";
  if (block.state === "hidden") {
    return t("page.settings.roles.preview.veil_hidden", {
      role: preview.session.value?.roleName ?? "",
    });
  }
  return t(`page.settings.roles.preview.veil_${block.state}`);
});
const { processI18n } = useTranslation();
const veilDetail = computed(() => {
  const block = previewBlock.value;
  if (!block || block.state === "hidden") return undefined;
  return t("page.settings.roles.preview.veil_withheld", {
    actions: block.withheld.map((title) => processI18n(title)).join(", "),
  });
});

function calculateColumnCount(
  children: ResolvedComponentInfo[] | undefined,
): number {
  if (!children) return 0;
  return children.reduce((sum, child) => sum + (Number(child.colSpan) || 1), 0);
}

function getColSpanStyle(
  child: ResolvedComponentInfo,
): Record<string, string> | undefined {
  const colSpan = Number(child.colSpan);
  if (!colSpan || colSpan <= 1) return undefined;

  return {
    gridColumn: `span min(${colSpan}, var(--dms-grid-tracks, ${colSpan}))`,
  };
}

const columnCount = computed(() =>
  calculateColumnCount(props.component.children),
);

provide<GridDeclaredColumns>(GRID_DECLARED_COLUMNS, {
  componentId: props.componentId,
  columns: computed(() =>
    Math.max(
      0,
      ...(props.component.children ?? []).map((row) =>
        calculateColumnCount(row.children),
      ),
    ),
  ),
});
</script>

<template>
  <!-- Persistent while a preview runs: its answers move the veils under live
       blocks (a table view has an async setup), which must not remount. -->
  <DmsPermissionVeil
    :state="previewBlock?.state"
    :label="veilLabel"
    :detail="veilDetail"
    :persistent="preview.isActive.value"
  >
    <Component
      :is="drawn.is"
      :ref="anchorBlock"
      v-bind="drawn.props"
      :page-id="pageId"
      :component-id="componentId"
      :child-count="columnCount"
      :route-params="routeParams"
    >
      <template
        v-for="(child, childIndex) in component.children?.filter((c) => c.slot)"
        :key="`${componentId}-slot-${childIndex}`"
        #[child.slot]
      >
        <div v-if="getColSpanStyle(child)" :style="getColSpanStyle(child)">
          <DmsRecursiveComponent
            :component="child"
            :page-id="pageId"
            :component-id="childComponentId(componentId, child.id)"
            :route-params="routeParams"
            :layout-path="childLayoutPath(layoutPath, child.id)"
          />
        </div>
        <DmsRecursiveComponent
          v-else
          :component="child"
          :page-id="pageId"
          :component-id="childComponentId(componentId, child.id)"
          :route-params="routeParams"
          :layout-path="childLayoutPath(layoutPath, child.id)"
        />
      </template>
      <template
        v-for="(child, childIndex) in component.children?.filter(
          (c) => !c.slot,
        )"
        :key="`${componentId}-child-${childIndex}`"
      >
        <div v-if="getColSpanStyle(child)" :style="getColSpanStyle(child)">
          <DmsRecursiveComponent
            :component="child"
            :page-id="pageId"
            :component-id="childComponentId(componentId, child.id)"
            :route-params="routeParams"
            :layout-path="childLayoutPath(layoutPath, child.id)"
          />
        </div>
        <DmsRecursiveComponent
          v-else
          :component="child"
          :page-id="pageId"
          :component-id="childComponentId(componentId, child.id)"
          :route-params="routeParams"
          :layout-path="childLayoutPath(layoutPath, child.id)"
        />
      </template>
    </Component>
  </DmsPermissionVeil>
</template>
