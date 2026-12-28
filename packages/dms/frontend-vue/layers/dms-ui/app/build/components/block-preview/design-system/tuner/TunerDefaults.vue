<script setup lang="ts">
import { computed, type CSSProperties } from "vue";
import type {
  ComponentsDesign,
  TunerWriter,
} from "../../../../composables/block-preview/useComponentsDesign";
import { settingsOf } from "../../../../utils/designComponents";
import type { TunerTarget } from "../../../../utils/designTuner";
import { moveRadio, radioTabindex } from "../../../../utils/radioKeys";
import TunerChanged from "./TunerChanged.vue";

/**
 * The atom's default style, fill and colour role: Nuxt UI takes them as
 * defaults of the whole atom, so they reach every instance that names no
 * fill or colour of its own, whatever "Apply to" says, and the section says
 * so in its title and its tooltip. Each fill is a swatch drawn in the chosen
 * role, its name in a tooltip and on the right of the label, so five fit
 * whatever the language. A value set carries the changed mark that resets it.
 */
const props = defineProps<{
  tuning: ComponentsDesign;
  target: TunerTarget;
  writer: TunerWriter;
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const entry = computed(() => props.tuning.catalog(props.target.atom));
const wide = computed(
  () => settingsOf(props.tuning.settings.value, props.target.atom)?.["*"] ?? {},
);
const fills = computed(() =>
  (entry.value?.settings.fill ?? []).map((value) => ({
    value,
    label: t(`${K}.value_${value}`),
  })),
);
const roles = computed(() => entry.value?.settings.color ?? []);
const fill = computed({
  get: () => wide.value.fill ?? entry.value?.defaultFill ?? "",
  set: (value: string) =>
    props.writer.pick({
      atom: props.target.atom,
      scope: "*",
      key: "fill",
      value: fills.value.find((item) => item.value === value)?.value ?? null,
    }),
});
const role = computed(() => wide.value.color ?? "primary");
const projectRoleColour = (value: string): string =>
  props.tuning.swatch(value) ?? "transparent";

const ink = computed(
  () => props.tuning.ink(role.value) ?? "var(--dms-accent-on-fill)",
);
const mix = (colour: string, percent: number): string =>
  `color-mix(in srgb, ${colour} ${percent}%, transparent)`;
const readable = (colour: string): string =>
  `color-mix(in oklab, ${colour} 65%, var(--ui-text-highlighted))`;
function fillStyle(value: string): CSSProperties {
  const colour = projectRoleColour(role.value);
  const text = readable(colour);
  switch (value) {
    case "solid":
      return { background: colour, color: ink.value };
    case "soft":
      return { background: mix(colour, 22), color: text };
    case "subtle":
      return {
        background: mix(colour, 14),
        color: text,
        boxShadow: `inset 0 0 0 1px ${mix(text, 45)}`,
      };
    case "outline":
      return { color: text, boxShadow: `inset 0 0 0 1px ${mix(text, 70)}` };
    default:
      return { color: text };
  }
}
const fillIndex = computed(() =>
  fills.value.findIndex((item) => item.value === fill.value),
);
const fillLabel = computed(() => fills.value[fillIndex.value]?.label);
const roleIndex = computed(() =>
  roles.value.findIndex((value) => value === role.value),
);

function pickRole(value: string): void {
  props.writer.pick({
    atom: props.target.atom,
    scope: "*",
    key: "color",
    value,
  });
}

const atoms = computed(() => t(`${K}.tuner.atoms_${props.target.atom}`));
const hasFill = computed(() => wide.value.fill !== undefined);
const hasRole = computed(() => wide.value.color !== undefined);

function reset(keys: readonly ("fill" | "color")[]): void {
  const { atom } = props.target;
  const settings = keys
    .filter((key) => wide.value[key] !== undefined)
    .map((key) => ({ atom, scope: "*", key, value: null }));
  props.tuning.write(settings).catch(() => undefined);
}
</script>

<template>
  <div
    v-if="fills.length || roles.length"
    class="border-default border-t-thin flex flex-col gap-2 pt-3"
    data-dms-tuner-defaults
  >
    <div class="flex h-6 items-center gap-1">
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.tuner.defaults`, { atoms }) }}
      </h3>
      <UTooltip
        :text="t(`${K}.tuner.defaults_info`, { atoms })"
        :content="{ side: 'top', 'data-dms-chrome': '' }"
      >
        <UIcon
          name="i-ph-info"
          class="text-dimmed size-3.5"
          :aria-label="t(`${K}.tuner.defaults_info`, { atoms })"
          data-dms-tuner-defaults-info
        />
      </UTooltip>
      <UButton
        v-if="hasFill || hasRole"
        class="ms-auto"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrow-counter-clockwise"
        :label="t(`${K}.tuner.reset_section`)"
        data-dms-tuner-defaults-reset
        @click="reset(['fill', 'color'])"
      />
    </div>
    <div v-if="fills.length" class="flex flex-col gap-1.5">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="text-muted inline-flex items-center gap-1 font-medium">
          {{ t(`${K}.tuner.fill`) }}
          <TunerChanged
            v-if="hasFill"
            :label="t(`${K}.tuner.fill`)"
            @reset="reset(['fill'])"
          />
        </span>
        <span class="text-toned truncate">{{ fillLabel }}</span>
      </div>
      <div
        class="grid grid-cols-5 gap-1.5"
        role="radiogroup"
        :aria-label="t(`${K}.tuner.fill`)"
        data-dms-tuner-fill
        @keydown="moveRadio"
      >
        <UTooltip
          v-for="(item, index) in fills"
          :key="item.value"
          :content="{ 'data-dms-chrome': '' }"
          :text="item.label"
        >
          <UButton
            color="neutral"
            variant="ghost"
            role="radio"
            class="focus-visible:outline-primary h-8 min-w-0 justify-center rounded-lg px-0 text-xs outline-offset-2 transition-[background-color,outline-color] focus-visible:outline-2"
            :class="{
              'outline-2 outline-(--ui-text-highlighted)': item.value === fill,
            }"
            :style="fillStyle(item.value)"
            :aria-checked="item.value === fill"
            :tabindex="radioTabindex(index, fillIndex)"
            :aria-label="item.label"
            :data-dms-tuner-fill-value="item.value"
            @click="fill = item.value"
          >
            Aa
          </UButton>
        </UTooltip>
      </div>
    </div>
    <div v-if="roles.length" class="flex flex-col gap-1">
      <span
        class="text-muted inline-flex items-center gap-1 text-xs font-medium"
      >
        {{ t(`${K}.tuner.role`) }}
        <TunerChanged
          v-if="hasRole"
          :label="t(`${K}.tuner.role`)"
          @reset="reset(['color'])"
        />
      </span>
      <div
        class="flex items-center gap-1.5"
        role="radiogroup"
        :aria-label="t(`${K}.tuner.role`)"
        data-dms-tuner-role
        @keydown="moveRadio"
      >
        <UTooltip
          v-for="(value, index) in roles"
          :key="value"
          :content="{ 'data-dms-chrome': '' }"
          :text="t(`${K}.value_${value}`)"
        >
          <UButton
            color="neutral"
            variant="ghost"
            role="radio"
            class="rounded-pill size-6 p-0 ring-offset-2 ring-offset-(--ui-bg)"
            :class="value === role ? 'ring-2 ring-(--ui-text-highlighted)' : ''"
            :style="{ background: projectRoleColour(value) }"
            :aria-checked="value === role"
            :tabindex="radioTabindex(index, roleIndex)"
            :aria-label="t(`${K}.value_${value}`)"
            :data-dms-tuner-role-value="value"
            @click="pickRole(value)"
          />
        </UTooltip>
      </div>
    </div>
  </div>
</template>
