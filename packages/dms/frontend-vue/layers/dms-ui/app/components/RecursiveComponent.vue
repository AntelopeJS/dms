<script setup lang="ts">
import { markRaw, type ComponentPublicInstance, type useAttrs } from "vue";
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
import { provideBlockFillsHeight } from "../composables/layout/useBlockFillsHeight";
import { BLOCK_PATH_KEY } from "../build/composables/blocks/blockDataState";
import { BLOCK_REFRESH_NAME_KEY } from "../build/composables/blocks/useRefreshTriggers";
import type { PreviewIssue } from "../build/utils/blockPreview";
import { isPlainObject } from "../build/composables/unsaved-changes/formValue";
import {
  isComponentCode,
  isUnsafeOptionKey,
} from "../build/utils/renderSafety";
import {
  isDeclaredSlot,
  isInternalComponent,
} from "../build/registry/pageComponents";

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
  /** The block takes the height its parent gives it (the page's last block when the page fills the panel). */
  fillsHeight?: boolean;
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

provideBlockFillsHeight(computed(() => props.fillsHeight === true));

function unsafeKeyOf<Bound extends object>(
  bound: Bound | undefined,
): string | undefined {
  return bound && Object.keys(bound).find(isUnsafeOptionKey);
}

function refusal(): PreviewIssue | undefined {
  const name = props.component.componentName ?? "";
  const drawn = props.component.component;
  if (!isComponentCode(drawn) || isInternalComponent(drawn)) {
    return { key: "unknown_component", name };
  }
  const option =
    unsafeKeyOf(props.component.options) ?? unsafeKeyOf(props.rootProps);
  return option ? { key: "unsafe_option", name, value: option } : undefined;
}

type OptionValue = Parameters<typeof isPlainObject>[0];

function copiedRecord(record: Record<string, OptionValue>) {
  return Object.fromEntries<OptionValue>(
    Object.entries(record).filter(([key]) => key !== "__proto__"),
  );
}

/** A copy of the block's options that shares no array or object with them, made level by level so that no depth overflows the stack. */
function copiedOptions() {
  const { options } = props.component;
  const copy = isPlainObject(options) ? copiedRecord(options) : {};
  const pending: object[] = [copy];
  for (let level = pending.pop(); level; level = pending.pop()) {
    for (const [key, value] of Object.entries(level)) {
      const isList = Array.isArray(value);
      if (!isList && !isPlainObject(value)) continue;
      const child = isList ? [...value] : copiedRecord(value);
      Reflect.set(level, key, child);
      pending.push(child);
    }
  }
  return copy;
}

function drawnProps() {
  const issue = refusal();
  if (issue) return { issue };
  return { ...copiedOptions(), ...props.rootProps };
}

function slotIssue(
  child: ResolvedComponentInfo,
  slot: string,
): ResolvedComponentInfo {
  const issue: PreviewIssue = {
    key: "undeclared_slot",
    name: props.component.componentName ?? "",
    value: slot,
  };
  return {
    id: child.id,
    component: markRaw(BlockPreviewIssue),
    options: { issue },
    children: [],
  };
}

const children = computed(() =>
  (props.component.children ?? []).map((child) =>
    child.slot && !isDeclaredSlot(props.component.componentName, child.slot)
      ? slotIssue(child, child.slot)
      : child,
  ),
);

let anchored: ComponentPublicInstance | null = null;
let anchor: string | undefined;
function anchorBlock(instance: ComponentPublicInstance | null): void {
  if (anchored && (!instance || anchor !== props.layoutPath)) {
    registerBlockAnchor(anchor, null, anchored);
  }
  anchored = instance;
  anchor = props.layoutPath;
  if (instance) registerBlockAnchor(anchor, instance);
}

provide(
  BLOCK_PATH_KEY,
  computed(() => props.layoutPath),
);
provide(BLOCK_REFRESH_NAME_KEY, () => props.component.refreshName);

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
      :is="refusal() ? BlockPreviewIssue : component.component"
      :ref="anchorBlock"
      v-bind="drawnProps()"
      :page-id="pageId"
      :component-id="componentId"
      :child-count="columnCount"
      :route-params="routeParams"
    >
      <template
        v-for="(child, childIndex) in children.filter((c) => c.slot)"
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
        v-for="(child, childIndex) in children.filter((c) => !c.slot)"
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
