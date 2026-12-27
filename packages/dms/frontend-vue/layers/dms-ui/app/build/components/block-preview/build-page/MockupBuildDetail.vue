<script setup lang="ts">
import { computed } from "vue";
import type { BuildPreviews } from "../../../composables/block-preview/useBuildPreviews";
import { useMockupBuildText } from "../../../composables/block-preview/useMockupBuildText";
import type { MockupWorkbench } from "../../../composables/block-preview/useMockupWorkbench";
import { specPagesOf } from "../../../utils/mockupBuildPlan";
import { moduleOfPage } from "../../../utils/mockupModuleNavigation";
import MockupBuildFigure from "./MockupBuildFigure.vue";
import MockupBuildHeading from "./MockupBuildHeading.vue";
import MockupBuildPage from "./MockupBuildPage.vue";

/** The entry picked in the list: a page and its images, a data model and its fields, a module, or a comment on the image of its page. Where the list does not fit beside it, a button leads back to the list. */
const props = defineProps<{
  workbench: MockupWorkbench;
  previews: BuildPreviews;
}>();

const PREFIX = "dms.mockup.build_page";

const { t } = useI18n();
const { processI18n } = useTranslation();
const { actionOf } = useMockupBuildText();
const { building, pages } = props.workbench;
const { list, visits } = building;
const { picked } = list;

/** The pages that read the data model picked, or that are in the module picked. */
const entryPages = computed(() => {
  const entry = picked.value;
  if (entry?.kind === "model") {
    const ids = new Set(entry.model.pages);
    return pages.value.filter((page) =>
      specPagesOf(page, props.workbench.editor.spec.value).some((id) =>
        ids.has(id),
      ),
    );
  }
  return entry?.kind === "module"
    ? pages.value.filter((page) => moduleOfPage(page) === entry.id)
    : [];
});
</script>

<template>
  <section
    class="@container/detail min-w-0 flex-1 overflow-y-auto p-4"
    :aria-label="t(`${PREFIX}.picked`)"
    data-dms-mockup-build-detail
  >
    <UButton
      size="sm"
      color="neutral"
      variant="ghost"
      icon="i-ph-arrow-left"
      class="-ms-2 mb-2 @3xl/build:hidden"
      data-dms-mockup-build-list-back
      @click="list.isPickOpen.value = false"
    >
      {{ t(`${PREFIX}.back_to_list`) }}
    </UButton>

    <MockupBuildPage
      v-if="picked?.kind === 'page'"
      :workbench="workbench"
      :previews="previews"
      :page="picked.page"
    />

    <div v-else-if="picked?.kind === 'model'" class="space-y-4">
      <MockupBuildHeading :title="picked.model.name">
        {{ t(`${PREFIX}.models_hint`) }}
        <template #actions>
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-ph-database"
            data-dms-mockup-build-open-model
            @click="visits.openModel(picked.id)"
          >
            {{ t(`${PREFIX}.open_database`) }}
          </UButton>
        </template>
      </MockupBuildHeading>
      <dl
        class="border-default bg-default divide-default divide-y-thin border-thin max-w-2xl rounded-lg text-sm"
      >
        <div
          v-for="field in picked.model.fields"
          :key="field.name"
          class="flex gap-4 px-3 py-2"
          :data-dms-mockup-build-field="field.name"
        >
          <dt class="text-highlighted w-40 shrink-0 truncate font-medium">
            {{ field.name }}
          </dt>
          <dd class="text-muted min-w-0 break-words">
            {{ field.to ?? field.type }}
            <template v-if="field.values">
              ({{ field.values.join(", ") }})
            </template>
          </dd>
        </div>
      </dl>
    </div>

    <MockupBuildHeading
      v-else-if="picked?.kind === 'module'"
      :title="processI18n(picked.module.title)"
    >
      {{ actionOf(picked.module) }}
    </MockupBuildHeading>

    <div v-else-if="picked?.kind === 'comment'" class="space-y-4">
      <MockupBuildHeading :title="picked.comment.text">
        {{ picked.comment.page?.title ?? t(`${PREFIX}.comment_page_gone`) }}
        <template v-if="picked.comment.page" #actions>
          <UButton
            size="sm"
            color="neutral"
            variant="outline"
            icon="i-ph-chat-circle"
            data-dms-mockup-build-open-comment
            @click="visits.openComment(picked.comment)"
          >
            {{ t(`${PREFIX}.open_studio`) }}
          </UButton>
        </template>
      </MockupBuildHeading>
      <MockupBuildFigure
        v-if="picked.comment.page"
        class="max-w-3xl"
        caption="page"
        :title="picked.comment.page.title"
        :preview="previews.after(picked.comment.page.id)"
        :changes="[]"
      />
    </div>

    <p v-else class="text-muted text-sm">{{ t(`${PREFIX}.nothing`) }}</p>

    <div v-if="entryPages.length > 0" class="mt-4 space-y-1">
      <h3 class="text-highlighted text-sm font-semibold">
        {{
          t(`${PREFIX}.${picked?.kind === "model" ? "model" : "module"}_pages`)
        }}
      </h3>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-for="{ id, title } in entryPages"
          :key="id"
          size="sm"
          color="neutral"
          variant="outline"
          :data-dms-mockup-build-entry-page="id"
          @click="list.pick({ kind: 'page', id })"
        >
          {{ title }}
        </UButton>
      </div>
    </div>
  </section>
</template>
