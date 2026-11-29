<script setup lang="ts">
import type { MockupModule } from "../../utils/mockup";

const props = defineProps<{
  /**
   * The mockup's modules: the strip lists the ones with an npm package, the
   * catalog modules building the mockup installs, and nothing is drawn while
   * there are none. Drawn as a strip under the top bar in every view, the
   * Overview included, so a reviewer sees them before any page.
   */
  modules: readonly MockupModule[];
}>();

const installed = computed(() =>
  props.modules.filter((module) => module.package !== undefined),
);

const { t, te } = useI18n();

/** The module's name from the store's catalog strings; its id when the dashboard has none. */
function nameOf(module: MockupModule): string {
  const key = `modules.store.catalog.${module.id}.title`;
  return te(key) ? t(key) : module.id;
}
</script>

<template>
  <div
    v-if="installed.length"
    class="border-default bg-default flex flex-wrap items-center gap-2 border-b px-3 py-1.5"
    role="group"
    :aria-label="t('dms.mockup.modules_hint')"
    data-dms-mockup-modules
  >
    <span
      class="text-dimmed text-xs font-semibold tracking-wide uppercase"
      data-dms-mockup-modules-title
    >
      {{ t("dms.mockup.modules") }}
    </span>
    <span
      v-for="module in installed"
      :key="module.id"
      class="bg-elevated text-default inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs"
      :title="module.package"
      :data-dms-mockup-module="module.id"
    >
      <UIcon :name="module.icon" class="size-3.5 shrink-0" />
      {{ nameOf(module) }}
    </span>
  </div>
</template>
