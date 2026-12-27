<script setup lang="ts">
import { useKeyboardPlatform } from "../../../composables/global/keyboardPlatform";
import { useMockupShortcutKeys } from "../../composables/block-preview/useMockupShortcutKeys";
import { COMPONENTS_CANVAS_KEYS } from "../../utils/componentsCanvasWalk";
import { FOCUS_KEYS } from "../../utils/componentsFocus";
import {
  MOCKUP_SHORTCUT_GROUPS,
  shortcutsOf,
} from "../../utils/mockupShortcuts";

/**
 * The sheet of every shortcut of the viewer, grouped, read from the shortcuts
 * table the key handler and the tooltips read too, then the keys of the
 * Design system canvas and of its Focus, which they take themselves.
 */
const isOpen = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const { combosOf } = useMockupShortcutKeys();
const { keyLabel } = useKeyboardPlatform();

const groups = MOCKUP_SHORTCUT_GROUPS.map((group) => ({
  group,
  ids: shortcutsOf(group),
}));
const canvasGroups = [
  { group: "components_canvas", keys: COMPONENTS_CANVAS_KEYS },
  { group: "components_focus", keys: FOCUS_KEYS },
];
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :content="{ 'data-dms-chrome': '' }"
    :title="t('dms.mockup.shortcuts_title')"
    :description="t('dms.mockup.shortcuts_description')"
  >
    <template #body>
      <div class="space-y-5" data-dms-mockup-shortcuts>
        <section
          v-for="{ group, ids } in groups"
          :key="group"
          class="space-y-1.5"
          :data-dms-mockup-shortcut-group="group"
        >
          <h3
            class="text-dimmed text-2xs font-semibold tracking-wider uppercase"
          >
            {{ t(`dms.mockup.shortcut_group_${group}`) }}
          </h3>
          <dl class="divide-default divide-y-thin">
            <div
              v-for="id in ids"
              :key="id"
              class="flex items-center justify-between gap-4 py-1.5 text-sm"
              :data-dms-mockup-shortcut="id"
            >
              <dt class="text-default">{{ t(`dms.mockup.shortcut_${id}`) }}</dt>
              <dd class="flex shrink-0 items-center gap-1.5">
                <template
                  v-for="(keys, comboIndex) in combosOf(id)"
                  :key="comboIndex"
                >
                  <span v-if="comboIndex > 0" class="text-dimmed text-xs">
                    /
                  </span>
                  <span class="flex gap-1" data-dms-mockup-shortcut-keys>
                    <UKbd v-for="key in keys" :key="key" :value="key" />
                  </span>
                </template>
              </dd>
            </div>
          </dl>
        </section>
        <section
          v-for="{ group, keys } in canvasGroups"
          :key="group"
          class="space-y-1.5"
          :data-dms-components-keys="group"
        >
          <h3
            class="text-dimmed text-2xs font-semibold tracking-wider uppercase"
          >
            {{ t(`dms.mockup.shortcut_group_${group}`) }}
          </h3>
          <dl class="divide-default divide-y-thin">
            <div
              v-for="item in keys"
              :key="item.id"
              class="flex items-center justify-between gap-4 py-1.5 text-sm"
              :data-dms-components-key="item.id"
            >
              <dt class="text-default">
                {{ t(`dms.mockup.design_system.keys_${item.id}`) }}
              </dt>
              <dd class="flex shrink-0 gap-1">
                <UKbd
                  v-for="key in item.keys"
                  :key="key"
                  :value="keyLabel(key)"
                />
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </template>
  </UModal>
</template>
