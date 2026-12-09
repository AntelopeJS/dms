<script setup lang="ts">
import { inject } from "vue";
import { COMPONENTS_PROJECT } from "../../../../composables/block-preview/componentsProject";

/**
 * A card of the project lane: how named compositions come, while the project
 * has none (each one has a card of its own once it exists); or what is left
 * to create, each sketch of the mockup, a part drawn outside the design
 * system, with a way to it and its conversion into a reusable component.
 * Those are the editor's own buttons, not atoms, so a reach preview never
 * counts them.
 */
const props = defineProps<{ id: string }>();
const project = inject(COMPONENTS_PROJECT, undefined);
const { t } = useI18n();
const K = "dms.mockup.design_system";
</script>

<template>
  <section
    v-if="props.id === 'to_create'"
    class="flex flex-col gap-3"
    data-dms-design-family="to_create"
  >
    <p v-if="!project?.sketches.value.length" class="text-toned text-xs">
      {{ t(`${K}.to_create_empty`) }}
    </p>
    <ul v-else class="flex flex-col gap-1">
      <li
        v-for="sketch in project.sketches.value"
        :key="`${sketch.page}${sketch.pointer}`"
        class="hover:bg-elevated/50 -mx-3 flex items-center gap-3 rounded-xl px-3 py-2 transition-colors"
        :data-dms-design-to-create="sketch.pointer"
      >
        <span
          class="bg-warning size-1.5 shrink-0 rounded-full"
          aria-hidden="true"
        />
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="text-highlighted truncate text-xs font-semibold">
            {{ sketch.label ?? t(`${K}.to_create_sketch`) }}
          </p>
          <p class="text-muted truncate text-xs">{{ sketch.pageTitle }}</p>
        </div>
        <UButton
          color="neutral"
          variant="ghost"
          size="xs"
          class="text-muted hover:text-highlighted shrink-0 gap-1 rounded-md px-2 py-1 font-normal"
          data-dms-design-to-create-convert
          @click.stop="project.convert(sketch.pointer)"
        >
          <UIcon name="i-ph-stack" class="size-3.5" />
          {{ t(`${K}.to_create_convert`) }}
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          size="xs"
          class="text-muted hover:text-highlighted shrink-0 gap-1 rounded-md px-2 py-1 font-normal"
          data-dms-design-to-create-go-to
          @click.stop="project.goTo(sketch)"
        >
          {{ t(`${K}.go_to`) }}
          <UIcon name="i-ph-arrow-right" class="size-3.5" />
        </UButton>
      </li>
    </ul>
    <p class="text-muted text-xs leading-relaxed">
      {{ t(`${K}.to_create_hint`) }}
    </p>
  </section>
  <section
    v-else
    class="flex flex-col gap-3"
    data-dms-design-family="compositions"
  >
    <p class="text-toned text-xs">{{ t(`${K}.compositions_empty`) }}</p>
    <p class="text-muted text-xs leading-relaxed">
      {{ t(`${K}.compositions_hint`) }}
    </p>
  </section>
</template>
