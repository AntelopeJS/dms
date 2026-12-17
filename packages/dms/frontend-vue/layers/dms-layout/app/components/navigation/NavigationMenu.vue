<script setup lang="ts">
import { ownValue } from "#dms-core/app/utils/own-value";
import { useSlots } from "vue";
import type { NavigationMenuItem } from "@nuxt/ui";
import { MENU_STATUS_CHIP_COLORS } from "#dms-core/app/utils/menu";
import { isNumber, isString } from "#dms-core/app/utils/type-check";
import { useNavBadges } from "#dms-ui/app/entries/composables/navigation/useNavBadges";
import { usePermissionPreview } from "#dms-core/app/entries/composables/auth/usePermissionPreview";
import { PREVIEW_LOCK_ICON } from "#dms-ui/app/entries/utils/permissionPreview";
import {
  applyPreviewEntryStates,
  type PreviewEntryState,
} from "#dms-core/app/entries/utils/permission-preview";
import { useMenuLocks } from "../../composables/useMenuLocks";

interface Props {
  items: NavigationMenuItem[] | NavigationMenuItem[][];
  collapsed?: boolean;
  orientation?: "horizontal" | "vertical";
  modelValue?: string[];
}

const props = withDefaults(defineProps<Props>(), {
  collapsed: false,
  orientation: "vertical",
  modelValue: undefined,
});

const emit = defineEmits<{
  "update:modelValue": [value: string[]];
}>();

const LEADING_SLOT = "item-leading";

const slots = useSlots();

/**
 * The caller's slots, handed on to the Nuxt UI menu: an entry whose `slot`
 * names one is drawn by it, the way `UNavigationMenu` documents.
 */
const forwardedSlots = computed(() =>
  Object.keys(slots).filter((name) => name !== LEADING_SLOT),
);

const controlled = computed(() => Array.isArray(props.modelValue));

const isArrayOfArrays = (
  items: NavigationMenuItem[] | NavigationMenuItem[][],
): items is NavigationMenuItem[][] => {
  return Array.isArray(items[0]);
};

interface MenuVariantClasses {
  link?: string;
  leadingIcon?: string;
}

const VARIANT_CLASSES: Record<MenuItemVariant, MenuVariantClasses> = {
  default: {},
  accent: { link: "text-primary", leadingIcon: "text-primary" },
};

const STATUS_DOT_ICON = "i-ph-circle-fill";
const STATUS_DOT_SIZE = "size-1.5";
/**
 * v2 nav trail badge: a small soft pill with a mono count, in the tone the
 * count carries (neutral grey without one).
 */
const MENU_BADGE_PROPS = {
  variant: "soft",
  size: "sm",
  class: "font-label tabular-nums",
} as const;
const DEFAULT_BADGE_TONE: MenuItemBadgeTone = "neutral";

/** The per-item slot classes Nuxt UI accepts on a navigation menu item. */
type MenuItemUi = NonNullable<DmsMenuItem["ui"]>;

/**
 * Nuxt UI derives that map with `Pick` over its slot record, so every slot
 * reads as required even though an item only ever overrides a few of them.
 * Overrides are layered on top of this record, which leaves the rest to the
 * theme. A slot renamed upstream shows up here as a compile error.
 */
const UNSET_MENU_ITEM_UI: MenuItemUi = {
  item: undefined,
  label: undefined,
  link: undefined,
  content: undefined,
  linkLeadingAvatarSize: undefined,
  linkLeadingAvatar: undefined,
  linkLeadingIcon: undefined,
  linkLeadingChipSize: undefined,
  linkLabel: undefined,
  linkLabelExternalIcon: undefined,
  linkTrailing: undefined,
  linkTrailingBadgeSize: undefined,
  linkTrailingBadge: undefined,
  linkTrailingIcon: undefined,
  childList: undefined,
  childLabel: undefined,
  childItem: undefined,
  childLink: undefined,
  childLinkIcon: undefined,
  childLinkWrapper: undefined,
  childLinkLabel: undefined,
  childLinkLabelExternalIcon: undefined,
  childLinkDescription: undefined,
};

function buildItemUi(
  item: DmsMenuItem,
  variant: MenuVariantClasses,
  statusClass: string | undefined,
): MenuItemUi | undefined {
  const overrides: Partial<MenuItemUi> = { ...item.ui };
  if (variant.leadingIcon) {
    overrides.linkLeadingIcon = variant.leadingIcon;
  }
  if (statusClass) {
    overrides.linkTrailingIcon = `${STATUS_DOT_SIZE} ${statusClass}`;
  }
  return Object.keys(overrides).length > 0
    ? { ...UNSET_MENU_ITEM_UI, ...overrides }
    : undefined;
}

function resolveMenuBadge(
  badge: DmsMenuItem["badge"],
  tone: MenuItemBadgeTone | undefined,
): DmsMenuItem["badge"] {
  if (isString(badge) || isNumber(badge)) {
    return {
      ...MENU_BADGE_PROPS,
      color: tone ?? DEFAULT_BADGE_TONE,
      label: String(badge),
    };
  }
  return badge;
}

const preview = usePermissionPreview();
const { t } = useI18n();
const PREVIEW_ENTRY_LINK_CLASSES: ReadonlyMap<PreviewEntryState, string> =
  new Map([
    ["hidden", "text-muted dms-hatch-locked"],
    ["partial", "dms-hatch-partial"],
  ]);
const PREVIEW_LOCK_TONES: ReadonlyMap<PreviewEntryState, string> = new Map([
  ["hidden", "text-error"],
  ["partial", "text-warning"],
]);
const PREVIEW_ENTRY_TITLES: ReadonlyMap<PreviewEntryState, string> = new Map([
  ["hidden", "page.settings.roles.preview.menu_hidden"],
  ["partial", "page.settings.roles.preview.menu_partial"],
]);

function drawPreviewEntry(
  item: DmsMenuItem,
  state: PreviewEntryState,
): DmsMenuItem {
  const hasChildren = (item.children?.length ?? 0) > 0;
  const title = t(PREVIEW_ENTRY_TITLES.get(state) ?? "", {
    role: preview.session.value?.roleName ?? "",
  });
  const result: DmsMenuItem = {
    ...item,
    previewState: state,
    previewLocked: state === "hidden",
    class: [item.class, PREVIEW_ENTRY_LINK_CLASSES.get(state)],
    title,
    "aria-label": `${String(item.label ?? "")} · ${title}`,
  };
  if (!hasChildren) {
    result.trailingIcon = PREVIEW_LOCK_ICON;
    result.badge = undefined;
    result.ui = {
      ...UNSET_MENU_ITEM_UI,
      ...item.ui,
      linkTrailingIcon: `size-3.5 ${PREVIEW_LOCK_TONES.get(state) ?? ""}`,
    };
  }
  return result;
}

const MENU_LOCK_LINK_CLASSES = "text-muted dms-hatch-locked";
const MENU_LOCK_TONE = "text-muted";

const { locks } = useMenuLocks();
const { processI18n } = useTranslation();
const lockReasons = computed(
  () =>
    new Map(
      locks.value.map((entry) => [entry.fullId, processI18n(entry.reason)]),
    ),
);

function drawLockedEntry(item: DmsMenuItem, reason: string): DmsMenuItem {
  return {
    ...item,
    to: undefined,
    children: undefined,
    badge: undefined,
    lockReason: reason,
    class: [item.class, MENU_LOCK_LINK_CLASSES],
    title: reason,
    "aria-label": `${String(item.label ?? "")} · ${reason}`,
    "aria-disabled": true,
    trailingIcon: PREVIEW_LOCK_ICON,
    ui: {
      ...UNSET_MENU_ITEM_UI,
      ...item.ui,
      linkTrailingIcon: `size-3.5 ${MENU_LOCK_TONE}`,
    },
  };
}

/**
 * The reason of the nearest locked entry among `fullId` and its ancestors: a
 * page under a locked category is locked too, label categories included,
 * whose pages the menu lists as siblings rather than children.
 */
function lockReasonOf(fullId: string | undefined): string | undefined {
  let path = fullId;
  while (path) {
    const reason = lockReasons.value.get(path);
    if (reason !== undefined) return reason;
    const parentEnd = path.lastIndexOf(".");
    path = parentEnd === -1 ? undefined : path.slice(0, parentEnd);
  }
  return undefined;
}

function entryStateOf(fullId: string | undefined): PreviewEntryState | null {
  if (lockReasonOf(fullId) !== undefined) return "hidden";
  return preview.entryState(fullId);
}

function drawEntry(item: DmsMenuItem, state: PreviewEntryState): DmsMenuItem {
  const reason = lockReasonOf(item.fullId);
  return reason === undefined
    ? drawPreviewEntry(item, state)
    : drawLockedEntry(item, reason);
}

const { badges: navBadges } = useNavBadges();

function badgeOf(item: DmsMenuItem): DmsMenuItem["badge"] {
  const live =
    item.fullId === undefined
      ? undefined
      : ownValue(navBadges.value, item.fullId);
  if (live === undefined) return resolveMenuBadge(item.badge, item.badgeTone);
  return live.label ? resolveMenuBadge(live.label, live.tone) : undefined;
}

function decorateMenuItem(item: DmsMenuItem): DmsMenuItem {
  const variant = VARIANT_CLASSES[item.variant ?? "default"];
  const hasChildren = (item.children?.length ?? 0) > 0;
  const badge = badgeOf(item);
  const statusClass =
    item.status && !hasChildren && !badge
      ? MENU_STATUS_TEXT_CLASSES[item.status]
      : undefined;
  const ui = buildItemUi(item, variant, statusClass);

  const result: DmsMenuItem = { ...item };
  if (item.to) result.prefetch = true;
  if (variant.link) result.class = [item.class, variant.link];
  if (statusClass) result.trailingIcon = STATUS_DOT_ICON;
  result.badge = badge;
  if (ui) result.ui = ui;
  result.children = item.children?.map(decorateMenuItem);
  return result;
}

const groupedItems = computed((): NavigationMenuItem[][] => {
  if (!props.items || props.items.length === 0) {
    return [];
  }

  const groups = isArrayOfArrays(props.items) ? props.items : [props.items];
  return groups.map((group) =>
    applyPreviewEntryStates(
      group.map(decorateMenuItem),
      entryStateOf,
      drawEntry,
    ),
  );
});

function isDesiredOpen(id: string): boolean {
  return props.modelValue?.includes(id) ?? false;
}

function onStateChange(id: string, open: boolean): void {
  const current = props.modelValue;
  if (!current) return;
  const set = new Set(current);
  if (open) set.add(id);
  else set.delete(id);
  const next = [...set];
  if (
    next.length === current.length &&
    next.every((value, index) => value === current[index])
  ) {
    return;
  }
  emit("update:modelValue", next);
}
</script>

<template>
  <UNavigationMenu
    v-if="!collapsed"
    :items="groupedItems"
    :orientation="orientation"
    :highlight="orientation === 'vertical'"
    value-key="id"
  >
    <template v-for="name in forwardedSlots" :key="name" #[name]="scope">
      <slot :name="name" v-bind="scope" />
    </template>
    <template #item-leading="{ item, active, ui }">
      <DmsAccordionItemSync
        v-if="
          controlled &&
          orientation === 'vertical' &&
          item.children?.length &&
          typeof item.id === 'string'
        "
        :item-id="item.id"
        :is-desired-open="isDesiredOpen"
        @state-change="onStateChange"
      />
      <UAvatar
        v-if="item.avatar"
        :size="ui.linkLeadingAvatarSize()"
        v-bind="item.avatar"
        :class="
          ui.linkLeadingAvatar({
            class: item.ui?.linkLeadingAvatar,
            active,
            disabled: !!item.disabled,
          })
        "
      />
      <UIcon
        v-else-if="item.previewState && item.children?.length"
        :name="PREVIEW_LOCK_ICON"
        :class="
          ui.linkLeadingIcon({
            class: PREVIEW_LOCK_TONES.get(
              item.previewState as PreviewEntryState,
            ),
            active,
            disabled: !!item.disabled,
          })
        "
      />
      <UChip
        v-else-if="item.icon && item.status && item.children?.length"
        :color="MENU_STATUS_CHIP_COLORS[item.status as MenuItemStatus]"
        inset
        size="sm"
      >
        <UIcon
          :name="item.icon"
          :class="
            ui.linkLeadingIcon({
              class: item.ui?.linkLeadingIcon,
              active,
              disabled: !!item.disabled,
            })
          "
        />
      </UChip>
      <UIcon
        v-else-if="item.icon"
        :name="item.icon"
        :class="
          ui.linkLeadingIcon({
            class: item.ui?.linkLeadingIcon,
            active,
            disabled: !!item.disabled,
          })
        "
      />
    </template>
  </UNavigationMenu>

  <nav v-else class="flex flex-col gap-1">
    <template v-for="(group, groupIndex) in groupedItems" :key="groupIndex">
      <div v-if="groupIndex > 0" class="border-default border-t-thin my-1" />
      <ul class="flex flex-col items-center gap-1">
        <li v-for="(item, itemIndex) in group" :key="itemIndex">
          <DmsCollapsedMenuItem
            v-if="item.type !== 'label'"
            :item="item"
            :is-top-level="true"
          />
        </li>
      </ul>
    </template>
  </nav>
</template>
