<script lang="ts">
import { tv } from "#dms-ui/app/entries/utils/tv";

const theme = tv({
  slots: {
    topLevelButton:
      "relative flex items-center justify-center size-8 rounded-md transition-colors hover:bg-elevated",
    link: "flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors hover:bg-elevated",
    icon: "shrink-0",

    topLevelStatusDot:
      "absolute top-0.5 right-0.5 size-2 rounded-pill bg-current ring-2 ring-default",
    statusDot: "ml-auto size-2 shrink-0 rounded-pill bg-current",
    chevron: "text-muted size-4 transition-transform",
    popoverContent: "p-1",
    popoverHeader:
      "text-muted px-2 py-1.5 text-xs font-semibold tracking-wide uppercase",
    childList: "space-y-0.5",
    collapsibleTrigger: "w-full justify-between",
    collapsibleContent: "mt-0.5 space-y-0.5",

    topLevelLock:
      "absolute -top-0.5 -right-0.5 size-3.5 rounded-pill bg-default",
    lock: "ml-auto size-3.5 shrink-0",
    groupLock: "size-3.5 shrink-0",
  },
  variants: {
    isTopLevel: {
      true: { icon: "size-5" },
      false: { icon: "size-4" },
    },
    isOpen: {
      true: { chevron: "rotate-180" },
    },
    isAccent: {
      true: { topLevelButton: "text-primary", link: "text-primary" },
    },
    isActive: {
      true: {
        topLevelButton:
          "bg-(--dms-nav-active-bg) text-(--dms-nav-active-text) inset-ring inset-ring-(--dms-nav-active-border) hover:bg-(--dms-nav-active-bg-hover)",
        link: "bg-(--dms-nav-active-bg) text-(--dms-nav-active-text) inset-ring inset-ring-(--dms-nav-active-border) hover:bg-(--dms-nav-active-bg-hover)",
      },
    },

    previewState: {
      hidden: {
        topLevelButton: "text-muted dms-hatch-locked",
        link: "text-muted dms-hatch-locked",
        topLevelLock: "text-error",
        lock: "text-error",
        groupLock: "text-error",
      },
      partial: {
        topLevelButton: "dms-hatch-partial",
        link: "dms-hatch-partial",
        topLevelLock: "text-warning",
        lock: "text-warning",
        groupLock: "text-warning",
      },
    },
    locked: {
      true: {
        topLevelButton: "text-muted dms-hatch-locked",
        link: "text-muted dms-hatch-locked",
        topLevelLock: "text-muted",
        lock: "text-muted",
      },
    },
  },
});
</script>

<script setup lang="ts">
import { DmsLink } from "#dms/frontend-module";
import { PREVIEW_LOCK_ICON } from "#dms-ui/app/entries/utils/permissionPreview";
import type { NavigationMenuItem } from "@nuxt/ui";
import type { DmsMenuItem } from "#dms-core/app/types/menu";

export interface CollapsedMenuItemProps {
  item: DmsMenuItem;
  isTopLevel?: boolean;
  level?: number;
}

const props = withDefaults(defineProps<CollapsedMenuItemProps>(), {
  isTopLevel: false,
  level: 0,
});

function holdsCurrent(item: NavigationMenuItem): boolean {
  return item.active === true || (item.children ?? []).some(holdsCurrent);
}

const look = computed(() => ({
  isTopLevel: props.isTopLevel,
  isAccent: props.item.variant === "accent",
  isActive: props.isTopLevel
    ? holdsCurrent(props.item)
    : props.item.active === true,
  previewState: props.item.lockReason ? undefined : props.item.previewState,
  locked: props.item.lockReason !== undefined,
}));

const ui = computed(() => theme(look.value));

/** An open group leaves the current mark to the entry's own link in its list. */
const groupTriggerClass = (isOpen: boolean) =>
  theme({ ...look.value, isActive: look.value.isActive && !isOpen }).link();

/** The page of an entry that also holds others, listed first in its group. */
const ownPage = computed((): DmsMenuItem | undefined =>
  props.item.to ? { ...props.item, children: undefined } : undefined,
);

const accessibleName = computed(
  (): string | undefined => props.item["aria-label"] ?? props.item.label,
);

const statusClass = computed(() =>
  props.item.status ? MENU_STATUS_TEXT_CLASSES[props.item.status] : undefined,
);

const drawnLocked = computed(
  () => !!props.item.previewState || props.item.lockReason !== undefined,
);

const isSelectable = computed(
  () => !!props.item.onSelect && props.item.lockReason === undefined,
);

/** A link, or a button for an entry that only runs its `onSelect`. */
const leafTag = computed(() => {
  if (props.item.to) return DmsLink;
  return isSelectable.value ? "DmsRowButton" : "div";
});

function select(event: Event): void {
  if (isSelectable.value) props.item.onSelect?.(event);
}

const hasChildren = computed(() => {
  return props.item.children && props.item.children.length > 0;
});

const MENU_INDENT_PX = 12;
const TOOLTIP_OPEN_DELAY = 50;

const paddingLeft = computed(() => {
  return props.level > 0 ? `${props.level * MENU_INDENT_PX}px` : undefined;
});

const chevronClass = (isOpen: boolean) => {
  return theme({ isOpen }).chevron();
};
</script>

<template>
  <template v-if="!hasChildren">
    <UTooltip
      v-if="isTopLevel"
      :text="
        drawnLocked && item.title ? `${item.label} · ${item.title}` : item.label
      "
      :content="{ side: 'right', sideOffset: 8 }"
    >
      <component
        :is="leafTag"
        :to="item.to"
        :class="ui.topLevelButton()"
        @click="select"
      >
        <span class="sr-only">{{ accessibleName }}</span>
        <UIcon v-if="item.icon" :name="item.icon" :class="ui.icon()" />
        <UIcon
          v-if="drawnLocked"
          :name="PREVIEW_LOCK_ICON"
          :class="ui.topLevelLock()"
        />
        <span
          v-else-if="statusClass"
          :class="[ui.topLevelStatusDot(), statusClass]"
        />
      </component>
    </UTooltip>

    <component
      :is="leafTag"
      v-else
      :to="item.to"
      :class="ui.link()"
      :style="{ paddingLeft }"
      :title="item.title"
      @click="select"
    >
      <UIcon v-if="item.icon" :name="item.icon" :class="ui.icon()" />
      <span>{{ item.label }}</span>
      <UIcon v-if="drawnLocked" :name="PREVIEW_LOCK_ICON" :class="ui.lock()" />
      <span v-else-if="statusClass" :class="[ui.statusDot(), statusClass]" />
    </component>
  </template>

  <template v-else>
    <UPopover
      v-if="isTopLevel"
      mode="hover"
      :open-delay="TOOLTIP_OPEN_DELAY"
      :content="{ side: 'right', sideOffset: 8, align: 'start' }"
      :ui="{ content: 'min-w-48 max-h-[70vh] overflow-y-auto' }"
    >
      <component
        :is="item.to ? DmsLink : 'DmsRowButton'"
        :to="item.to"
        :class="ui.topLevelButton()"
        :title="item.title"
        :aria-label="accessibleName"
      >
        <UIcon v-if="item.icon" :name="item.icon" :class="ui.icon()" />
        <UIcon
          v-if="item.previewState"
          :name="PREVIEW_LOCK_ICON"
          :class="ui.topLevelLock()"
        />
      </component>

      <template #content>
        <div :class="ui.popoverContent()">
          <div v-if="item.label" :class="ui.popoverHeader()">
            {{ item.label }}
          </div>
          <ul :class="ui.childList()">
            <li v-for="(child, index) in item.children" :key="index">
              <DmsCollapsedMenuItem
                :item="child"
                :is-top-level="false"
                :level="0"
              />
            </li>
          </ul>
        </div>
      </template>
    </UPopover>

    <UCollapsible v-else class="w-full">
      <template #default="{ open }">
        <DmsRowButton
          :class="[groupTriggerClass(open), ui.collapsibleTrigger()]"
          :style="{ paddingLeft }"
        >
          <span class="flex items-center gap-2">
            <UIcon v-if="item.icon" :name="item.icon" :class="ui.icon()" />
            <span>{{ item.label }}</span>
            <UIcon
              v-if="item.previewState"
              :name="PREVIEW_LOCK_ICON"
              :class="ui.groupLock()"
            />
          </span>
          <UIcon name="i-ph-caret-down-light" :class="chevronClass(open)" />
        </DmsRowButton>
      </template>

      <template #content>
        <ul :class="ui.collapsibleContent()">
          <li v-if="ownPage">
            <DmsCollapsedMenuItem
              :item="ownPage"
              :is-top-level="false"
              :level="level + 1"
            />
          </li>
          <li v-for="(child, index) in item.children" :key="index">
            <DmsCollapsedMenuItem
              :item="child"
              :is-top-level="false"
              :level="level + 1"
            />
          </li>
        </ul>
      </template>
    </UCollapsible>
  </template>
</template>
