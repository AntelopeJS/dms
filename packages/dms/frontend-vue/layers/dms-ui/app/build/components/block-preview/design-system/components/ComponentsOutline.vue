<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  reactive,
  ref,
  useTemplateRef,
} from "vue";
import {
  DRAWERS,
  useDrawerLayout,
} from "../../../../composables/block-preview/useDrawerLayout";
import { useOutlineLayout } from "../../../../composables/block-preview/useOutlineLayout";
import {
  chipCounts,
  GROUP_FOLD_ABOVE,
  OTHER_GROUP,
  OUTLINE_CHIPS,
  OUTLINE_SORTS,
  type OutlineChip,
  type OutlineComposition,
  outlineGroups,
  type OutlineSort,
  outlineTier,
  sortedRows,
} from "../../../../utils/componentsOutline";
import type {
  CanvasCards,
  ComponentLevel,
} from "../../../../utils/designComposition";
import { useCardTitle } from "../../../../composables/block-preview/useCardTitle";
import MockupDrawer from "../../MockupDrawer.vue";
import MockupDrawerToggle from "../../MockupDrawerToggle.vue";
import OutlineRow from "./OutlineRow.vue";

/**
 * The Components mode's outline, at the left of the canvas. One row that
 * never wraps holds the search and a menu of the filters (All, Used, Unused,
 * Invalid, with their counts) and sorts; a filter in force shows as a chip
 * that removes it. The registry's cards and the project's compositions sit in
 * one section per level, each folding from its sticky header, the
 * compositions in groups by the first word of their name, a group of more
 * than {@link GROUP_FOLD_ABOVE} folded at first. The arrows walk it as a
 * tree; a click on a row selects its card, which the canvas flies to. It
 * sits in a {@link MockupDrawer}, and its folded sections are kept in this
 * browser.
 */
const props = defineProps<{
  /** The cards of the canvas. */
  cards: CanvasCards;
  compositions: readonly OutlineComposition[];
  /** The id of the card selected on the canvas. */
  selected: string | undefined;
}>();
const emit = defineEmits<{ select: [id: string]; focus: [id: string] }>();
/** The module whose components alone the outline and the canvas show. */
const module = defineModel<string | undefined>("module");
const { t } = useI18n();
const { processI18n } = useTranslation();
const K = "dms.mockup.design_system";
const LEVELS: readonly ComponentLevel[] = ["atom", "molecule", "organism"];
const COMPOSITIONS = "compositions";

const drawer = useDrawerLayout(DRAWERS.componentsOutline);
const layout = useOutlineLayout();
const text = ref("");
const chip = ref<OutlineChip>("all");
const sort = ref<OutlineSort>("name");
const groupChoice = reactive(new Map<string, boolean>());
const tree = useTemplateRef<HTMLElement>("tree");
const panel = useTemplateRef<HTMLElement>("panel");
const tabStop = ref<string>();

const iconOf = computed(
  () => new Map(props.cards.list.map((card) => [card.id, card.icon])),
);
const titleOf = useCardTitle();
const moduleTitle = computed(() => {
  const found = props.cards.modules.find((entry) => entry.id === module.value);
  return found ? processI18n(found.title) : undefined;
});
const shownCards = computed(() =>
  module.value === undefined
    ? props.cards.list
    : props.cards.list.filter((card) => card.module?.id === module.value),
);
const isSearching = computed(() => text.value.trim() !== "");
const counts = computed(() => chipCounts(props.compositions, text.value));
const tiers = computed(() =>
  chip.value !== "all"
    ? []
    : LEVELS.flatMap((level) => {
        const items = outlineTier(shownCards.value, level, titleOf, text.value);
        return items.length ? [{ key: level, items }] : [];
      }),
);
const groups = computed(() =>
  module.value !== undefined
    ? []
    : outlineGroups(props.compositions, {
        text: text.value,
        chip: chip.value,
      }).map((group) => ({
        ...group,
        items: sortedRows(group.items, sort.value),
      })),
);
const compositionCount = computed(() =>
  groups.value.reduce((sum, group) => sum + group.items.length, 0),
);
const isEmpty = computed(
  () => compositionCount.value === 0 && tiers.value.length === 0,
);

const isSectionOpen = (key: string) =>
  isSearching.value || !layout.folded.has(key);
const isGroupForced = computed(() => isSearching.value || chip.value !== "all");
const isGroupOpen = (key: string, size: number) =>
  isGroupForced.value || (groupChoice.get(key) ?? size <= GROUP_FOLD_ABOVE);

function toggleSection(key: string): void {
  if (!isSearching.value) layout.toggle(key);
}

function toggleGroup(key: string, size: number): void {
  if (!isGroupForced.value) groupChoice.set(key, !isGroupOpen(key, size));
}

async function clearSearch(): Promise<void> {
  text.value = "";
  await nextTick();
  panel.value
    ?.querySelector<HTMLElement>("input[data-dms-outline-search]")
    ?.focus();
}

const filterMenu = computed(() => [
  [
    { type: "label" as const, label: t(`${K}.outline_compositions`) },
    ...OUTLINE_CHIPS.map((entry) => ({
      label: t(`${K}.outline_chip_${entry}`),
      value: entry,
      count: counts.value[entry],
      slot: "outline-filter" as const,
      type: "checkbox" as const,
      checked: chip.value === entry,
      onUpdateChecked: () => (chip.value = entry),
    })),
  ],
  ...(props.cards.modules.length
    ? [
        [
          { type: "label" as const, label: t(`${K}.outline_modules`) },
          ...props.cards.modules.map((entry) => ({
            label: processI18n(entry.title),
            value: `module:${entry.id}`,
            slot: "outline-filter" as const,
            type: "checkbox" as const,
            checked: module.value === entry.id,
            onUpdateChecked: () =>
              (module.value = module.value === entry.id ? undefined : entry.id),
          })),
        ],
      ]
    : []),
  OUTLINE_SORTS.map((entry) => ({
    label: t(`${K}.outline_sort_${entry}`),
    value: entry,
    slot: "outline-filter" as const,
    type: "checkbox" as const,
    checked: sort.value === entry,
    onUpdateChecked: () => (sort.value = entry),
  })),
]);

const rows = (): HTMLElement[] => [
  ...(tree.value?.querySelectorAll<HTMLElement>("[data-dms-outline-row]") ??
    []),
];

const keyOf = (row: HTMLElement): string =>
  [
    row.dataset.dmsOutlineSection,
    row.dataset.dmsOutlineGroup,
    row.dataset.dmsOutlineItem,
  ]
    .map((part) => part ?? "")
    .join("/");

/** One row takes the Tab: the one focused last, else the selected one, else the first. */
function syncTabStop(): void {
  const all = rows();
  const stop =
    all.find((row) => keyOf(row) === tabStop.value) ??
    all.find((row) => row.getAttribute("aria-selected") === "true") ??
    all[0];
  for (const row of all) row.tabIndex = row === stop ? 0 : -1;
}

onMounted(syncTabStop);

function noteFocus(event: FocusEvent): void {
  if (!(event.target instanceof HTMLElement)) return;
  if (!event.target.hasAttribute("data-dms-outline-row")) return;
  tabStop.value = keyOf(event.target);
  syncTabStop();
}

/** The head of the branch above `row`: a row's group or section, a group's section. */
function parentHead(row: HTMLElement): HTMLElement | null | undefined {
  const own = row.closest("[data-dms-outline-branch]");
  const head = (branch: Element | null | undefined) =>
    branch?.querySelector<HTMLElement>(":scope > [data-dms-outline-row]");
  return head(own) === row
    ? head(own?.parentElement?.closest("[data-dms-outline-branch]"))
    : head(own);
}

function focusRow(all: readonly HTMLElement[], index: number): void {
  all[Math.max(0, Math.min(all.length - 1, index))]?.focus();
}

function handledBranchKey(event: KeyboardEvent, current: HTMLElement): boolean {
  const expanded = current.getAttribute("aria-expanded");
  if (event.key === "ArrowRight") {
    if (expanded === "false") current.click();
    else if (expanded === "true") {
      const all = rows();
      focusRow(all, all.indexOf(current) + 1);
    }
    return true;
  }
  if (event.key !== "ArrowLeft") return false;
  if (expanded === "true" && !current.hasAttribute("data-dms-outline-forced")) {
    current.click();
  } else parentHead(current)?.focus();
  return true;
}

function onTreeKey(event: KeyboardEvent): void {
  const current = document.activeElement;
  if (!(current instanceof HTMLElement)) return;
  const all = rows();
  const at = all.indexOf(current);
  const moves = new Map([
    ["ArrowDown", at + 1],
    ["ArrowUp", at - 1],
    ["Home", 0],
    ["End", all.length - 1],
  ]);
  const to = moves.get(event.key);
  if (to !== undefined) focusRow(all, to);
  else if (!handledBranchKey(event, current)) return;
  event.preventDefault();
}
</script>

<template>
  <MockupDrawer
    side="left"
    :layout="drawer"
    :label="t(`${K}.outline`)"
    :open-label="t(`${K}.outline_open`)"
    icon="i-ph-list-bullets"
    :short-label="t(`${K}.outline`)"
    :resize-label="t(`${K}.outline_resize`)"
    @vue:updated="syncTabStop"
  >
    <div
      ref="panel"
      class="flex min-h-0 flex-1 flex-col"
      data-dms-components-outline
    >
      <div class="flex flex-col gap-2 px-3 pt-3 pb-2">
        <div class="flex min-w-0 items-center gap-1">
          <UInput
            v-model="text"
            class="min-w-0 flex-1"
            icon="i-ph-magnifying-glass"
            size="sm"
            :placeholder="t(`${K}.outline_search`)"
            :ui="{ trailing: 'pe-1' }"
            data-dms-outline-search
          >
            <template v-if="text" #trailing>
              <UButton
                size="xs"
                color="neutral"
                variant="link"
                icon="i-ph-x"
                :aria-label="t(`${K}.outline_clear`)"
                @click="clearSearch()"
              />
            </template>
          </UInput>
          <UDropdownMenu :items="filterMenu" :content="{ align: 'end' }">
            <template #outline-filter-label="{ item }">
              <span
                class="flex min-w-0 flex-1 items-center gap-3"
                :data-dms-outline-filter-item="item.value"
              >
                <span class="truncate">{{ item.label }}</span>
                <span
                  v-if="item.count !== undefined"
                  class="text-muted ms-auto tabular-nums"
                >
                  {{ item.count }}
                </span>
              </span>
            </template>
            <UButton
              size="sm"
              color="neutral"
              :variant="
                chip === 'all' && sort === 'name' && module === undefined
                  ? 'ghost'
                  : 'soft'
              "
              icon="i-ph-funnel-simple"
              class="relative shrink-0"
              :aria-label="t(`${K}.outline_filter`)"
              data-dms-outline-filter
            >
              <span
                v-if="chip !== 'all'"
                class="bg-primary text-inverted text-3xs absolute -end-1 -top-1 min-w-4 rounded-full px-1 text-center leading-4 tabular-nums"
              >
                {{ counts[chip] }}
              </span>
            </UButton>
          </UDropdownMenu>
          <MockupDrawerToggle
            :label="t(`${K}.outline_close`)"
            data-dms-components-outline-close
          />
        </div>
        <div
          v-if="chip !== 'all' || sort !== 'name' || moduleTitle"
          class="flex min-w-0 flex-wrap gap-1"
        >
          <UButton
            v-if="moduleTitle"
            size="xs"
            color="primary"
            variant="soft"
            icon="i-ph-puzzle-piece"
            trailing-icon="i-ph-x"
            class="rounded-full"
            :aria-label="t(`${K}.outline_remove_filter`)"
            data-dms-outline-active-module
            @click="module = undefined"
          >
            {{ moduleTitle }}
          </UButton>
          <UButton
            v-if="chip !== 'all'"
            size="xs"
            color="primary"
            variant="soft"
            trailing-icon="i-ph-x"
            class="rounded-full"
            :aria-label="t(`${K}.outline_remove_filter`)"
            data-dms-outline-active-filter
            @click="chip = 'all'"
          >
            {{ t(`${K}.outline_chip_${chip}`) }} · {{ counts[chip] }}
          </UButton>
          <UButton
            v-if="sort !== 'name'"
            size="xs"
            color="neutral"
            variant="soft"
            trailing-icon="i-ph-x"
            class="rounded-full"
            data-dms-outline-active-sort
            @click="sort = 'name'"
          >
            {{ t(`${K}.outline_sort_${sort}`) }}
          </UButton>
        </div>
      </div>

      <div
        ref="tree"
        class="min-h-0 flex-1 overflow-y-auto px-2 pb-3 outline-none"
        role="tree"
        :aria-label="t(`${K}.outline_list`)"
        @focusin="noteFocus"
        @keydown="onTreeKey"
      >
        <div
          v-if="isEmpty"
          class="flex flex-col items-center gap-2 px-4 py-10 text-center"
          data-dms-outline-empty
        >
          <UIcon name="i-ph-magnifying-glass" class="text-dimmed size-6" />
          <p class="text-muted text-sm">
            {{ t(`${K}.outline_no_match`, { text: text.trim() }) }}
          </p>
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            data-dms-outline-clear
            @click="clearSearch()"
          >
            {{ t(`${K}.outline_clear`) }}
          </UButton>
        </div>

        <template v-else>
          <section
            v-for="tier in tiers"
            :key="tier.key"
            role="none"
            data-dms-outline-branch
          >
            <DmsRowButton
              role="treeitem"
              tabindex="-1"
              class="bg-default text-muted hover:text-highlighted hover:bg-default sticky top-0 z-10 h-8 gap-1.5 rounded-md px-1.5 text-xs font-semibold"
              :aria-expanded="isSectionOpen(tier.key)"
              aria-level="1"
              :data-dms-outline-forced="isSearching || undefined"
              data-dms-outline-row
              :data-dms-outline-section="tier.key"
              @click="toggleSection(tier.key)"
            >
              <UIcon
                name="i-ph-caret-right"
                class="size-3.5 shrink-0 transition-transform"
                :class="{ 'rotate-90': isSectionOpen(tier.key) }"
              />
              {{ t(`${K}.lane_${tier.key}`) }}
              <span class="text-dimmed ms-auto font-normal tabular-nums">
                {{ tier.items.length }}
              </span>
            </DmsRowButton>
            <ul v-if="isSectionOpen(tier.key)" role="group" class="mb-1">
              <OutlineRow
                v-for="item in tier.items"
                :id="item.id"
                :key="item.id"
                :level="2"
                :label="item.label"
                :icon="iconOf.get(item.id) ?? 'i-ph-square'"
                :text="text"
                :is-selected="selected === item.id"
                @select="emit('select', $event)"
                @focus="emit('focus', $event)"
              />
            </ul>
          </section>

          <section v-if="compositionCount" role="none" data-dms-outline-branch>
            <DmsRowButton
              role="treeitem"
              tabindex="-1"
              class="bg-default text-muted hover:text-highlighted hover:bg-default sticky top-0 z-10 h-8 gap-1.5 rounded-md px-1.5 text-xs font-semibold"
              :aria-expanded="isSectionOpen(COMPOSITIONS)"
              aria-level="1"
              :data-dms-outline-forced="isSearching || undefined"
              data-dms-outline-row
              :data-dms-outline-section="COMPOSITIONS"
              @click="toggleSection(COMPOSITIONS)"
            >
              <UIcon
                name="i-ph-caret-right"
                class="size-3.5 shrink-0 transition-transform"
                :class="{ 'rotate-90': isSectionOpen(COMPOSITIONS) }"
              />
              {{ t(`${K}.outline_compositions`) }}
              <span class="text-dimmed ms-auto font-normal tabular-nums">
                {{ compositionCount }}
              </span>
            </DmsRowButton>
            <ul v-if="isSectionOpen(COMPOSITIONS)" role="group">
              <li
                v-for="group in groups"
                :key="group.key"
                role="none"
                data-dms-outline-branch
              >
                <DmsRowButton
                  role="treeitem"
                  tabindex="-1"
                  class="text-toned hover:text-highlighted text-md h-8 gap-2 rounded-md px-2.5"
                  :aria-expanded="isGroupOpen(group.key, group.items.length)"
                  aria-level="2"
                  :data-dms-outline-forced="isGroupForced || undefined"
                  data-dms-outline-row
                  :data-dms-outline-group="group.key"
                  @click="toggleGroup(group.key, group.items.length)"
                >
                  <UIcon
                    name="i-ph-caret-right"
                    class="text-muted size-3.5 shrink-0 transition-transform"
                    :class="{
                      'rotate-90': isGroupOpen(group.key, group.items.length),
                    }"
                  />
                  <span class="min-w-0 flex-1 truncate">
                    {{
                      group.key === OTHER_GROUP
                        ? t(`${K}.outline_other`)
                        : group.key
                    }}
                  </span>
                  <span class="text-dimmed text-2xs shrink-0 tabular-nums">
                    {{ group.items.length }}
                  </span>
                </DmsRowButton>
                <ul
                  v-if="isGroupOpen(group.key, group.items.length)"
                  role="group"
                  class="border-default ms-4.25 border-s ps-1"
                >
                  <OutlineRow
                    v-for="item in group.items"
                    :id="item.id"
                    :key="item.id"
                    :level="3"
                    :label="item.label"
                    icon="i-ph-stack"
                    :text="text"
                    :is-selected="selected === item.id"
                    :used="item.used"
                    :is-invalid="item.isInvalid"
                    @select="emit('select', $event)"
                    @focus="emit('focus', $event)"
                  />
                </ul>
              </li>
            </ul>
          </section>
        </template>
      </div>
    </div>
  </MockupDrawer>
</template>
