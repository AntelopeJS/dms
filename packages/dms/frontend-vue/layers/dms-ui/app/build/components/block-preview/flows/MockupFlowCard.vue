<script setup lang="ts">
import type { MockupFlow } from "../../../utils/mockupFlows";

/**
 * The card over the top left corner of the Flows canvas: the flow's title,
 * its description and its rules in full. A flow to review says so, with the
 * request that asks the AI for a fix.
 */
const props = defineProps<{ flow: MockupFlow }>();
const emit = defineEmits<{ review: [] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();
</script>

<template>
  <section
    class="bg-default ring-default max-w-md rounded-lg p-3 shadow-md ring"
    data-dms-canvas-cover="corner"
    data-dms-mockup-flow-card
  >
    <h2 class="text-highlighted text-sm font-semibold">
      {{ processI18n(props.flow.title) }}
    </h2>
    <p class="text-muted mt-0.5 text-xs">
      {{ processI18n(props.flow.description) }}
    </p>
    <div
      v-if="props.flow.review"
      class="bg-warning/10 text-warning mt-2 flex items-center gap-2 rounded-md p-2 text-xs"
      data-dms-mockup-flow-review-notice
    >
      <UIcon name="i-ph-warning" class="size-4 shrink-0" />
      <span class="min-w-0 flex-1">
        {{ t("dms.mockup.flows.review_notice") }}
      </span>
      <UButton
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-ph-magic-wand"
        class="shrink-0"
        data-dms-mockup-flow-review-fix
        @click="emit('review')"
      >
        {{ t("dms.mockup.flows.review_fix") }}
      </UButton>
    </div>
    <UCollapsible
      v-if="props.flow.rules?.length"
      default-open
      class="group/rules mt-2"
      data-dms-mockup-flow-rules
    >
      <UButton
        color="neutral"
        variant="ghost"
        class="text-default hover:text-highlighted gap-1.5 p-0 text-xs font-medium hover:bg-transparent"
      >
        <UIcon
          name="i-ph-caret-right"
          class="size-3.5 transition-transform group-data-[state=open]/rules:rotate-90"
        />
        {{ t("dms.mockup.flows.rules") }}
      </UButton>
      <template #content>
        <ul class="text-muted list-disc ps-4 pt-1 text-xs">
          <li v-for="(rule, index) in props.flow.rules" :key="index">
            {{ processI18n(rule) }}
          </li>
        </ul>
      </template>
    </UCollapsible>
  </section>
</template>
