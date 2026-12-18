<script setup lang="ts">
import { computed } from "vue";
import { useCalendarContext } from "../../composables/calendar/useCalendar";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";

/**
 * The resources of the calendar by group, in the sidebar. A click hides or
 * shows a resource's column or row; in a view with `resourcesAtOnce` it picks
 * the resources shown instead (a radio when only one is shown at once).
 */
const ctx = useCalendarContext();
const { t } = useI18n();
const { processText } = useComposedText();

const isRadio = computed(() => ctx.view.value.resourcesAtOnce === 1);
</script>

<template>
  <section
    :aria-label="t('dms.calendar.sidebar.resources')"
    class="flex flex-col gap-2"
    data-calendar-resources
  >
    <h3 class="text-muted text-xs font-semibold tracking-wide uppercase">
      {{ t("dms.calendar.sidebar.resources") }}
    </h3>
    <div
      v-for="section in ctx.resourceSections.value"
      :key="section.group?.id ?? ''"
      class="flex flex-col gap-1"
      :data-calendar-resource-section="section.group?.id ?? ''"
    >
      <p v-if="section.group" class="text-dimmed pt-1 text-xs font-medium">
        {{ processText(section.group.label) }}
      </p>
      <DmsRowButton
        v-for="resource in section.resources"
        :key="resource.id"
        :role="isRadio ? 'radio' : 'checkbox'"
        :aria-checked="ctx.isResourceShown(resource.id)"
        :data-calendar-resource-toggle="resource.id"
        :class="[
          '-mx-1.5 flex w-auto min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-start text-sm',
          !ctx.isResourceShown(resource.id) && 'text-dimmed',
        ]"
        @click="ctx.toggleResource(resource.id)"
      >
        <span
          class="border-thick grid size-3.5 shrink-0 place-items-center border-(--ui-primary)"
          :class="[
            isRadio ? 'rounded-pill' : 'rounded-sm',
            ctx.isResourceShown(resource.id) && 'bg-(--ui-primary)',
          ]"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate">
          {{ processText(resource.label) }}
        </span>
      </DmsRowButton>
    </div>
  </section>
</template>
