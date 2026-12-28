<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import type {
  ComponentsDesign,
  TunerWriter,
} from "../../../../composables/block-preview/useComponentsDesign";
import { settingsOf } from "../../../../utils/designComponents";
import {
  effectiveSetting,
  widerSource,
  type TunerKey,
  type TunerLevel,
  type TunerRung,
  type TunerTarget,
} from "../../../../utils/designTuner";
import {
  measureSteps,
  nearestIndex,
  pixels,
  readMetrics,
  showsNoLabel,
  tunedPart,
  TUNER_METRIC_KEYS,
  type TunerMetrics,
} from "../../../../utils/tunerMeasure";
import TunerChanged from "./TunerChanged.vue";
import TunerInherited from "./TunerInherited.vue";
import TunerPad from "./TunerPad.vue";
import TunerStep from "./TunerStep.vue";

/**
 * The shape of the selected scope: the spacing pad (inline across, block
 * up), the text size and the corner radius, each on its closed scale and
 * only those the atom takes (a card takes its corner alone). A
 * control with no value of the design system sits on the step nearest what
 * the instance draws; the readouts are what it draws now. A control the
 * design system sets at this reach carries a changed mark that resets it,
 * and the section a Reset of every control it sets. A control whose value is
 * set at a wider reach says where, as a way to go there, with no mark.
 */
const props = defineProps<{
  tuning: ComponentsDesign;
  target: TunerTarget;
  /** The `components.json` scope a change writes under. */
  scope: string;
  /** The instance the Tuner was opened on, measured for the readouts. */
  element: () => HTMLElement | undefined;
  writer: TunerWriter;
  /** The reach "Apply to" is on, and every reach it offers, to name where an inherited value is set. */
  level?: TunerLevel;
  rungs?: readonly TunerRung[];
}>();
const emit = defineEmits<{ reach: [level: TunerLevel] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.tuner";
type MetricKey = keyof TunerMetrics;

const steps = computed(() => {
  const settings = props.tuning.catalog(props.target.atom).settings;
  const of = (key: MetricKey): readonly string[] => settings?.[key] ?? [];
  return {
    padX: of("padX"),
    padY: of("padY"),
    text: of("text"),
    radius: of("radius"),
  };
});
const offers = computed(() => ({
  spacing: steps.value.padX.length > 0 && steps.value.padY.length > 0,
  text: steps.value.text.length > 0,
  radius: steps.value.radius.length > 0,
}));
const measured = ref<TunerMetrics>({ padX: 0, padY: 0, text: 0, radius: 0 });
const scales = ref<Record<MetricKey, number[]>>({
  padX: [],
  padY: [],
  text: [],
  radius: [],
});
const isIconOnly = ref(false);
const picked = ref<Partial<Record<MetricKey, number>>>({});

function own(key: TunerKey): string | undefined {
  const components = props.tuning.settings.value ?? {};
  return effectiveSetting(components, props.target, key)?.value;
}

function index(key: MetricKey): number {
  const chosen = picked.value[key];
  if (chosen !== undefined) return chosen;
  const value = own(key);
  if (value !== undefined) return Math.max(0, steps.value[key].indexOf(value));
  return nearestIndex(scales.value[key], measured.value[key]);
}

function part(): HTMLElement | undefined {
  const instance = props.element();
  return instance?.isConnected ? tunedPart(instance) : undefined;
}

function readNow(): void {
  const element = part();
  if (element) measured.value = readMetrics(element);
}

function measure(): void {
  const element = part();
  if (!element) return;
  isIconOnly.value = showsNoLabel(element);
  measured.value = readMetrics(element);
  scales.value = {
    padX: measureSteps(element, "padX", steps.value.padX),
    padY: measureSteps(element, "padY", steps.value.padY),
    text: measureSteps(element, "text", steps.value.text),
    radius: measureSteps(element, "radius", steps.value.radius),
  };
}

function set(key: MetricKey, at: number): void {
  const value = steps.value[key][at];
  if (value === undefined) return;
  picked.value = { ...picked.value, [key]: at };
  props.writer.set({ atom: props.target.atom, scope: props.scope, key, value });
}

function moveTo(x: number, y: number): void {
  if (x !== index("padX")) set("padX", x);
  if (y !== index("padY")) set("padY", y);
}

const isSet = (key: MetricKey): boolean => {
  const atom = settingsOf(props.tuning.settings.value, props.target.atom);
  const scoped =
    atom !== undefined && Object.hasOwn(atom, props.scope)
      ? atom[props.scope]
      : undefined;
  return (
    scoped !== undefined &&
    Object.hasOwn(scoped, key) &&
    scoped[key] !== undefined
  );
};
const hasOwn = computed(() => TUNER_METRIC_KEYS.some(isSet));

function inheritedFrom(keys: readonly MetricKey[]): TunerRung | undefined {
  const { level, rungs = [] } = props;
  const components = props.tuning.settings.value ?? {};
  if (!level) return undefined;
  for (const key of keys) {
    const wider = widerSource(components, props.target, key, level);
    const rung = rungs.find((entry) => entry.id === wider);
    if (rung) return rung;
  }
  return undefined;
}
const inherited = computed(() => ({
  spacing: inheritedFrom(["padX", "padY"]),
  text: inheritedFrom(["text"]),
  radius: inheritedFrom(["radius"]),
}));

function reset(keys: readonly MetricKey[] = TUNER_METRIC_KEYS): void {
  const next = { ...picked.value };
  for (const key of keys) next[key] = undefined;
  picked.value = next;
  const { atom } = props.target;
  const settings = keys
    .filter(isSet)
    .map((key) => ({ atom, scope: props.scope, key, value: null }));
  props.tuning.write(settings).catch(() => undefined);
}
const size = (value: number): string =>
  pixels(value) ?? t("dms.mockup.design_system.value_pill");
const readout = computed(() =>
  t(`${K}.spacing_readout`, {
    inline: size(measured.value.padX),
    block: size(measured.value.padY),
  }),
);

let poll: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  measure();
  poll = setInterval(readNow, 250);
});
onBeforeUnmount(() => clearInterval(poll));
watch(
  [() => props.scope, () => props.target.atom, () => props.target.variant],
  () => {
    picked.value = {};
    measure();
  },
);
watch(props.tuning.revision, () => {
  const pending: Partial<Record<MetricKey, number>> = {};
  for (const key of TUNER_METRIC_KEYS) {
    const at = picked.value[key];
    if (at !== undefined && steps.value[key][at] !== own(key))
      pending[key] = at;
  }
  picked.value = pending;
  measure();
});
</script>

<template>
  <div class="flex flex-col gap-2" data-dms-tuner-sizing>
    <div class="flex h-6 items-center justify-between">
      <h3 class="text-highlighted text-xs font-semibold">
        {{ t(`${K}.shape`) }}
      </h3>
      <UButton
        v-if="hasOwn"
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-arrow-counter-clockwise"
        :label="t(`${K}.reset_section`)"
        data-dms-tuner-reset
        @click="reset()"
      />
    </div>
    <template v-if="offers.spacing">
      <div class="flex items-center justify-between gap-2 text-xs">
        <span class="text-muted inline-flex items-center gap-1 font-medium">
          {{ t(`${K}.spacing`) }}
          <TunerChanged
            v-if="isSet('padX') || isSet('padY')"
            :label="t(`${K}.spacing`)"
            @reset="reset(['padX', 'padY'])"
          />
        </span>
        <span
          class="text-dimmed font-label tabular-nums"
          data-dms-tuner-spacing
        >
          {{ readout }}
        </span>
      </div>
      <TunerInherited
        v-if="inherited.spacing"
        :reach="inherited.spacing.short"
        @jump="inherited.spacing && emit('reach', inherited.spacing.id)"
      />
      <p
        v-if="isIconOnly"
        class="text-dimmed text-2xs"
        data-dms-tuner-icon-only
      >
        {{ t(`${K}.icon_only`) }}
      </p>
      <TunerPad
        :columns="steps.padX.length"
        :rows="steps.padY.length"
        :x="index('padX')"
        :y="index('padY')"
        :label="readout"
        @start="writer.begin"
        @end="writer.end"
        @change="moveTo"
      />
    </template>
    <template v-if="offers.text">
      <TunerStep
        :label="t(`${K}.text`)"
        :count="steps.text.length"
        :index="index('text')"
        :readout="size(measured.text)"
        :is-set="isSet('text')"
        data-dms-tuner-text
        @start="writer.begin"
        @end="writer.end"
        @change="set('text', $event)"
        @reset="reset(['text'])"
      />
      <TunerInherited
        v-if="inherited.text"
        :reach="inherited.text.short"
        @jump="inherited.text && emit('reach', inherited.text.id)"
      />
    </template>
    <template v-if="offers.radius">
      <TunerStep
        :label="t(`${K}.radius`)"
        :count="steps.radius.length"
        :index="index('radius')"
        :readout="size(measured.radius)"
        :is-set="isSet('radius')"
        data-dms-tuner-radius
        @start="writer.begin"
        @end="writer.end"
        @change="set('radius', $event)"
        @reset="reset(['radius'])"
      />
      <TunerInherited
        v-if="inherited.radius"
        :reach="inherited.radius.short"
        @jump="inherited.radius && emit('reach', inherited.radius.id)"
      />
    </template>
  </div>
</template>
