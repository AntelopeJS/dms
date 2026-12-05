<script setup lang="ts">
import {
  DESIGN_SCHEMES,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";

const ACCEPT = ["image/svg+xml", "image/png", "image/jpeg", "image/webp"];

/**
 * The dashboard's logo, first in the Simple inspector: a slot per scheme,
 * each on the design's own background for that scheme. A click or a drop
 * of an SVG, a PNG, a JPEG or a WebP sets it, checked and cleaned by the
 * builder. Dark is optional: an empty dark slot shows the light logo,
 * dimmed, and says it follows. Removing light removes the logo, and the
 * DMS one comes back.
 */
const props = defineProps<{
  /** The logo the dashboard draws in each scheme: the dark one falls back to light. */
  shown: Partial<Record<DesignScheme, string>>;
  /** Whether the project's design names a logo of its own in each scheme. */
  own: Record<DesignScheme, boolean>;
  /** The design's variables, which draw each slot on its scheme's background. */
  values: DesignValues;
  disabled: boolean;
}>();
const emit = defineEmits<{ set: [mode: DesignScheme, file: File | null] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const follows = (mode: DesignScheme): boolean =>
  mode === "dark" && !props.own.dark && props.own.light;
const schemeWord = (mode: DesignScheme): string =>
  t(`${K}.scheme_${mode}`).toLowerCase();

function take(mode: DesignScheme, files: File[]): void {
  const file = files[0];
  if (file) emit("set", mode, file);
}
</script>

<template>
  <section class="flex flex-col gap-1.5" data-dms-design-logo>
    <h3 class="text-muted text-xs font-medium">{{ t(`${K}.logo`) }}</h3>
    <div class="grid grid-cols-2 gap-2">
      <div
        v-for="mode in DESIGN_SCHEMES"
        :key="mode"
        class="flex min-w-0 flex-col gap-1"
        :data-dms-design-logo-slot="mode"
      >
        <DmsDropZone
          :accept="ACCEPT.join(',')"
          :disabled="disabled"
          class="group/logo bg-default ring-default relative h-16 overflow-hidden rounded-lg border-0 px-3 ring-1 transition-shadow hover:border-0"
          :class="{ dark: mode === 'dark' }"
          :style="values[mode]"
          :aria-label="
            t(`${K}.logo_${own[mode] ? 'replace' : 'add'}`, {
              scheme: schemeWord(mode),
            })
          "
          :data-dms-design-logo-drop="mode"
          @select="take(mode, $event)"
        >
          <template #default="{ dragging }">
            <span
              v-if="dragging"
              class="ring-inverted pointer-events-none absolute inset-0 rounded-lg ring-2"
              aria-hidden="true"
            />
            <img
              v-if="shown[mode]"
              :src="shown[mode]"
              alt=""
              class="max-h-9 max-w-full object-contain"
              :class="{ 'opacity-60': follows(mode) }"
              :data-dms-design-logo-image="mode"
            />
            <span v-else class="text-muted flex items-center gap-1.5 text-xs">
              <UIcon name="i-ph-upload-simple" class="size-4" />
              {{ t(`${K}.logo_drop`) }}
            </span>
          </template>
        </DmsDropZone>
        <div class="flex min-h-5 items-center gap-1">
          <span class="text-toned min-w-0 flex-1 truncate text-xs">
            {{ t(`${K}.scheme_${mode}`) }}
            <span
              v-if="follows(mode)"
              class="text-dimmed"
              data-dms-design-logo-follows
            >
              · {{ t(`${K}.logo_follows`) }}
            </span>
          </span>
          <UButton
            v-if="own[mode]"
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-ph-trash"
            class="-me-1"
            :disabled="disabled"
            :aria-label="t(`${K}.logo_remove`, { scheme: schemeWord(mode) })"
            :data-dms-design-logo-remove="mode"
            @click="emit('set', mode, null)"
          />
        </div>
      </div>
    </div>
    <p class="text-dimmed text-xs">{{ t(`${K}.logo_hint`) }}</p>
  </section>
</template>
