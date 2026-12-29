<script setup lang="ts">
import { ref } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignSystems } from "../../../composables/block-preview/useDesignSystems";
import type { DesignStart } from "../../../utils/designImport";
import type { DesignDeleteStep } from "../../../utils/designSystemView";
import DesignDeleteConfirm from "./DesignDeleteConfirm.vue";
import DesignMenuRow from "./DesignMenuRow.vue";
import DesignPlatformConfirm from "./DesignPlatformConfirm.vue";
import DesignSystemSelect from "./DesignSystemSelect.vue";
import DesignStartList from "./start/DesignStartList.vue";

/**
 * The top row of the Design system's settings: a select of the project's
 * design systems, which shows the one read with its colour, version and a ★
 * when the dashboard draws it, and a "…" menu. On a design system that keeps
 * versions, the menu opens or hides its history and duplicates it; when it
 * is not the ★, it makes it the platform's after a confirmation, and deletes
 * it after one, or refuses with the other mockups that use it; then it
 * offers the starting points, and a design system from a logo. The
 * confirmations show under the row.
 */
const props = defineProps<{
  design: DesignSystem;
  systems: DesignSystems;
  /** Whether the design system's history is open, which the menu's entry then hides. */
  isHistoryOpen?: boolean;
  /** Whether the starting points are off: the system cannot be written now. */
  disabled: boolean;
}>();
const emit = defineEmits<{
  start: [start: DesignStart];
  logo: [];
  history: [];
}>();
const isMenuOpen = ref(false);
const isPlatformAsked = ref(false);
const deleting = ref<DesignDeleteStep>();
const { t } = useI18n();
const K = "dms.mockup.design_system";
const system = props.systems.current;

function pickStart(start: DesignStart): void {
  isMenuOpen.value = false;
  emit("start", start);
}

function pickLogo(): void {
  isMenuOpen.value = false;
  emit("logo");
}

function openHistory(): void {
  isMenuOpen.value = false;
  emit("history");
}

function duplicate(): void {
  isMenuOpen.value = false;
  void props.systems.duplicate();
}

function askPlatform(): void {
  isMenuOpen.value = false;
  isPlatformAsked.value = true;
}

function setPlatform(): void {
  isPlatformAsked.value = false;
  if (system.value) void props.systems.setPlatform(system.value.name);
}

async function askDelete(): Promise<void> {
  isMenuOpen.value = false;
  const name = system.value?.name;
  if (name === undefined) return;
  const uses = await props.systems.uses(name);
  if (!uses) return;
  deleting.value =
    uses.mockups.length > 0
      ? { kind: "refused", name, mockups: uses.mockups }
      : { kind: "confirm", name, versions: uses.versions };
}

async function deleteSystem(): Promise<void> {
  const step = deleting.value;
  if (step?.kind !== "confirm") return;
  deleting.value = undefined;
  const removal = await props.systems.remove(step.name);
  if (removal.kind === "blocked") {
    deleting.value = {
      kind: "refused",
      name: step.name,
      mockups: removal.mockups,
    };
  }
}
</script>

<template>
  <div class="flex items-center gap-2">
    <DesignSystemSelect :design="design" :systems="systems" />
    <UPopover
      v-model:open="isMenuOpen"
      :content="{ side: 'bottom', align: 'end', 'data-dms-chrome': '' }"
      :ui="{ content: 'rounded-lg' }"
    >
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        class="shrink-0 rounded-md"
        icon="i-ph-dots-three-bold"
        :aria-label="t(`${K}.menu`)"
        data-dms-design-menu-open
      />
      <template #content>
        <div class="w-80 p-1.5" data-dms-design-menu>
          <template v-if="system">
            <ul class="flex flex-col gap-0.5">
              <li>
                <DesignMenuRow
                  icon="i-ph-clock-counter-clockwise"
                  :label="
                    isHistoryOpen
                      ? t('dms.mockup.history_hide')
                      : t(`${K}.history`)
                  "
                  data-dms-design-history-open
                  @click="openHistory"
                />
              </li>
              <li>
                <DesignMenuRow
                  icon="i-ph-copy"
                  :label="t(`${K}.duplicate`)"
                  :disabled="systems.isBusy.value"
                  data-dms-design-duplicate
                  @click="duplicate"
                />
              </li>
              <li v-if="!system.platform">
                <DesignMenuRow
                  icon="i-ph-star"
                  :label="t(`${K}.set_platform`)"
                  :disabled="systems.isBusy.value"
                  data-dms-design-set-platform
                  @click="askPlatform"
                />
              </li>
              <li v-if="!system.platform && system.name !== 'default'">
                <DesignMenuRow
                  icon="i-ph-trash"
                  :label="t(`${K}.delete`)"
                  :disabled="systems.isBusy.value"
                  data-dms-design-delete
                  @click="askDelete"
                />
              </li>
            </ul>
            <div
              class="bg-accented my-1.5 h-px"
              role="separator"
              data-dms-design-menu-separator
            />
          </template>
          <p class="text-muted px-2 pt-1 pb-1.5 text-xs font-medium">
            {{ t(`${K}.starts_title`) }}
          </p>
          <DesignStartList
            :disabled="disabled"
            @logo="pickLogo"
            @pick="pickStart"
          />
        </div>
      </template>
    </UPopover>
  </div>
  <DesignPlatformConfirm
    v-if="isPlatformAsked && system"
    :name="system.name"
    @confirm="setPlatform"
    @cancel="isPlatformAsked = false"
  />
  <DesignDeleteConfirm
    v-if="deleting"
    :step="deleting"
    @confirm="deleteSystem"
    @cancel="deleting = undefined"
  />
</template>
