<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignSystems } from "../../../composables/block-preview/useDesignSystems";
import { DESIGN_SCHEMES, type DesignScheme } from "../../../utils/designSystem";
import { brandName } from "../../../utils/designSystemView";
import MockupShortcutTip from "../MockupShortcutTip.vue";
import DesignSystemRows from "./DesignSystemRows.vue";

/**
 * The design system this mockup uses, as one chip of the floating toolbar:
 * "Aa" with a few swatches of its colours, its name, and ★ when the
 * dashboard draws it. Its popover picks the system for this mockup, makes a
 * new one, blank or from a logo, or a copy of this one, keeps the canvas's
 * light or dark, and leads to the Design system mode. Nothing is edited
 * here: the colours and the starting points are the Design system mode's.
 */
const props = defineProps<{
  design: DesignSystem;
  systems: DesignSystems;
  scheme: DesignScheme;
  /** The only color mode of the design system, which fixes the canvas in it: the scheme control is disabled and says why. */
  fixed?: DesignScheme;
}>();
const emit = defineEmits<{
  open: [];
  scheme: [scheme: DesignScheme];
  logo: [];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system";

const isOpen = ref(false);
const isNewOpen = ref(false);
const { snapshot, shown } = props.design;
const { current, isBusy } = props.systems;
const name = computed(
  () =>
    current.value?.name ??
    brandName(snapshot.value?.document) ??
    t(`${K}.name`),
);
const swatches = computed(() =>
  (["primary", "secondary", "neutral"] as const).map((role) => ({
    role,
    color: shown.value?.light[`--ui-color-${role}-500`],
  })),
);
const schemes = computed(() =>
  DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`${K}.scheme_${value}`),
  })),
);
const fixedReason = computed(() =>
  props.fixed === undefined
    ? undefined
    : t(`dms.mockup.canvas_fixed_${props.fixed}`),
);
const schemeModel = computed({
  get: () => props.scheme,
  set: (value: string | number | undefined) =>
    emit("scheme", value === "dark" ? "dark" : "light"),
});

watch(isOpen, (open) => {
  if (open) props.systems.load().catch(() => undefined);
  else isNewOpen.value = false;
});

function openDesign(): void {
  isOpen.value = false;
  emit("open");
}

async function createBlank(): Promise<void> {
  await props.systems.create();
  isOpen.value = false;
}

async function createFromLogo(): Promise<void> {
  const created = await props.systems.create();
  isOpen.value = false;
  if (created !== undefined) emit("logo");
}

async function duplicate(): Promise<void> {
  await props.systems.duplicate();
  isOpen.value = false;
}
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    :content="{
      side: 'top',
      align: 'center',
      sideOffset: 10,
      'data-dms-chrome': '',
    }"
  >
    <MockupShortcutTip :label="t(`${K}.chip_hint`, { name })">
      <UButton
        size="md"
        color="neutral"
        variant="ghost"
        trailing-icon="i-ph-caret-up"
        :loading="!snapshot"
        class="gap-1.5"
        :aria-label="t(`${K}.chip_hint`, { name })"
        data-dms-design-chip
      >
        <span class="font-serif text-base leading-none font-semibold">Aa</span>
        <span
          class="flex items-center -space-x-1"
          aria-hidden="true"
          data-dms-design-chip-swatches
        >
          <span
            v-for="swatch in swatches"
            :key="swatch.role"
            class="ring-default rounded-pill size-3 ring"
            :style="{ background: swatch.color }"
            :data-dms-design-chip-swatch="swatch.role"
          />
        </span>
        <span
          class="max-w-32 truncate text-sm font-medium"
          data-dms-design-chip-name
        >
          {{ name }}
        </span>
        <span
          v-if="current?.platform"
          class="text-warning"
          aria-hidden="true"
          data-dms-design-chip-star
        >
          ★
        </span>
      </UButton>
    </MockupShortcutTip>
    <template #content>
      <div class="flex w-80 flex-col gap-3 p-3" data-dms-design-chip-panel>
        <section class="flex flex-col gap-1">
          <h3 class="text-highlighted px-2 text-sm font-semibold">
            {{ t(`${K}.chip_title`) }}
          </h3>
          <DesignSystemRows :systems="systems" />
        </section>
        <section
          class="border-default border-t-thin flex flex-col gap-0.5 pt-2"
        >
          <DmsRowButton
            class="gap-2 rounded-md px-2 py-1.5"
            :disabled="isBusy"
            :aria-expanded="isNewOpen"
            data-dms-design-system-new
            @click="isNewOpen = !isNewOpen"
          >
            <UIcon name="i-ph-plus" class="text-muted size-4 shrink-0" />
            <span class="text-highlighted flex-1 text-sm font-medium">
              {{ t(`${K}.new_system`) }}
            </span>
            <UIcon
              :name="isNewOpen ? 'i-ph-caret-up' : 'i-ph-caret-down'"
              class="text-muted size-4 shrink-0"
            />
          </DmsRowButton>
          <div
            v-if="isNewOpen"
            class="flex flex-col gap-0.5 ps-6"
            data-dms-design-system-new-options
          >
            <DmsRowButton
              class="gap-2 rounded-md px-2 py-1.5"
              :disabled="isBusy"
              data-dms-design-system-new-blank
              @click="createBlank"
            >
              <UIcon name="i-ph-file" class="text-muted size-4 shrink-0" />
              <span class="text-highlighted text-sm">
                {{ t(`${K}.new_blank`) }}
              </span>
            </DmsRowButton>
            <DmsRowButton
              class="gap-2 rounded-md px-2 py-1.5"
              :disabled="isBusy"
              data-dms-design-system-new-logo
              @click="createFromLogo"
            >
              <UIcon name="i-ph-image" class="text-muted size-4 shrink-0" />
              <span class="text-highlighted text-sm">
                {{ t(`${K}.start_logo`) }}
              </span>
            </DmsRowButton>
          </div>
          <DmsRowButton
            class="gap-2 rounded-md px-2 py-1.5"
            :disabled="isBusy || !current"
            data-dms-design-system-duplicate
            @click="duplicate"
          >
            <UIcon name="i-ph-copy" class="text-muted size-4 shrink-0" />
            <span class="text-highlighted flex-1 text-sm font-medium">
              {{ t(`${K}.duplicate`) }}
            </span>
          </DmsRowButton>
        </section>
        <section
          class="border-default border-t-thin flex flex-col gap-1.5 pt-3"
        >
          <p class="text-muted text-xs font-medium">
            {{ t(`${K}.this_view`) }}
          </p>
          <DmsSegmentedControl
            v-model="schemeModel"
            :items="schemes"
            size="sm"
            block
            :disabled="fixed !== undefined"
            :aria-label="t(`${K}.canvas_scheme`)"
          />
          <p
            v-if="fixedReason"
            class="text-muted text-xs"
            data-dms-design-scheme-reason
          >
            {{ fixedReason }}
          </p>
        </section>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-ph-palette"
          block
          :label="t(`${K}.open`)"
          data-dms-design-open
          @click="openDesign"
        />
      </div>
    </template>
  </UPopover>
</template>
