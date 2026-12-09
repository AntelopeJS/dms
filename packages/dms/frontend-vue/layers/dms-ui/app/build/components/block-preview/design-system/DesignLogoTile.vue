<script setup lang="ts">
import { computed } from "vue";
import { followNote, type LogoTile } from "../../../utils/designLogos";
import type { DesignValues } from "../../../utils/designSystem";

const ACCEPT = "image/svg+xml,image/png,image/jpeg,image/webp";
const ACCEPT_RASTER = "image/png,image/jpeg";

/**
 * One logo of the design: a slot in a scheme, drawn on the design's own
 * background for that scheme whatever the canvas's. A click or a drop of an
 * image sets it, checked and cleaned by the builder; the e-mail slot takes a
 * PNG or a JPEG only, since mail clients drop SVG. A tile with no file of
 * its own draws the logo it follows, dimmed, and says which. A dark tile
 * waits for the light logo of its slot, which the design cannot be saved
 * without.
 */
const props = withDefaults(
  defineProps<{
    tile: LogoTile;
    /** The design's variables, which draw the tile on its scheme's background. */
    values: DesignValues;
    disabled: boolean;
    /** A larger tile, captioned with its slot and scheme, for the board. */
    isLarge?: boolean;
    /** Offers to remove the logo the tile holds. */
    isRemovable?: boolean;
  }>(),
  { isLarge: false, isRemovable: false },
);
const emit = defineEmits<{ set: [file: File | null] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const slotWord = computed(() => t(`${K}.logo_slot_${props.tile.slot}`));
const schemeWord = computed(() => t(`${K}.scheme_${props.tile.mode}`));
const name = computed(() =>
  props.tile.slot === "email"
    ? slotWord.value.toLowerCase()
    : `${slotWord.value} ${schemeWord.value}`.toLowerCase(),
);
const accept = computed(() =>
  props.tile.slot === "email" ? ACCEPT_RASTER : ACCEPT,
);
const note = computed(() => {
  const kind = followNote(props.tile);
  return kind && t(`${K}.logo_follows_${kind}`);
});
const empty = computed(() => {
  if (!props.tile.isWritable) return t(`${K}.logo_needs_light`);
  return t(`${K}.logo_drop${props.tile.slot === "email" ? "_raster" : ""}`);
});

function take(files: File[]): void {
  const file = files[0];
  if (file) emit("set", file);
}
</script>

<template>
  <div
    class="flex min-w-0 flex-col gap-1"
    :data-dms-design-logo-tile="tile.key"
  >
    <DmsDropZone
      :accept="accept"
      :disabled="disabled || !tile.isWritable"
      class="bg-default ring-default relative overflow-hidden rounded-lg border-0 px-3 ring-1 transition-shadow hover:border-0"
      :class="[isLarge ? 'h-24' : 'h-14', { dark: tile.mode === 'dark' }]"
      :style="values[tile.mode]"
      :aria-label="t(`${K}.logo_${tile.own ? 'replace' : 'add'}`, { name })"
      :data-dms-design-logo-drop="tile.key"
      @select="take"
    >
      <template #default="{ dragging }">
        <span
          v-if="dragging"
          class="ring-inverted pointer-events-none absolute inset-0 rounded-lg ring-2"
          aria-hidden="true"
        />
        <img
          v-if="tile.src"
          :src="tile.src"
          alt=""
          class="max-w-full object-contain"
          :class="[
            isLarge ? 'max-h-16' : 'max-h-9',
            { 'opacity-60': !tile.own },
          ]"
          :data-dms-design-logo-image="tile.key"
        />
        <span
          v-else
          class="text-muted flex items-center gap-1.5 text-center text-xs"
        >
          <UIcon name="i-ph-upload-simple" class="size-4 shrink-0" />
          {{ empty }}
        </span>
      </template>
    </DmsDropZone>
    <div class="flex min-h-5 items-center gap-1">
      <span class="text-toned min-w-0 flex-1 truncate text-xs">
        <template v-if="isLarge">{{ slotWord }} · {{ schemeWord }}</template>
        <span
          v-if="note"
          class="text-dimmed"
          :class="{ 'ms-1': isLarge }"
          data-dms-design-logo-follows
        >
          <template v-if="isLarge">·</template>
          {{ note }}
        </span>
      </span>
      <UButton
        v-if="isRemovable && tile.own"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-trash"
        class="-me-1"
        :disabled="disabled"
        :aria-label="t(`${K}.logo_remove`, { name })"
        :data-dms-design-logo-remove="tile.key"
        @click="emit('set', null)"
      />
    </div>
  </div>
</template>
