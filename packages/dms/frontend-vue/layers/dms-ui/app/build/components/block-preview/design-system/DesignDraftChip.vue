<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import {
  type DraftSetting,
  settingId,
  settingOf,
} from "../../../utils/designDraftSettings";
import {
  settingName,
  settingText,
} from "../../../utils/designDraftSettingText";
import type {
  DesignOverlap,
  DesignOverlapChoices,
} from "../../../utils/designSystem";
import { designPalettes } from "../../../utils/designSystemView";
import DesignDraftSetting from "./DesignDraftSetting.vue";

/**
 * Where the changes of the Design system and Components modes go: the
 * mockup's draft, "Draft · N changes", N the settings it changes, which the
 * dashboard does not draw until it is applied to `design/`. Its popover
 * lists each setting with its value before and after, the values it writes
 * on demand and the overlaps among them, each with a side to keep, and
 * applies the draft or discards it.
 */
const props = defineProps<{ design: DesignSystem; isLocked: boolean }>();
const { t } = useI18n();
const K = "dms.mockup.design_system.draft";

const { draftState, draftSettings, status, snapshot } = props.design;
const isOpen = ref(false);
const isDiscarding = ref(false);
const choices = ref<DesignOverlapChoices>({});

const changes = computed(() => draftSettings.value.length);
const overlaps = computed(() => draftState.value?.overlaps ?? []);
const isChosen = computed(() =>
  overlaps.value.every(({ pointer }) => choices.value[pointer] !== undefined),
);
const label = computed(() =>
  t(`${K}.changes`, { count: changes.value }, changes.value),
);
const swatches = computed(
  () =>
    new Map(
      (snapshot.value ? designPalettes(snapshot.value) : []).map(
        ({ name, steps }) => [name, steps["500"]],
      ),
    ),
);
const swatchOf = (palette: string) => swatches.value.get(palette);

interface Row {
  setting: DraftSetting;
  overlaps: DesignOverlap[];
}

/** Each setting the draft changes, with the overlaps among its values; an overlap of a setting the draft no longer changes gets a row of its own. */
const rows = computed(() => {
  const byId = new Map<string, Row>(
    draftSettings.value.map((setting) => [
      setting.id,
      { setting, overlaps: [] },
    ]),
  );
  for (const overlap of overlaps.value) {
    const key = settingOf(overlap.pointer, snapshot.value?.document);
    const id = settingId(key);
    const row = byId.get(id) ?? {
      setting: { id, key, pointers: [] },
      overlaps: [],
    };
    row.overlaps.push(overlap);
    byId.set(id, row);
  }
  return [...byId.values()];
});

const textOf = (setting: DraftSetting, side: "project" | "draft") =>
  settingText(
    setting.key,
    side === "project"
      ? snapshot.value?.projectDocument
      : snapshot.value?.document,
    t,
    swatchOf,
  );

watch(isOpen, () => {
  isDiscarding.value = false;
  choices.value = {};
});

function choose(pointer: string, side: "project" | "draft"): void {
  choices.value = { ...choices.value, [pointer]: side };
}

async function apply(): Promise<void> {
  const keep = overlaps.value.length > 0 ? choices.value : undefined;
  await props.design.applyDraft(keep);
  if (!draftState.value) isOpen.value = false;
}

async function discard(): Promise<void> {
  if (!isDiscarding.value) {
    isDiscarding.value = true;
    return;
  }
  await props.design.discardDraft();
  isOpen.value = false;
}
</script>

<template>
  <UPopover
    v-model:open="isOpen"
    :content="{ side: 'bottom', align: 'end', 'data-dms-chrome': '' }"
    :ui="{ content: 'rounded-lg' }"
  >
    <UButton
      size="xs"
      class="rounded-md"
      color="neutral"
      :variant="changes > 0 ? 'soft' : 'ghost'"
      :icon="overlaps.length > 0 ? 'i-ph-warning' : 'i-ph-note-pencil'"
      :label="label"
      :aria-label="t(`${K}.title`)"
      data-dms-design-draft-chip
    />
    <template #content>
      <div class="flex w-96 flex-col gap-3 p-3" data-dms-design-draft-panel>
        <p class="text-highlighted text-sm font-medium">
          {{ t(`${K}.title`) }}
        </p>
        <p class="text-muted text-xs">
          {{ changes === 0 ? t(`${K}.empty_hint`) : t(`${K}.hint`) }}
        </p>
        <ul
          v-if="rows.length > 0"
          class="flex max-h-80 flex-col gap-2 overflow-auto"
          data-dms-design-draft-settings
        >
          <DesignDraftSetting
            v-for="row in rows"
            :key="row.setting.id"
            :setting="row.setting"
            :name="settingName(row.setting.key, t)"
            :before="textOf(row.setting, 'project')"
            :after="textOf(row.setting, 'draft')"
            :overlaps="row.overlaps"
            :choices="choices"
            :swatch-of="swatchOf"
            @choose="choose"
          />
        </ul>
        <div class="flex items-center justify-end gap-2">
          <UButton
            size="xs"
            class="rounded-md"
            color="neutral"
            variant="ghost"
            :label="
              isDiscarding ? t(`${K}.discard_confirm`) : t(`${K}.discard`)
            "
            :disabled="changes === 0 || isLocked || status === 'writing'"
            data-dms-design-draft-discard
            @click="discard"
          />
          <UButton
            size="xs"
            class="rounded-md"
            color="primary"
            :label="t(`${K}.apply`)"
            :disabled="
              changes === 0 || !isChosen || isLocked || status === 'writing'
            "
            data-dms-design-draft-apply
            @click="apply"
          />
        </div>
      </div>
    </template>
  </UPopover>
</template>
