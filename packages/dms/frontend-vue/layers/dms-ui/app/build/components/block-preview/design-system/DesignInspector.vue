<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { DesignSystem } from "../../../composables/block-preview/useDesignSystem";
import type { DesignSystems } from "../../../composables/block-preview/useDesignSystems";
import { useDesignRoleColors } from "../../../composables/block-preview/useDesignRoleColors";
import {
  DESIGN_ROLES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";
import type { LogoTile } from "../../../utils/designLogos";
import { logoChange } from "../../../utils/designLogoUploads";
import type {
  DesignChange,
  DesignLogoSlot,
} from "../../../utils/designSystemEdits";
import {
  advancedTokens,
  brandName,
  defaultFontFamily,
  densityPercent,
  designPalettes,
  fontFamily,
  hasOwnFont,
  radiusPx,
} from "../../../utils/designSystemView";
import DesignWriteStatus from "./DesignWriteStatus.vue";
import MockupDrawerToggle from "../MockupDrawerToggle.vue";
import DesignAdvanced from "./DesignAdvanced.vue";
import DesignExportMenu from "./DesignExportMenu.vue";
import DesignFontSelect from "./DesignFontSelect.vue";
import DesignLogo from "./DesignLogo.vue";
import DesignRadiusDensity from "./DesignRadiusDensity.vue";
import DesignNeutral from "./DesignNeutral.vue";
import DesignPlatformConfirm from "./DesignPlatformConfirm.vue";
import DesignPresetConfirm from "./DesignPresetConfirm.vue";
import DesignRoleRow from "./DesignRoleRow.vue";
import DesignSeedApply from "./DesignSeedApply.vue";
import DesignSeedModal from "./DesignSeedModal.vue";
import DesignDraftChip from "./DesignDraftChip.vue";
import DesignStartList from "./start/DesignStartList.vue";
import type { DesignStart } from "../../../utils/designImport";

/**
 * The Design system inspector, at two levels. Simple opens on the logo, then
 * the seed colour, the roles, the neutral, the fonts, radius and density, and
 * the brand vision; Advanced lists every public variable. Each change is
 * written to `design/` at once: there is no Save. The header offers the
 * starting points, and a design system from a logo, and, on a design system
 * that keeps versions, opens its history. The footer says what was written
 * last, or why a write failed, and exports the design system. The header
 * names the system read with its version and a ★ badge when the dashboard
 * draws it: then it says every change is live, and a system that is not the
 * ★ can become it after a confirmation.
 */
const props = defineProps<{
  design: DesignSystem;
  systems: DesignSystems;
  /** Every tile of the logo section: the logo each draws, its own or the one it follows. */
  logos: readonly LogoTile[];
  /** Every variable the design draws in each scheme, which the logo tiles draw their background with. */
  canvasValues: DesignValues | undefined;
}>();
const scheme = defineModel<DesignScheme>("scheme", { required: true });
const emit = defineEmits<{
  start: [start: DesignStart];
  logo: [];
  history: [];
}>();
const isStartsOpen = ref(false);
const isPlatformAsked = ref(false);
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { snapshot, shown, status, isEditable } = props.design;
const level = ref<"simple" | "advanced">("simple");
const openRole = ref<DesignRole>();
const LABEL = "text-muted mb-1.5 text-xs font-medium";

const document = computed(() => snapshot.value?.document);
const system = props.systems.current;
const isLocked = computed(
  () => !isEditable.value || status.value === "writing",
);
const palettes = computed(() =>
  snapshot.value ? designPalettes(snapshot.value) : [],
);
const seedHex = ref<string>();
const colors = useDesignRoleColors(props.design);
const { pending } = colors;
const roles = DESIGN_ROLES.filter((role) => role !== "neutral");
const tokens = computed(() =>
  snapshot.value && shown.value
    ? advancedTokens(snapshot.value, shown.value)
    : [],
);
const vision = ref("");
watch(
  () => document.value?.vision,
  (text) => (vision.value = text ?? ""),
  { immediate: true },
);

const levelModel = computed({
  get: () => level.value,
  set: (value: string | number | undefined) =>
    (level.value = value === "advanced" ? "advanced" : "simple"),
});
const levels = computed(() =>
  (["simple", "advanced"] as const).map((value) => ({
    value,
    label: t(`${K}.level_${value}`),
  })),
);

function pickStart(start: DesignStart): void {
  isStartsOpen.value = false;
  emit("start", start);
}

function pickLogo(): void {
  isStartsOpen.value = false;
  emit("logo");
}

function setPlatform(): void {
  isPlatformAsked.value = false;
  if (system.value) void props.systems.setPlatform(system.value.name);
}

function apply(change: DesignChange): void {
  void props.design.apply(change);
}

async function setLogo(
  slot: DesignLogoSlot,
  mode: DesignScheme,
  file: File | null,
): Promise<void> {
  apply(await logoChange(slot, mode, file));
}

function commitVision(): void {
  const text = vision.value.trim();
  if (text === (document.value?.vision ?? "").trim()) return;
  apply({ kind: "vision", text: text === "" ? null : text });
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-dms-design-inspector>
    <header class="border-default flex flex-col gap-3 border-b px-4 py-3">
      <div class="flex items-center gap-2">
        <UIcon name="i-ph-palette" class="text-muted size-4" />
        <h2
          class="text-highlighted min-w-0 flex-1 truncate text-sm font-semibold"
          data-dms-design-system-name
        >
          {{ system?.name ?? brandName(document) ?? t(`${K}.name`) }}
        </h2>
        <span
          v-if="system"
          class="text-muted font-mono text-xs"
          data-dms-design-system-version
        >
          v{{ system.seq }}
        </span>
        <UBadge
          v-if="system?.platform"
          size="sm"
          color="neutral"
          variant="soft"
          data-dms-design-system-platform
        >
          ★ {{ t(`${K}.platform`) }}
        </UBadge>
        <UPopover
          v-model:open="isStartsOpen"
          :content="{ side: 'bottom', align: 'end', 'data-dms-chrome': '' }"
          :ui="{ content: 'rounded-lg' }"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            class="rounded-md"
            icon="i-ph-swap"
            :disabled="isLocked"
            :aria-label="t(`${K}.starts_title`)"
            data-dms-design-starts-open
          />
          <template #content>
            <div class="w-80 p-1.5">
              <p class="text-muted px-2 pt-1 pb-1.5 text-xs font-medium">
                {{ t(`${K}.starts_title`) }}
              </p>
              <DesignStartList @logo="pickLogo" @pick="pickStart" />
            </div>
          </template>
        </UPopover>
        <MockupDrawerToggle :label="t(`${K}.inspector_close`)" />
      </div>
      <div
        v-if="system?.platform"
        class="border-default bg-elevated text-default rounded-md border px-3 py-2 text-xs"
        role="note"
        data-dms-design-live
      >
        {{ t(`${K}.live_notice`) }}
      </div>
      <div v-if="system" class="flex flex-wrap items-center gap-2">
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          class="rounded-md"
          icon="i-ph-clock-counter-clockwise"
          :label="t(`${K}.history`)"
          data-dms-design-history-open
          @click="emit('history')"
        />
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          class="rounded-md"
          icon="i-ph-copy"
          :disabled="systems.isBusy.value"
          :label="t(`${K}.duplicate`)"
          data-dms-design-duplicate
          @click="systems.duplicate()"
        />
        <UButton
          v-if="!system.platform"
          size="xs"
          color="neutral"
          variant="outline"
          class="rounded-md"
          icon="i-ph-star"
          :disabled="systems.isBusy.value"
          :label="t(`${K}.set_platform`)"
          data-dms-design-set-platform
          @click="isPlatformAsked = true"
        />
      </div>
      <DesignPlatformConfirm
        v-if="isPlatformAsked && system"
        :name="system.name"
        @confirm="setPlatform"
        @cancel="isPlatformAsked = false"
      />
      <div v-if="design.draftState.value" class="flex">
        <DesignDraftChip :design="design" :is-locked="isLocked" />
      </div>
      <DmsSegmentedControl
        v-model="levelModel"
        :items="levels"
        size="sm"
        block
        :aria-label="t(`${K}.level`)"
        data-dms-design-level
      />
    </header>
    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <DesignAdvanced
        v-if="level === 'advanced'"
        :tokens="tokens"
        :scheme="scheme"
        :disabled="isLocked"
        @change="apply"
      />
      <div v-else-if="shown" class="flex flex-col gap-5">
        <DesignLogo
          :tiles="logos"
          :values="canvasValues ?? shown"
          :disabled="isLocked"
          @set="setLogo"
        />
        <section>
          <h3 :class="LABEL">{{ t(`${K}.seed`) }}</h3>
          <DesignSeedApply
            :design="design"
            :disabled="isLocked"
            @apply="seedHex = $event"
          />
          <p class="text-dimmed mt-1.5 text-xs">{{ t(`${K}.seed_hint`) }}</p>
          <DesignSeedModal
            v-if="seedHex"
            :design="design"
            :hex="seedHex"
            :scheme="scheme"
            @close="seedHex = undefined"
          />
        </section>
        <section data-dms-design-roles>
          <h3 :class="LABEL">{{ t(`${K}.roles`) }}</h3>
          <div class="-mx-2 flex flex-col gap-0.5">
            <DesignRoleRow
              v-for="role in roles"
              :key="role"
              :role="role"
              :palette="snapshot?.colors[role]"
              :palettes="palettes"
              :color="colors.color(role)"
              :shades="colors.shades(role)"
              :edited="colors.edited(role)"
              :disabled="isLocked"
              :open="openRole === role"
              @update:open="openRole = $event ? role : undefined"
              @pick="colors.pick({ kind: 'role', role, palette: $event })"
              @color="design.applyRoleColor(role, $event)"
              @shade="(step, hex) => colors.setShade(role, step, hex)"
              @reset="colors.reset(role)"
            />
          </div>
        </section>
        <DesignNeutral
          :design="design"
          :colors="colors"
          :palettes="palettes"
          :disabled="isLocked"
        />
        <DesignPresetConfirm
          v-if="pending"
          :change="pending"
          @confirm="colors.confirm"
          @cancel="colors.cancel"
        />
        <section class="flex flex-col gap-1.5" data-dms-design-fonts>
          <h3 :class="LABEL">{{ t(`${K}.fonts`) }}</h3>
          <DesignFontSelect
            v-for="font in ['sans', 'heading', 'mono'] as const"
            :key="font"
            :font="font"
            :family="fontFamily(shown, font)"
            :default-family="defaultFontFamily(font, shown)"
            :is-own="hasOwnFont(document, font)"
            :hosted-fonts="snapshot?.hostedFonts ?? []"
            :disabled="isLocked"
            @pick="apply({ kind: 'font', slot: font, stack: $event })"
          />
        </section>
        <DesignRadiusDensity
          :radius-px="radiusPx(document)"
          :density-percent="densityPercent(document)"
          :disabled="isLocked"
          @preview="design.preview([$event])"
          @commit="apply"
        />
        <section data-dms-design-vision-field>
          <h3 :class="LABEL">{{ t(`${K}.vision`) }}</h3>
          <UTextarea
            v-model="vision"
            :rows="3"
            autoresize
            class="w-full"
            :disabled="isLocked"
            :placeholder="t(`${K}.vision_placeholder`)"
            @blur="commitVision"
          />
        </section>
      </div>
    </div>
    <footer class="border-default flex items-center gap-2 border-t px-4 py-2.5">
      <DesignWriteStatus :design="design" />
      <DesignExportMenu :design="design" />
    </footer>
  </div>
</template>
