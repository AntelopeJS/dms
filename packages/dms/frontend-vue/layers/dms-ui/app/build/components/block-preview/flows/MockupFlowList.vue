<script setup lang="ts">
import type { FlowRole } from "../../../utils/mockupFlows";

/**
 * The flows of the space shown, by role and then chapter, beside the Flows
 * canvas: a click shows a flow, and the arrow keys move between them. A flow
 * to review carries a marker. Complete, at the top, asks the AI for the
 * flows the mockup lacks.
 */
const props = defineProps<{
  groups: readonly FlowRole[];
  /** The id of the flow shown. */
  shown?: string;
}>();
const emit = defineEmits<{ show: [id: string]; complete: [] }>();

const { t } = useI18n();
const { processI18n } = useTranslation();

/** Moves the focus to the flow before or after the one that has it. */
function moveFocus(event: KeyboardEvent, step: 1 | -1): void {
  const list = event.currentTarget;
  if (!(list instanceof HTMLElement)) return;
  const buttons = [
    ...list.querySelectorAll<HTMLElement>("[data-dms-mockup-flow]"),
  ];
  const at = buttons.findIndex((button) => button === document.activeElement);
  const next = buttons[at + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
  next.click();
}
</script>

<template>
  <nav
    class="border-default bg-default border-e-thin flex w-72 shrink-0 flex-col"
    :aria-label="t('dms.mockup.flows.list')"
    data-dms-mockup-flow-list
  >
    <header
      class="border-default border-b-thin flex items-center justify-between gap-2 py-2 ps-4 pe-2"
    >
      <h2 class="text-highlighted text-sm font-semibold">
        {{ t("dms.mockup.flows.title") }}
      </h2>
      <UButton
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-ph-magic-wand"
        data-dms-mockup-flows-complete
        @click="emit('complete')"
      >
        {{ t("dms.mockup.flows.complete") }}
      </UButton>
    </header>
    <div
      class="min-h-0 flex-1 overflow-y-auto py-2"
      @keydown.down="moveFocus($event, 1)"
      @keydown.up="moveFocus($event, -1)"
    >
      <section
        v-for="role in props.groups"
        :key="role.role"
        class="px-2 pb-3"
        :data-dms-mockup-flow-role="role.role"
      >
        <h3 class="text-highlighted px-2 pt-2 pb-1 text-sm font-semibold">
          {{ processI18n(role.role) }}
        </h3>
        <template v-for="chapter in role.chapters" :key="chapter.title">
          <p class="text-muted px-2 pt-2 pb-1 text-xs">
            {{ processI18n(chapter.title) }}
          </p>
          <UButton
            v-for="flow in chapter.flows"
            :key="flow.id"
            color="neutral"
            :variant="flow.id === props.shown ? 'soft' : 'ghost'"
            class="h-auto min-h-8 w-full justify-between gap-2 py-1.5 text-start"
            :aria-current="flow.id === props.shown ? 'true' : undefined"
            :data-dms-mockup-flow="flow.id"
            @click="emit('show', flow.id)"
          >
            <span class="min-w-0 flex-1 wrap-anywhere">
              {{ processI18n(flow.title) }}
            </span>
            <UBadge
              v-if="flow.review"
              size="sm"
              color="warning"
              variant="subtle"
              class="shrink-0"
              data-dms-mockup-flow-review
            >
              {{ t("dms.mockup.flows.to_review") }}
            </UBadge>
          </UButton>
        </template>
      </section>
    </div>
  </nav>
</template>
