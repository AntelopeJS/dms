<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUpdated,
  reactive,
  ref,
  useTemplateRef,
} from "vue";
import {
  OUTLINE_WIDTH,
  useOutlineLayout,
} from "../../../../composables/block-preview/useOutlineLayout";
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
import {
  COMPONENT_CARDS,
  type ComponentLevel,
} from "../../../../utils/designComposition";
import OutlineRow from "./OutlineRow.vue";

/**
 * The Components mode's outline, at the left of the canvas. One row that
 * never wraps holds the search and a menu of the filters (All, Used, Unused,
 * Invalid, with their counts) and sorts; a filter in force shows as a chip
 * that removes it. The registry's cards and the project's compositions sit in
 * one section per level, each folding from its sticky header, the
 * compositions in groups by the first word of their name, a group of more
 * than {@link GROUP_FOLD_ABOVE} folded at first. The arrows walk it as a
 * tree; a click on a row selects its card, which the canvas flies to. Its
 * edge resizes it, and the folded sections and the width are kept in this
 * browser. Folded, it leaves a rail with a way to open it again.
 */
const props = defineProps<{
  compositions: readonly OutlineComposition[];
  /** The id of the card selected on the canvas. */
  selected: string | undefined;
}>();
const collapsed = defineModel<boolean>("collapsed", { default: false });
const emit = defineEmits<{ select: [id: string]; focus: [id: string] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const LEVELS: readonly ComponentLevel[] = ["atom", "molecule", "organism"];
const COMPOSITIONS = "compositions";
const WIDTH_STEP = 16;
const WIDTH_STEPS = new Map([
  ["ArrowRight", WIDTH_STEP],
  ["ArrowLeft", -WIDTH_STEP],
]);

const layout = useOutlineLayout();
const text = ref("");
const chip = ref<OutlineChip>("all");
const sort = ref<OutlineSort>("name");
const groupChoice = reactive(new Map<string, boolean>());
const tree = useTemplateRef<HTMLElement>("tree");
const panel = useTemplateRef<HTMLElement>("panel");
const tabStop = ref<string>();

const iconOf = new Map(COMPONENT_CARDS.map((card) => [card.id, card.icon]));
const titleOf = (id: string) => t(`${K}.card_${id}`);
const isSearching = computed(() => text.value.trim() !== "");
const counts = computed(() => chipCounts(props.compositions, text.value));
const tiers = computed(() =>
  chip.value !== "all"
    ? []
    : LEVELS.flatMap((level) => {
        const items = outlineTier(level, titleOf, text.value);
        return items.length ? [{ key: level, items }] : [];
      }),
);
const groups = computed(() =>
  outlineGroups(props.compositions, {
    text: text.value,
    chip: chip.value,
  }).map((group) => ({ ...group, items: sortedRows(group.items, sort.value) })),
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
onUpdated(syncTabStop);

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

function capture(edge: HTMLElement, pointerId: number): void {
  try {
    edge.setPointerCapture(pointerId);
  } catch {
    return;
  }
}

function drag(event: PointerEvent): void {
  const edge = event.currentTarget;
  if (!(edge instanceof HTMLElement)) return;
  capture(edge, event.pointerId);
  const start = { x: event.clientX, width: layout.width.value };
  const move = (next: PointerEvent) =>
    layout.resize(start.width + next.clientX - start.x, false);
  const stop = () => {
    layout.resize(layout.width.value, true);
    edge.removeEventListener("pointermove", move);
    edge.removeEventListener("pointerup", stop);
    edge.removeEventListener("pointercancel", stop);
  };
  edge.addEventListener("pointermove", move);
  edge.addEventListener("pointerup", stop);
  edge.addEventListener("pointercancel", stop);
}

function nudge(event: KeyboardEvent): void {
  const step = WIDTH_STEPS.get(event.key);
  if (step === undefined) return;
  event.preventDefault();
  layout.resize(layout.width.value + step, true);
}
</script>

<template>
  <aside
    v-if="collapsed"
    class="bg-default border-default flex w-10 flex-col items-center border-e py-3"
    data-dms-chrome
    data-dms-components-outline-rail
  >
    <UButton
      size="sm"
      color="neutral"
      variant="ghost"
      icon="i-ph-sidebar-simple"
      :aria-label="t(`${K}.outline_open`)"
      data-dms-components-outline-open
      @click="collapsed = false"
    />
  </aside>
  <aside
    v-else
    ref="panel"
    class="bg-default border-default relative flex min-h-0 flex-col border-e"
    :style="{ width: `${layout.width.value}px` }"
    :aria-label="t(`${K}.outline`)"
    data-dms-chrome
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
            :variant="chip === 'all' && sort === 'name' ? 'ghost' : 'soft'"
            icon="i-ph-funnel-simple"
            class="relative shrink-0"
            :aria-label="t(`${K}.outline_filter`)"
            data-dms-outline-filter
          >
            <span
              v-if="chip !== 'all'"
              class="bg-primary text-inverted absolute -end-1 -top-1 min-w-4 rounded-full px-1 text-center text-[10px] leading-4 tabular-nums"
            >
              {{ counts[chip] }}
            </span>
          </UButton>
        </UDropdownMenu>
        <UButton
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-ph-sidebar-simple"
          class="shrink-0"
          :aria-label="t(`${K}.outline_close`)"
          data-dms-components-outline-close
          @click="collapsed = true"
        />
      </div>
      <div
        v-if="chip !== 'all' || sort !== 'name'"
        class="flex min-w-0 flex-wrap gap-1"
      >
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
          <button
            type="button"
            role="treeitem"
            tabindex="-1"
            class="bg-default text-muted hover:text-highlighted focus-visible:ring-primary sticky top-0 z-10 flex h-8 w-full items-center gap-1.5 rounded-md px-1.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset"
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
          </button>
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
          <button
            type="button"
            role="treeitem"
            tabindex="-1"
            class="bg-default text-muted hover:text-highlighted focus-visible:ring-primary sticky top-0 z-10 flex h-8 w-full items-center gap-1.5 rounded-md px-1.5 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-inset"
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
          </button>
          <ul v-if="isSectionOpen(COMPOSITIONS)" role="group">
            <li
              v-for="group in groups"
              :key="group.key"
              role="none"
              data-dms-outline-branch
            >
              <button
                type="button"
                role="treeitem"
                tabindex="-1"
                class="text-toned hover:bg-elevated hover:text-highlighted focus-visible:ring-primary flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-start text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-inset"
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
                <span class="text-dimmed shrink-0 text-[11px] tabular-nums">
                  {{ group.items.length }}
                </span>
              </button>
              <ul
                v-if="isGroupOpen(group.key, group.items.length)"
                role="group"
                class="border-default ms-[1.05rem] border-s ps-1"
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

    <div
      class="hover:bg-primary/30 focus-visible:bg-primary/40 absolute inset-y-0 -end-1 z-20 w-2 cursor-col-resize outline-none"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t(`${K}.outline_resize`)"
      :aria-valuenow="layout.width.value"
      :aria-valuemin="OUTLINE_WIDTH.min"
      :aria-valuemax="OUTLINE_WIDTH.max"
      tabindex="0"
      data-dms-outline-resize
      @pointerdown="drag"
      @keydown="nudge"
    />
  </aside>
</template>
