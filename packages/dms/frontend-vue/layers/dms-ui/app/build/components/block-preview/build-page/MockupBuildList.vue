<script setup lang="ts">
import { computed, nextTick, onMounted, useTemplateRef, watch } from "vue";
import type { BuildPreviews } from "../../../composables/block-preview/useBuildPreviews";
import type { BuildPick } from "../../../composables/block-preview/useMockupBuildList";
import { useMockupBuildText } from "../../../composables/block-preview/useMockupBuildText";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import type {
  BuildGroup,
  BuildListGroup,
  BuildListPage,
} from "../../../utils/mockupBuildList";
import {
  BUILD_CHANGE_LOOK,
  type BuildPlanChange,
} from "../../../utils/mockupBuildPlan";
import MockupBuildListEntry from "./MockupBuildListEntry.vue";
import MockupBuildSection from "./MockupBuildSection.vue";
import MockupBuildThumbnail from "./MockupBuildThumbnail.vue";

/**
 * What the build is made of: the pages by group, which can be filtered to one
 * group, each with its image and its state, then the data models, the modules
 * and the open comments. Before a build, each page it can build has a box,
 * ticked until the user unticks it, and so does its group. The arrow keys
 * move between the entries.
 */
const props = defineProps<{
  workbench: MockupWorkbench;
  previews: BuildPreviews;
}>();

const PREFIX = "dms.mockup.build_page";
const KINDS = ["added", "changed", "removed"] as const satisfies readonly [
  ...BuildPlanChange["kind"][],
];
const PICK = "[data-dms-mockup-build-pick]";

const { t } = useI18n();
const { processI18n } = useTranslation();
const { statusOf, nameOf, actionOf } = useMockupBuildText();
const { building, resolveComments, mode } = props.workbench;
const { list, plan, buildable, ticked, tick, isSending, run } = building;
const { models, modules, comments } = building;
const root = useTemplateRef("root");

const filters = computed(() => {
  const groups = list.everyGroup.value.map(({ group, pages }) => ({
    group,
    label: t(`${PREFIX}.group_${group}`),
    count: pages.length,
  }));
  const count = groups.reduce((sum, group) => sum + group.count, 0);
  return [
    { group: undefined, label: t(`${PREFIX}.every_group`), count },
    ...groups,
  ];
});
const leftOut = computed(() => {
  if (!run.value) return [];
  const inRun = new Set(run.value.pages.map(({ id }) => id));
  return [...buildable.value, ...plan.value.toSync].filter(
    ({ id }) => !inRun.has(id),
  );
});

function canTick(group: BuildGroup): boolean {
  return group === "toCreate" || group === "toUpdate";
}

function groupTick({ pages }: BuildListGroup): boolean | "indeterminate" {
  const count = pages.filter(({ id }) => ticked.value.has(id)).length;
  if (count === 0) return false;
  return count === pages.length || "indeterminate";
}

/** What the build does to a page it updates, counted by kind; its blocks, for a page it creates. */
function countsOf({ plan: planned, run: running }: BuildListPage) {
  if (running || !planned?.build.relation) return [];
  return KINDS.map((kind) => ({
    kind,
    count: planned.changes.filter((change) => change.kind === kind).length,
  })).filter(({ count }) => count > 0);
}

function lineOf(page: BuildListPage): string {
  const status = statusOf(page)?.label ?? "";
  const isCreated = !page.run && page.plan?.build.status === "to_create";
  const blocks = isCreated ? (page.plan?.changes ?? []) : [];
  return blocks.map(nameOf).join(", ") || status;
}

function isPicked(kind: BuildPick["kind"], id: string): boolean {
  const entry = list.picked.value;
  return entry?.kind === kind && entry.id === id;
}

function moveFocus(event: KeyboardEvent, offset: -1 | 1): void {
  const entries = [...(root.value?.querySelectorAll<HTMLElement>(PICK) ?? [])];
  const at = entries.findIndex((entry) => entry === event.target);
  const next = at === -1 ? undefined : entries[at + offset];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

function showPicked(): void {
  root.value
    ?.querySelector(`${PICK}[aria-current]`)
    ?.scrollIntoView({ block: "nearest" });
}
onMounted(showPicked);
watch(
  [
    () => list.picked.value?.kind,
    () => list.picked.value?.id,
    mode,
    list.isPickOpen,
  ],
  () => nextTick(showPicked),
);
</script>

<template>
  <nav
    ref="root"
    class="border-default bg-default @3xl/build:border-e-thin flex w-full shrink-0 flex-col overflow-y-auto @3xl/build:w-88"
    :aria-label="t(`${PREFIX}.list`)"
    data-dms-mockup-build-list
    @keydown.down="moveFocus($event, 1)"
    @keydown.up="moveFocus($event, -1)"
  >
    <div
      class="border-default bg-default border-b-thin sticky top-0 z-10 flex flex-wrap gap-1 p-2"
      role="group"
      :aria-label="t(`${PREFIX}.filter`)"
    >
      <UButton
        v-for="{ group, label, count } in filters"
        :key="group ?? ''"
        size="xs"
        color="neutral"
        :variant="list.filter.value === group ? 'soft' : 'ghost'"
        :aria-pressed="list.filter.value === group"
        :data-dms-mockup-build-filter="group ?? 'every'"
        @click="list.filterBy(group)"
      >
        {{ label }}
        <span class="text-dimmed tabular-nums">{{ count }}</span>
      </UButton>
    </div>

    <MockupBuildSection
      v-for="entry in list.groups.value"
      :key="entry.group"
      :title="t(`${PREFIX}.group_${entry.group}`)"
      :count="entry.pages.length"
      :hint="
        entry.group === 'toSync' ? t(`${PREFIX}.group_toSync_hint`) : undefined
      "
      :data-dms-mockup-build-group="entry.group"
    >
      <template v-if="canTick(entry.group)" #lead>
        <UCheckbox
          :model-value="groupTick(entry)"
          :disabled="isSending"
          :aria-label="
            t(`${PREFIX}.tick_group`, {
              group: t(`${PREFIX}.group_${entry.group}`),
            })
          "
          :data-dms-mockup-build-tick-group="entry.group"
          @update:model-value="
            tick(
              entry.pages.map(({ id }) => id),
              $event === true,
            )
          "
        />
      </template>
      <MockupBuildListEntry
        v-for="page in entry.pages"
        :key="page.id"
        :pick="{ kind: 'page', id: page.id }"
        :title="page.title"
        :is-picked="isPicked('page', page.id)"
        :data-dms-mockup-build-page-row="page.id"
        :data-dms-mockup-build-page-status="page.plan?.build.status"
        :data-dms-mockup-build-run-state="page.run?.state"
        @pick="list.pick"
      >
        <template v-if="canTick(entry.group) || entry.group === 'toSync'" #box>
          <UCheckbox
            :model-value="ticked.has(page.id)"
            :disabled="entry.group === 'toSync' || isSending"
            :aria-label="t(`${PREFIX}.tick_page`, { title: page.title })"
            :data-dms-mockup-build-tick="page.id"
            @update:model-value="tick([page.id], $event === true)"
          />
        </template>
        <template #image>
          <MockupBuildThumbnail :preview="previews.after(page.id)" />
        </template>
        <span
          v-if="countsOf(page).length > 0"
          class="flex flex-wrap gap-x-2 text-xs"
        >
          <span
            v-for="{ kind, count } in countsOf(page)"
            :key="kind"
            :class="BUILD_CHANGE_LOOK[kind].text"
            :data-dms-mockup-build-count="kind"
          >
            {{ t(`${PREFIX}.count_${kind}`, { count }, count) }}
          </span>
        </span>
        <span v-else class="text-muted block truncate text-xs">
          {{ lineOf(page) }}
        </span>
        <template v-if="statusOf(page)" #state>
          <UIcon
            :name="statusOf(page)?.icon"
            class="size-4 shrink-0"
            :class="statusOf(page)?.text"
          />
        </template>
      </MockupBuildListEntry>
    </MockupBuildSection>

    <template v-if="list.hasOthers.value">
      <MockupBuildSection
        v-if="models.length > 0"
        :title="t(`${PREFIX}.models`)"
        :count="models.length"
        :hint="t(`${PREFIX}.models_hint`)"
        data-dms-mockup-build-models
      >
        <MockupBuildListEntry
          v-for="{ name, fields } in models"
          :key="name"
          :pick="{ kind: 'model', id: name }"
          :title="name"
          icon="i-ph-table"
          :is-picked="isPicked('model', name)"
          :data-dms-mockup-build-model="name"
          @pick="list.pick"
        >
          <span class="text-muted block text-xs">
            {{ t(`${PREFIX}.fields`, { count: fields.length }, fields.length) }}
          </span>
        </MockupBuildListEntry>
      </MockupBuildSection>

      <MockupBuildSection
        v-if="modules.length > 0"
        :title="t(`${PREFIX}.modules`)"
        :count="modules.length"
        data-dms-mockup-build-modules
      >
        <MockupBuildListEntry
          v-for="module in modules"
          :key="module.id"
          :pick="{ kind: 'module', id: module.id }"
          :title="processI18n(module.title)"
          :icon="module.icon"
          :is-picked="isPicked('module', module.id)"
          :data-dms-mockup-build-module="module.id"
          @pick="list.pick"
        >
          <span class="text-muted block truncate text-xs">
            {{ actionOf(module) }}
          </span>
        </MockupBuildListEntry>
      </MockupBuildSection>

      <MockupBuildSection
        v-if="comments.length > 0"
        :title="t(`${PREFIX}.comments`)"
        :count="comments.length"
        :hint="t(`${PREFIX}.comments_hint`)"
        data-dms-mockup-build-comments
      >
        <template #actions>
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-ph-sparkle"
            data-dms-mockup-build-resolve
            @click="resolveComments"
          >
            {{ t("dms.mockup.resolve_ai") }}
          </UButton>
        </template>
        <MockupBuildListEntry
          v-for="comment in comments"
          :key="comment.id"
          :pick="{ kind: 'comment', id: comment.id }"
          :title="comment.text"
          icon="i-ph-chat-circle"
          :is-picked="isPicked('comment', comment.id)"
          :data-dms-mockup-build-comment="comment.id"
          @pick="list.pick"
        >
          <span class="text-muted block truncate text-xs">
            {{ comment.page?.title ?? t(`${PREFIX}.comment_page_gone`) }}
          </span>
        </MockupBuildListEntry>
      </MockupBuildSection>
    </template>

    <p
      v-if="leftOut.length > 0"
      class="border-default text-muted border-t-thin p-3 text-xs break-words"
      data-dms-mockup-build-left-out
    >
      {{
        t(`${PREFIX}.left_out`, {
          pages: leftOut.map((page) => page.title).join(", "),
        })
      }}
    </p>
  </nav>
</template>
