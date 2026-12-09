<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import {
  type CompiledValues,
  DESIGN_SCHEMES,
  type DesignScheme,
  PALETTE_STEPS,
} from "../../../utils/designSystem";
import { type DesignChange, patchOf } from "../../../utils/designSystemEdits";

/**
 * A theme from one colour, shown before it is written: the colours it
 * changes, primary and secondary, each before and after in light or dark,
 * from the compile of the change over the design. Apply writes it as one
 * entry of the design history; Cancel writes nothing.
 */
const props = defineProps<{
  design: DesignSystem;
  hex: string;
  /** The canvas's scheme, which the dialog opens on. */
  scheme: DesignScheme;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { snapshot } = props.design;
const change = shallowRef<DesignChange>();
const after = shallowRef<CompiledValues>();
const status = ref<"reading" | "ready" | "failed">("reading");
const shown = ref<DesignScheme>(props.scheme);

const ROLES = ["primary", "secondary"] as const;

onMounted(async () => {
  const made = await props.design.seedChange(props.hex);
  const values = made && (await props.design.compile(patchOf(made)));
  change.value = made;
  after.value = values;
  status.value = values ? "ready" : "failed";
});

const schemeModel = computed({
  get: () => shown.value,
  set: (value: string | number | undefined) =>
    (shown.value = value === "dark" ? "dark" : "light"),
});
const schemes = computed(() =>
  DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`${K}.scheme_${value}`),
  })),
);

/** Each role the seed changes: its main colour and its eleven steps, before and after, in the scheme shown. */
const rows = computed(() => {
  const before = snapshot.value?.values[shown.value] ?? {};
  const made = after.value?.[shown.value] ?? {};
  return ROLES.map((role) => {
    const names = [
      `--ui-${role}`,
      ...PALETTE_STEPS.map((step) => `--ui-color-${role}-${step}`),
    ];
    return {
      role,
      before: names.map((name) => before[name]),
      after: names.map((name) => made[name]),
    };
  });
});
/** The canvas and the inks of the scheme shown, which the preview draws its own labels with, not the editor's. */
const drawn = computed(() => {
  const values = snapshot.value?.values[shown.value];
  return {
    background: values?.["--ui-bg"],
    ink: values?.["--ui-text-highlighted"],
    muted: values?.["--ui-text-muted"],
  };
});

async function apply(): Promise<void> {
  const made = change.value;
  if (!made) return;
  emit("close");
  await props.design.apply(made);
}
</script>

<template>
  <UModal
    :open="true"
    :title="t(`${K}.seed_title`, { hex })"
    :description="t(`${K}.seed_description`)"
    :content="{ 'data-dms-chrome': '' }"
    @update:open="(open: boolean) => open || emit('close')"
  >
    <template #body>
      <div class="flex flex-col gap-4" data-dms-design-seed-modal>
        <DmsSegmentedControl
          v-model="schemeModel"
          :items="schemes"
          size="xs"
          class="self-end"
          :aria-label="t(`${K}.canvas_scheme`)"
          data-dms-design-seed-scheme
        />
        <p v-if="status === 'reading'" class="text-muted text-sm">
          {{ t(`${K}.seed_reading`) }}
        </p>
        <p
          v-else-if="status === 'failed'"
          class="text-error text-sm"
          role="alert"
        >
          {{ t(`${K}.seed_failed`, { hex }) }}
        </p>
        <div
          v-else
          class="ring-default flex flex-col gap-4 rounded-lg p-4 ring-1"
          :style="{ background: drawn.background }"
          :data-dms-design-seed-preview="shown"
        >
          <div
            v-for="row in rows"
            :key="row.role"
            class="flex flex-col gap-1.5"
            :data-dms-design-seed-row="row.role"
          >
            <p class="text-xs font-medium" :style="{ color: drawn.ink }">
              {{ t(`${K}.role_${row.role}`) }}
            </p>
            <div
              v-for="side in ['before', 'after'] as const"
              :key="side"
              class="flex items-center gap-2"
            >
              <span
                class="w-12 shrink-0 text-xs"
                :style="{ color: drawn.muted }"
              >
                {{ t(`${K}.seed_${side}`) }}
              </span>
              <span
                class="ring-default size-6 shrink-0 rounded-full ring-1"
                :style="{ background: row[side][0] }"
                :data-dms-design-seed-main="side"
              />
              <span
                class="ring-default flex flex-1 overflow-hidden rounded ring-1"
              >
                <span
                  v-for="(colour, index) in row[side].slice(1)"
                  :key="index"
                  class="h-6 flex-1"
                  :style="{ background: colour }"
                />
              </span>
            </div>
          </div>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          :label="t(`${K}.seed_cancel`)"
          data-dms-design-seed-cancel
          @click="emit('close')"
        />
        <UButton
          color="neutral"
          :label="t(`${K}.seed_confirm`)"
          :disabled="status !== 'ready' || !design.isEditable.value"
          data-dms-design-seed-confirm
          @click="apply"
        />
      </div>
    </template>
  </UModal>
</template>
