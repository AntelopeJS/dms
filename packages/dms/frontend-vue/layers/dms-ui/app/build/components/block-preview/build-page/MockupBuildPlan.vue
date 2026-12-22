<script setup lang="ts">
import { computed } from "vue";
import { useMockupBuiltText } from "../../../composables/block-preview/useMockupBuiltText";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import type { BuildPlan } from "../../../utils/mockupBuildPlan";
import { BUILT_STATUS_LOOK } from "../../../utils/mockupBuilt";
import MockupSyncButton from "../MockupSyncButton.vue";
import MockupBuildChanges from "./MockupBuildChanges.vue";
import MockupBuildSection from "./MockupBuildSection.vue";

/**
 * What a build of the mockup is about to do, before it starts: each page it
 * creates or updates, ticked until the user unticks it, with its blocks; the
 * pages to sync first, which cannot be ticked; the data models, the modules
 * and the open comments; and the pages it leaves alone. Starting it is the
 * approval.
 */
const props = defineProps<{ workbench: MockupWorkbench }>();

const { t } = useI18n();
const { processI18n } = useTranslation();
const { labelOf, hintOf } = useMockupBuiltText();
const { building, syncBuild, resolveComments, title } = props.workbench;
const {
  plan,
  buildable,
  ticked,
  tick,
  models,
  modules,
  comments,
  isSending,
  start,
} = building;

const PREFIX = "dms.mockup.build_page";
const PAGE_GROUPS = [
  "toCreate",
  "toUpdate",
  "toSync",
] as const satisfies readonly (keyof BuildPlan)[];

const groups = computed(() =>
  PAGE_GROUPS.map((group) => ({ group, pages: plan.value[group] })).filter(
    ({ pages }) => pages.length > 0,
  ),
);
const everyPage = computed({
  get: () => {
    if (ticked.value.size === 0) return false;
    return ticked.value.size === buildable.value.length || "indeterminate";
  },
  set: (isTicked) =>
    tick(
      buildable.value.map(({ id }) => id),
      isTicked === true,
    ),
});
</script>

<template>
  <header
    class="bg-muted sticky top-0 z-10 -mx-1 -mt-8 flex flex-wrap items-start justify-between gap-4 px-1 pt-8 pb-3"
  >
    <div class="min-w-0 flex-1">
      <h1 class="text-highlighted text-xl font-semibold">
        {{ t(`${PREFIX}.title`, { title }) }}
      </h1>
      <p
        class="text-muted mt-1 text-sm"
        role="status"
        data-dms-mockup-build-summary-line
      >
        {{
          buildable.length > 0
            ? t(
                `${PREFIX}.selected`,
                { count: ticked.size, total: buildable.length },
                ticked.size,
              )
            : t(`${PREFIX}.nothing`)
        }}
      </p>
      <p class="text-muted mt-1 text-sm">{{ t(`${PREFIX}.approval`) }}</p>
    </div>
    <UButton
      icon="i-ph-hammer"
      :loading="isSending"
      :disabled="ticked.size === 0"
      data-dms-mockup-build-start
      @click="start"
    >
      {{ t(`${PREFIX}.start`) }}
    </UButton>
  </header>

  <UCheckbox
    v-if="buildable.length > 1"
    v-model="everyPage"
    class="px-4"
    :label="t(`${PREFIX}.every_page`)"
    data-dms-mockup-build-tick-all
  />

  <MockupBuildSection
    v-for="{ group, pages } in groups"
    :key="group"
    :title="t(`${PREFIX}.group_${group}`)"
    :count="pages.length"
    :hint="group === 'toSync' ? t(`${PREFIX}.group_toSync_hint`) : undefined"
    :data-dms-mockup-build-group="group"
  >
    <ul
      class="border-default bg-default divide-default divide-y-thin border-thin rounded-lg"
    >
      <li
        v-for="page in pages"
        :key="page.id"
        class="flex items-start gap-3 px-4 py-3"
        :data-dms-mockup-build-page-row="page.id"
        :data-dms-mockup-build-page-status="page.build.status"
      >
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <UCheckbox
              :label="page.title"
              :model-value="ticked.has(page.id)"
              :disabled="group === 'toSync' || isSending"
              :data-dms-mockup-build-tick="page.id"
              @update:model-value="tick([page.id], $event === true)"
            />
            <span
              v-if="group !== 'toCreate'"
              class="flex items-center gap-1 text-xs"
              :class="BUILT_STATUS_LOOK[page.build.status].text"
            >
              <UIcon
                :name="BUILT_STATUS_LOOK[page.build.status].icon"
                class="size-3.5"
              />
              {{ labelOf(page.build.status) }}
            </span>
          </div>
          <div class="ps-6">
            <p
              v-if="group === 'toSync' || page.build.status === 'unreachable'"
              class="text-muted mt-1 text-xs"
            >
              {{ hintOf(page.build) }}
            </p>
            <MockupBuildChanges v-if="group !== 'toSync'" :page="page" />
          </div>
        </div>
        <MockupSyncButton
          v-if="group === 'toSync'"
          size="xs"
          color="neutral"
          variant="outline"
          :relation="page.build.relation"
          :is-syncing="syncBuild.syncing.value === page.id"
          :is-busy="syncBuild.syncing.value !== undefined"
          :data-dms-mockup-build-sync="page.id"
          @sync="syncBuild.sync(page.id)"
        />
      </li>
    </ul>
  </MockupBuildSection>

  <MockupBuildSection
    v-if="models.length > 0"
    :title="t(`${PREFIX}.models`)"
    :count="models.length"
    :hint="t(`${PREFIX}.models_hint`)"
    data-dms-mockup-build-models
  >
    <ul class="flex flex-wrap gap-2">
      <li
        v-for="{ name, fields } in models"
        :key="name"
        class="border-default bg-default border-thin flex items-baseline gap-2 rounded-md px-2.5 py-1 text-sm"
        :data-dms-mockup-build-model="name"
      >
        <span class="text-highlighted">{{ name }}</span>
        <span class="text-muted text-xs">
          {{ t(`${PREFIX}.fields`, { count: fields.length }, fields.length) }}
        </span>
      </li>
    </ul>
  </MockupBuildSection>

  <MockupBuildSection
    v-if="modules.length > 0"
    :title="t(`${PREFIX}.modules`)"
    :count="modules.length"
    data-dms-mockup-build-modules
  >
    <ul class="flex flex-wrap gap-2">
      <li
        v-for="module in modules"
        :key="module.id"
        class="border-default bg-default border-thin flex items-center gap-2 rounded-md px-2.5 py-1 text-sm"
        :data-dms-mockup-build-module="module.id"
      >
        <UIcon :name="module.icon" class="text-muted size-4" />
        <span class="text-highlighted">{{ processI18n(module.title) }}</span>
        <span class="text-muted text-xs">
          {{
            module.kind === "catalog"
              ? t(`${PREFIX}.module_install`, { package: module.package })
              : t(`${PREFIX}.module_create`)
          }}
        </span>
      </li>
    </ul>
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
    <ul
      class="border-default bg-default divide-default divide-y-thin border-thin rounded-lg"
    >
      <li
        v-for="comment in comments"
        :key="comment.id"
        class="px-4 py-2 text-sm"
        :data-dms-mockup-build-comment="comment.id"
      >
        <p class="text-default line-clamp-2 break-words">{{ comment.text }}</p>
        <p class="text-muted text-xs">
          {{ comment.page ?? t(`${PREFIX}.comment_page_gone`) }}
        </p>
      </li>
    </ul>
  </MockupBuildSection>

  <MockupBuildSection
    v-if="plan.untouched.length > 0"
    :title="t(`${PREFIX}.group_untouched`)"
    :count="plan.untouched.length"
    data-dms-mockup-build-untouched
  >
    <p class="text-muted text-sm break-words">
      {{ plan.untouched.map((page) => page.title).join(", ") }}
    </p>
  </MockupBuildSection>
</template>
