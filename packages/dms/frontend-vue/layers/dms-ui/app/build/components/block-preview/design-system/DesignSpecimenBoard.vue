<script setup lang="ts">
import { computed } from "vue";
import type { HealthFocus } from "../../../composables/block-preview/useDesignHealth";
import { type HealthFinding, roleFindings } from "../../../utils/designHealth";
import type { LogoTile } from "../../../utils/designLogos";
import {
  DESIGN_ROLES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";
import type {
  DensityChoice,
  DesignLogoSlot,
  RadiusChoice,
} from "../../../utils/designSystemEdits";
import {
  isBoardControl,
  sectionAt,
  type DesignSection,
} from "../../../utils/designSections";
import { fontFamily, visionText } from "../../../utils/designSystemView";
import DesignLogoTile from "./DesignLogoTile.vue";
import DesignRoleCard from "./DesignRoleCard.vue";
import DesignScaleCard from "./DesignScaleCard.vue";
import DesignSpecimenShell from "./DesignSpecimenShell.vue";
import DesignTypeCard from "./DesignTypeCard.vue";

const RADIUS_SAMPLES = ["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl"];
const SPACING_SAMPLES = [2, 4, 6, 8];

/**
 * The design system on one board, in the canvas's scheme: its name with the
 * scheme as the subtitle and its vision, the four logos of the sidebar, the
 * colour roles and the shape, the style (the real canvas, sidebar, stat card,
 * card with its controls and chart on fixed data, drawn by the design's atom
 * settings), and the type with the text scale across the board's whole width.
 * Each logo sits on its own scheme's background whatever the canvas's, and a
 * click on one picks the file that replaces it.
 * The board carries every variable of the design in its scheme on itself,
 * so a light board in a dark editor reads light values, and a change being
 * made draws here before it is written. A role whose text reads below AA in
 * the board's scheme carries the Health mark on its card. A click on a region
 * of the board names the section of the settings it belongs to, none for the
 * brand header and the board around its regions; a click on a control of the
 * board, a logo's file input or the Health mark, is left to it.
 */
const props = defineProps<{
  /** The design's values in each scheme, as compiled. */
  values: DesignValues;
  /** Every variable the board carries in each scheme: the values, and the stylesheets' declarations they feed. */
  drawn: DesignValues;
  scheme: DesignScheme;
  name: string;
  vision: string | undefined;
  /** The tiles of the logo section; the board draws the sidebar's four, and none without them. */
  logos?: readonly LogoTile[];
  /** Whether the logos cannot be changed now: the design is not loaded or a write is under way. */
  isLogoLocked?: boolean;
  roles: Partial<Record<DesignRole, string>>;
  radius: RadiusChoice | "custom";
  density: DensityChoice | "custom";
  /** The Health findings, whose contrast ones mark their role's card. */
  findings: readonly HealthFinding[];
  /** The role card a "Go to" of the Health panel brings into view. */
  focus: HealthFocus | undefined;
}>();
const emit = defineEmits<{
  health: [];
  logo: [slot: DesignLogoSlot, mode: DesignScheme, file: File | null];
  /** The settings section the clicked region belongs to; undefined for the top. */
  section: [section: DesignSection | undefined];
}>();
const { t } = useI18n();

const variables = computed(() => props.drawn[props.scheme]);
const sidebarLogos = computed(() =>
  (props.logos ?? []).filter((tile) => tile.slot !== "email"),
);
const radiusAndDensity = computed(() =>
  [
    t(`dms.mockup.design_system.radius_${props.radius}`),
    t(`dms.mockup.design_system.density_${props.density}`),
  ].join(" · "),
);

function onClick(event: MouseEvent): void {
  const { target } = event;
  if (target instanceof Element && !isBoardControl(target)) {
    emit("section", sectionAt(target));
  }
}
</script>

<template>
  <div
    class="bg-default text-default ring-default @container flex flex-col gap-4 rounded-2xl p-6 shadow-sm ring"
    :class="{ dark: scheme === 'dark' }"
    :style="variables"
    :data-dms-design-board="scheme"
    data-dms-design-surface
    @click="onClick"
  >
    <header
      class="flex min-h-9 items-center gap-3"
      data-dms-design-group="brand"
    >
      <span
        class="bg-elevated text-toned flex size-9 shrink-0 items-center justify-center rounded-xl"
        aria-hidden="true"
      >
        <UIcon name="i-ph-palette" class="size-5" />
      </span>
      <div class="flex min-w-0 flex-col">
        <h2 class="text-highlighted truncate text-base font-semibold">
          {{ name }}
        </h2>
        <p class="text-muted truncate text-xs">
          {{ t(`dms.mockup.design_system.scheme_${scheme}`) }}
        </p>
      </div>
      <p
        v-if="vision"
        class="text-muted ms-auto line-clamp-2 max-w-md text-end text-xs"
        data-dms-design-vision
      >
        {{ visionText(vision) }}
      </p>
    </header>
    <section
      v-if="logos"
      class="flex flex-col gap-2"
      data-dms-design-group="logos"
    >
      <h3 class="text-muted text-xs font-medium">
        {{ t("dms.mockup.design_system.logos") }}
      </h3>
      <div class="grid grid-cols-2 gap-4 @2xl:grid-cols-4">
        <DesignLogoTile
          v-for="tile in sidebarLogos"
          :key="tile.key"
          :tile="tile"
          :values="drawn"
          :disabled="isLogoLocked ?? false"
          is-large
          @set="emit('logo', tile.slot, tile.mode, $event)"
        />
      </div>
    </section>
    <div
      class="grid grid-cols-2 gap-4 @2xl:grid-cols-3 @4xl:grid-cols-4"
      data-dms-design-group="colours"
    >
      <DesignRoleCard
        v-for="role in DESIGN_ROLES"
        :key="role"
        :role="role"
        :palette="roles[role]"
        :values="values"
        :scheme="scheme"
        :findings="roleFindings(findings, role, scheme)"
        :focused-at="focus?.role === role ? focus.focusedAt : undefined"
        @health="emit('health')"
      />
      <section
        class="bg-elevated/60 flex flex-col justify-between gap-3 rounded-[calc(var(--ui-radius)*3)] p-3"
        data-dms-design-group="shape"
      >
        <header class="flex items-baseline justify-between gap-2 text-xs">
          <span class="text-muted font-medium">
            {{ t("dms.mockup.design_system.shape") }}
          </span>
          <span class="text-dimmed truncate">{{ radiusAndDensity }}</span>
        </header>
        <div class="flex items-end gap-2" aria-hidden="true">
          <span
            v-for="radiusClass in RADIUS_SAMPLES"
            :key="radiusClass"
            class="border-primary bg-primary/10 border-thick size-7 transition-[border-radius]"
            :class="radiusClass"
          />
        </div>
        <div class="flex items-end gap-1.5" aria-hidden="true">
          <span
            v-for="step in SPACING_SAMPLES"
            :key="step"
            class="bg-primary/60 rounded-pill h-2 transition-[width]"
            :style="{ width: `calc(var(--spacing) * ${step})` }"
            data-dms-design-spacing-sample
          />
        </div>
      </section>
    </div>
    <DesignSpecimenShell />
    <div class="grid gap-4 @3xl:grid-cols-3" data-dms-design-group="typography">
      <DesignTypeCard font="sans" :family="fontFamily(values, 'sans')" />
      <DesignTypeCard font="heading" :family="fontFamily(values, 'heading')" />
      <DesignTypeCard font="mono" :family="fontFamily(values, 'mono')" />
      <DesignScaleCard class="col-span-full" :values="values" />
    </div>
  </div>
</template>
