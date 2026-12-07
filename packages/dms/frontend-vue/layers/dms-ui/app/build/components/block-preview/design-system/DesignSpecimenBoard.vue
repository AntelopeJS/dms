<script setup lang="ts">
import { computed } from "vue";
import type { HealthFocus } from "../../../composables/block-preview/useDesignHealth";
import { type HealthFinding, roleFindings } from "../../../utils/designHealth";
import {
  DESIGN_ROLES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";
import type {
  DensityChoice,
  RadiusChoice,
} from "../../../utils/designSystemEdits";
import { fontFamily, visionText } from "../../../utils/designSystemView";
import DesignRoleCard from "./DesignRoleCard.vue";
import DesignSamples from "./DesignSamples.vue";
import DesignScaleCard from "./DesignScaleCard.vue";
import DesignTypeCard from "./DesignTypeCard.vue";

const RADIUS_SAMPLES = ["rounded-sm", "rounded-md", "rounded-lg", "rounded-xl"];
const SPACING_SAMPLES = [2, 4, 6, 8];

/**
 * The design system on one board, in the canvas's scheme: the brand and its
 * vision, the colour roles, the type, the shape, and real atoms drawn in it.
 * The board carries every variable of the design in its scheme on itself,
 * so a light board in a dark editor reads light values, and a change being
 * made draws here before it is written. A role whose text reads below AA in
 * the board's scheme carries the Health mark on its card.
 */
const props = defineProps<{
  /** The design's values in each scheme, as compiled. */
  values: DesignValues;
  /** Every variable the board carries in each scheme: the values, and the stylesheets' declarations they feed. */
  drawn: DesignValues;
  scheme: DesignScheme;
  name: string;
  vision: string | undefined;
  logo: string | undefined;
  roles: Partial<Record<DesignRole, string>>;
  radius: RadiusChoice | "custom";
  density: DensityChoice | "custom";
  /** The Health findings, whose contrast ones mark their role's card. */
  findings: readonly HealthFinding[];
  /** The role card a "Go to" of the Health panel brings into view. */
  focus: HealthFocus | undefined;
}>();
const emit = defineEmits<{ health: [] }>();
const { t } = useI18n();

const variables = computed(() => props.drawn[props.scheme]);
const radiusAndDensity = computed(() =>
  [
    t(`dms.mockup.design_system.radius_${props.radius}`),
    t(`dms.mockup.design_system.density_${props.density}`),
  ].join(" · "),
);
</script>

<template>
  <div
    class="bg-default text-default ring-default @container flex flex-col gap-4 rounded-2xl p-6 shadow-sm ring-1"
    :class="{ dark: scheme === 'dark' }"
    :style="variables"
    :data-dms-design-board="scheme"
    data-dms-design-surface
  >
    <header
      class="flex min-h-9 items-center gap-3"
      data-dms-design-group="brand"
    >
      <template v-if="logo">
        <img
          :src="logo"
          :alt="name"
          class="h-9 max-w-48 shrink-0 object-contain object-left"
          data-dms-design-board-logo
        />
        <span class="bg-accented h-6 w-px shrink-0" aria-hidden="true" />
      </template>
      <span
        v-else
        class="bg-elevated text-toned flex size-9 shrink-0 items-center justify-center rounded-xl"
        aria-hidden="true"
      >
        <UIcon name="i-ph-palette" class="size-5" />
      </span>
      <div class="flex min-w-0 flex-col">
        <h2
          class="text-highlighted truncate text-base font-semibold"
          :class="{ 'sr-only': logo }"
        >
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
            class="border-primary bg-primary/10 size-7 border-2 transition-[border-radius]"
            :class="radiusClass"
          />
        </div>
        <div class="flex items-end gap-1.5" aria-hidden="true">
          <span
            v-for="step in SPACING_SAMPLES"
            :key="step"
            class="bg-primary/60 h-2 rounded-full transition-[width]"
            :style="{ width: `calc(var(--spacing) * ${step})` }"
            data-dms-design-spacing-sample
          />
        </div>
      </section>
    </div>
    <div class="grid gap-4 @3xl:grid-cols-3" data-dms-design-group="typography">
      <DesignTypeCard font="sans" :family="fontFamily(values, 'sans')" />
      <DesignTypeCard font="heading" :family="fontFamily(values, 'heading')" />
      <DesignTypeCard font="mono" :family="fontFamily(values, 'mono')" />
      <DesignScaleCard :values="values" />
    </div>
    <DesignSamples />
  </div>
</template>
