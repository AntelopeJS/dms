<script setup lang="ts">
import { computed } from "vue";
import type { NewMockupSummary } from "./newMockupSummary";

/**
 * The "What you will get" column of the New mockup page: what the form as it
 * stands will make, with no request. It draws `summary` as rows (the mockup, its
 * folder, what it is drawn from, its data, who draws it), the steps that
 * follow the create, and a tip when the description could say more.
 */
const props = defineProps<{ summary: NewMockupSummary }>();

const { t } = useI18n();
const PREFIX = "dms.mockup.new_summary";

const sources = computed(() => {
  const { words, images, pdfs, others } = props.summary.drawnFrom;
  return [
    { key: "words", count: words },
    { key: "images", count: images },
    { key: "pdfs", count: pdfs },
    { key: "others", count: others },
  ]
    .filter(({ count }) => count > 0)
    .map(({ key, count }) => ({
      key,
      text: t(`${PREFIX}.source_${key}`, { count }, count),
    }));
});

const dataText = computed(() => {
  const { data } = props.summary;
  if (data.kind === "none") return t(`${PREFIX}.data_none`);
  return data.tables === undefined
    ? data.connection
    : t(
        `${PREFIX}.data_tables`,
        { connection: data.connection, count: data.tables },
        data.tables,
      );
});
</script>

<template>
  <aside
    class="border-default bg-elevated border-thin space-y-4 rounded-md p-4"
    data-dms-mockup-new-summary
  >
    <h2 class="text-highlighted text-sm font-semibold">
      {{ t(`${PREFIX}.title`) }}
    </h2>
    <dl class="space-y-3 text-sm">
      <div data-dms-mockup-new-summary-name>
        <dt class="text-muted text-xs">{{ t(`${PREFIX}.name`) }}</dt>
        <dd class="text-highlighted break-words">
          {{ summary.name ?? t(`${PREFIX}.name_blank`) }}
        </dd>
      </div>
      <div v-if="summary.folder" data-dms-mockup-new-summary-folder>
        <dt class="text-muted text-xs">{{ t(`${PREFIX}.folder`) }}</dt>
        <dd class="text-default break-words">
          <code>{{ summary.folder }}</code>
          <span class="text-muted block text-xs">
            {{ t(`${PREFIX}.folder_note`) }}
          </span>
        </dd>
      </div>
      <div data-dms-mockup-new-summary-source>
        <dt class="text-muted text-xs">{{ t(`${PREFIX}.source`) }}</dt>
        <dd>
          <ul v-if="sources.length > 0" class="text-default">
            <li
              v-for="source in sources"
              :key="source.key"
              :data-dms-mockup-new-summary-source-kind="source.key"
            >
              {{ source.text }}
            </li>
          </ul>
          <span
            v-else
            class="text-muted"
            data-dms-mockup-new-summary-source-none
          >
            {{ t(`${PREFIX}.source_none`) }}
          </span>
        </dd>
      </div>
      <div data-dms-mockup-new-summary-data>
        <dt class="text-muted text-xs">{{ t(`${PREFIX}.data`) }}</dt>
        <dd class="text-default break-words">{{ dataText }}</dd>
      </div>
      <div data-dms-mockup-new-summary-by>
        <dt class="text-muted text-xs">{{ t(`${PREFIX}.by`) }}</dt>
        <dd class="text-default">
          {{ t(`${PREFIX}.by_${summary.drawnBy}`) }}
        </dd>
      </div>
    </dl>
    <div data-dms-mockup-new-summary-next>
      <h3 class="text-muted text-xs">{{ t(`${PREFIX}.next`) }}</h3>
      <ol class="text-default mt-1 list-decimal space-y-1 ps-5 text-sm">
        <li v-for="step in summary.next" :key="step">
          {{ t(`${PREFIX}.next_${step}`) }}
        </li>
      </ol>
    </div>
    <p
      v-if="summary.tip"
      class="text-muted text-xs"
      data-dms-mockup-new-summary-tip
      :data-dms-mockup-new-summary-tip-kind="summary.tip"
    >
      {{ t(`${PREFIX}.tip_${summary.tip}`) }}
    </p>
  </aside>
</template>
