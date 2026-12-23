<script setup lang="ts">
import { computed } from "vue";
import type { BuildPlanPage } from "../../../utils/mockupBuildPlan";

/** What a build does to one page: the blocks it adds, changes and removes, by name, and what it changes of the page itself. */
const props = defineProps<{ page: BuildPlanPage }>();

const { t } = useI18n();

const LOOK = {
  added: { icon: "i-ph-plus-bold", text: "text-success" },
  changed: { icon: "i-ph-pencil-simple-fill", text: "text-info" },
  removed: { icon: "i-ph-minus-bold", text: "text-error" },
} as const;

const changes = computed(() => {
  const { added, changed, removed, details } = props.page;
  const edited = details.map((detail) =>
    t(`dms.mockup.build_page.detail_${detail}`),
  );
  return [
    { kind: "added" as const, names: added },
    { kind: "changed" as const, names: [...edited, ...changed] },
    { kind: "removed" as const, names: removed },
  ].filter(({ names }) => names.length > 0);
});
</script>

<template>
  <dl v-if="changes.length > 0" class="mt-1.5 space-y-1 text-xs">
    <div
      v-for="{ kind, names } in changes"
      :key="kind"
      class="flex gap-2"
      :data-dms-mockup-build-change="kind"
    >
      <dt
        class="flex h-4 w-20 shrink-0 items-center gap-1.5 font-medium"
        :class="LOOK[kind].text"
      >
        <UIcon :name="LOOK[kind].icon" class="size-3" />
        {{ t(`dms.mockup.build_page.${kind}`) }}
      </dt>
      <dd class="text-muted min-w-0 break-words">{{ names.join(", ") }}</dd>
    </div>
  </dl>
</template>
