<script setup lang="ts">
import { ref } from "vue";
import type { DraftSetting } from "../../../utils/designDraftSettings";
import type { SettingText } from "../../../utils/designDraftSettingText";
import { shownDesignValue } from "../../../utils/designOverlap";
import type {
  DesignJson,
  DesignOverlap,
  DesignOverlapChoices,
} from "../../../utils/designSystem";

/**
 * One setting a mockup's draft changes, as the inspector names it: its
 * value in `design/` and in the draft, the values it writes on demand, and
 * each value `design/` changed too, with the side the apply keeps.
 */
const props = defineProps<{
  setting: DraftSetting;
  name: string;
  before: SettingText;
  after: SettingText;
  overlaps: readonly DesignOverlap[];
  choices: DesignOverlapChoices;
  swatchOf: (palette: string) => string | undefined;
}>();
const emit = defineEmits<{
  choose: [pointer: string, side: "project" | "draft"];
}>();
const { t } = useI18n();
const K = "dms.mockup.design_system.draft";
const SIDES = ["base", "project", "draft"] as const;
const isOpen = ref(false);

/** A side of an overlap as a person reads it, "not set" where it sets nothing. */
function shown(pointer: string, value: DesignJson) {
  return (
    shownDesignValue(pointer, value, props.swatchOf) ?? {
      text: t(`${K}.unset`),
    }
  );
}
</script>

<template>
  <li
    class="border-default flex shrink-0 flex-col gap-1.5 rounded-md border p-2"
    :data-dms-design-draft-setting="setting.id"
  >
    <div class="flex items-center gap-2">
      <p class="text-highlighted min-w-0 flex-1 truncate text-xs font-medium">
        {{ name }}
      </p>
      <UButton
        size="xs"
        class="rounded-md"
        color="neutral"
        variant="ghost"
        :trailing-icon="isOpen ? 'i-ph-caret-up' : 'i-ph-caret-down'"
        :label="
          t(
            `${K}.values`,
            { count: setting.pointers.length },
            setting.pointers.length,
          )
        "
        :aria-expanded="isOpen"
        :aria-label="t(`${K}.values_title`)"
        data-dms-design-draft-setting-values
        @click="isOpen = !isOpen"
      />
    </div>
    <p
      v-if="setting.key.kind !== 'advanced'"
      class="text-muted flex min-w-0 items-center gap-1.5 text-xs"
      data-dms-design-draft-setting-change
    >
      <span
        v-if="before.swatch"
        class="border-default size-3 shrink-0 rounded-full border"
        :style="{ background: before.swatch }"
      />
      <span class="truncate" data-dms-design-draft-setting-before>
        {{ before.text }}
      </span>
      <span aria-hidden="true">→</span>
      <span
        v-if="after.swatch"
        class="border-default size-3 shrink-0 rounded-full border"
        :style="{ background: after.swatch }"
      />
      <span class="text-default truncate" data-dms-design-draft-setting-after>
        {{ after.text }}
      </span>
    </p>
    <ul
      v-if="isOpen"
      class="text-muted max-h-40 overflow-auto font-mono text-xs"
      data-dms-design-draft-setting-pointers
    >
      <li v-for="pointer in setting.pointers" :key="pointer" class="truncate">
        {{ pointer }}
      </li>
    </ul>
    <div
      v-for="overlap in overlaps"
      :key="overlap.pointer"
      class="bg-elevated flex flex-col gap-1.5 rounded-md p-2"
      :data-dms-design-draft-overlap="overlap.pointer"
    >
      <p class="text-default truncate font-mono text-xs">
        {{ overlap.pointer }}
      </p>
      <dl class="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs">
        <template v-for="side in SIDES" :key="side">
          <dt class="text-muted">{{ t(`${K}.overlap_${side}`) }}</dt>
          <dd
            class="text-default flex min-w-0 items-center gap-1.5"
            :data-dms-design-draft-value="side"
          >
            <span
              v-if="shown(overlap.pointer, overlap[side]).swatch"
              class="border-default size-3 shrink-0 rounded-full border"
              :style="{
                background: shown(overlap.pointer, overlap[side]).swatch,
              }"
            />
            <span class="truncate">
              {{ shown(overlap.pointer, overlap[side]).text }}
            </span>
          </dd>
        </template>
      </dl>
      <div class="flex gap-1.5">
        <UButton
          v-for="side in ['project', 'draft'] as const"
          :key="side"
          size="xs"
          class="rounded-md"
          color="neutral"
          :variant="choices[overlap.pointer] === side ? 'solid' : 'outline'"
          :label="
            t(side === 'project' ? `${K}.keep_project` : `${K}.take_draft`)
          "
          :data-dms-design-draft-keep="side"
          @click="emit('choose', overlap.pointer, side)"
        />
      </div>
    </div>
  </li>
</template>
