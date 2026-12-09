<script setup lang="ts">
import { computed } from "vue";
import type { LogoTile } from "../../../utils/designLogos";
import {
  DESIGN_SCHEMES,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";
import type { DesignLogoSlot } from "../../../utils/designSystemEdits";
import DesignLogoTile from "./DesignLogoTile.vue";

const SLOTS: readonly DesignLogoSlot[] = ["default", "collapsed", "email"];

/**
 * The dashboard's logos, first in the Simple inspector, as a grid: the full
 * logo and the folded sidebar's in a row each, light and dark in two
 * columns, then the e-mail logo, which has a light tile only. Each tile is a
 * click or a drop of an image, checked and cleaned by the builder; one with
 * no file of its own shows the logo it follows, dimmed. Removing the light
 * logo of a slot removes the slot, and the sidebar falls back to the full
 * logo, then to the DMS one.
 */
const props = defineProps<{
  /** Every tile of the logo section. */
  tiles: readonly LogoTile[];
  /** The design's variables, which draw each tile on its scheme's background. */
  values: DesignValues;
  disabled: boolean;
}>();
const emit = defineEmits<{
  set: [slot: DesignLogoSlot, mode: DesignScheme, file: File | null];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const rows = computed(() =>
  SLOTS.map((slot) => ({
    slot,
    tiles: props.tiles.filter((tile) => tile.slot === slot),
  })),
);
</script>

<template>
  <section class="flex flex-col gap-1.5" data-dms-design-logo>
    <h3 class="text-muted text-xs font-medium">{{ t(`${K}.logo`) }}</h3>
    <div class="grid grid-cols-[auto_1fr_1fr] items-start gap-x-2 gap-y-1">
      <span aria-hidden="true" />
      <span
        v-for="mode in DESIGN_SCHEMES"
        :key="mode"
        class="text-dimmed text-xs"
      >
        {{ t(`${K}.scheme_${mode}`) }}
      </span>
      <template v-for="row in rows" :key="row.slot">
        <span
          class="text-toned flex h-14 items-center text-xs"
          :data-dms-design-logo-row="row.slot"
        >
          {{ t(`${K}.logo_slot_${row.slot}`) }}
        </span>
        <DesignLogoTile
          v-for="tile in row.tiles"
          :key="tile.key"
          :tile="tile"
          :values="values"
          :disabled="disabled"
          is-removable
          @set="emit('set', tile.slot, tile.mode, $event)"
        />
      </template>
    </div>
  </section>
</template>
