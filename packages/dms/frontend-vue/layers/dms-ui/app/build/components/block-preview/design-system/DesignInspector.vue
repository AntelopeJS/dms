<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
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
import type { DesignSection } from "../../../utils/designSections";
import { shadowStyleOf } from "../../../utils/designComponents";
import { logoChange } from "../../../utils/designLogoUploads";
import type {
  DesignChange,
  DesignLogoSlot,
} from "../../../utils/designSystemEdits";
import {
  advancedTokens,
  defaultFontFamily,
  type DesignDeleteStep,
  densityPercent,
  designPalettes,
  fontFamily,
  hasOwnFont,
  radiusPx,
} from "../../../utils/designSystemView";
import DesignWriteStatus from "./DesignWriteStatus.vue";
import DesignAdvanced from "./DesignAdvanced.vue";
import DesignDeleteConfirm from "./DesignDeleteConfirm.vue";
import DesignExportMenu from "./DesignExportMenu.vue";
import DesignFontSelect from "./DesignFontSelect.vue";
import DesignLogo from "./DesignLogo.vue";
import DesignRadiusDensity from "./DesignRadiusDensity.vue";
import DesignShadow from "./DesignShadow.vue";
import DesignStyle from "./DesignStyle.vue";
import DesignNeutral from "./DesignNeutral.vue";
import DesignPlatformConfirm from "./DesignPlatformConfirm.vue";
import DesignPresetConfirm from "./DesignPresetConfirm.vue";
import DesignRoleRow from "./DesignRoleRow.vue";
import DesignSeedApply from "./DesignSeedApply.vue";
import DesignSeedModal from "./DesignSeedModal.vue";
import DesignSystemSelect from "./DesignSystemSelect.vue";
import DesignStartList from "./start/DesignStartList.vue";
import type { DesignStart } from "../../../utils/designImport";

/**
 * The Design system's settings, in the panel at the left of the Design system
 * tab, at two levels. Simple opens on the logo, then the seed colour, the
 * roles with the neutral last, the fonts, radius and density, the style
 * (a preset to start from, the active menu item, the sidebar's colours and
 * layout, the border width and the chart fill), and the brand vision; Advanced lists every public variable. Each change is written to the
 * system at once: there is no Save. The top row is a select of the project's
 * design systems, which shows the one read with its colour, version and a ★
 * when the dashboard draws it, and a "…" menu: on a design system that keeps
 * versions, it opens or hides its history and duplicates it; when it is not
 * the ★, it makes it the platform's after a confirmation, and deletes it
 * after one, or refuses with the other mockups that use it; then it offers
 * the starting points, and a design system from a logo. The footer says what
 * was written last, or why a write failed, and exports the design system. It
 * scrolls to a section of Simple when asked: Logos, Colours (from the seed
 * colour), Typography, Shape or Style; Advanced, which has none, gives way to Simple
 * for it. With no section it scrolls to the top.
 */
const props = defineProps<{
  design: DesignSystem;
  systems: DesignSystems;
  /** Every tile of the logo section: the logo each draws, its own or the one it follows. */
  logos: readonly LogoTile[];
  /** Every variable the design draws in each scheme, which the logo tiles draw their background with. */
  canvasValues: DesignValues | undefined;
  /** Whether the design system's history is open, which the menu's entry then hides. */
  isHistoryOpen?: boolean;
}>();
const scheme = defineModel<DesignScheme>("scheme", { required: true });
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

const root = useTemplateRef<HTMLElement>("root");
const scroller = useTemplateRef<HTMLElement>("scroller");

async function reveal(section?: DesignSection): Promise<void> {
  if (section && level.value !== "simple") {
    level.value = "simple";
    await nextTick();
  }
  const area = scroller.value;
  if (!area) return;
  const anchor =
    section &&
    root.value?.querySelector<HTMLElement>(
      `[data-dms-design-section="${section}"]`,
    );
  area.scrollTop += anchor
    ? anchor.getBoundingClientRect().top - area.getBoundingClientRect().top
    : -area.scrollTop;
}

defineExpose({
  /** Scrolls the settings to `section`, or to their top when none is given. */
  reveal,
});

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
  <div
    ref="root"
    class="flex min-h-0 flex-1 flex-col"
    data-dms-design-inspector
  >
    <header class="border-default border-b-thin flex flex-col gap-3 px-4 py-3">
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
                    <DmsRowButton
                      class="rounded-md px-2 py-1.5"
                      data-dms-design-history-open
                      @click="openHistory"
                    >
                      <UIcon
                        name="i-ph-clock-counter-clockwise"
                        class="text-muted size-4 shrink-0"
                      />
                      <span class="text-highlighted min-w-0 flex-1 text-sm">
                        {{
                          isHistoryOpen
                            ? t("dms.mockup.history_hide")
                            : t(`${K}.history`)
                        }}
                      </span>
                    </DmsRowButton>
                  </li>
                  <li>
                    <DmsRowButton
                      class="rounded-md px-2 py-1.5"
                      :disabled="systems.isBusy.value"
                      data-dms-design-duplicate
                      @click="duplicate"
                    >
                      <UIcon
                        name="i-ph-copy"
                        class="text-muted size-4 shrink-0"
                      />
                      <span class="text-highlighted min-w-0 flex-1 text-sm">
                        {{ t(`${K}.duplicate`) }}
                      </span>
                    </DmsRowButton>
                  </li>
                  <li v-if="!system.platform">
                    <DmsRowButton
                      class="rounded-md px-2 py-1.5"
                      :disabled="systems.isBusy.value"
                      data-dms-design-set-platform
                      @click="askPlatform"
                    >
                      <UIcon
                        name="i-ph-star"
                        class="text-muted size-4 shrink-0"
                      />
                      <span class="text-highlighted min-w-0 flex-1 text-sm">
                        {{ t(`${K}.set_platform`) }}
                      </span>
                    </DmsRowButton>
                  </li>
                  <li v-if="!system.platform && system.name !== 'default'">
                    <DmsRowButton
                      class="rounded-md px-2 py-1.5"
                      :disabled="systems.isBusy.value"
                      data-dms-design-delete
                      @click="askDelete"
                    >
                      <UIcon
                        name="i-ph-trash"
                        class="text-muted size-4 shrink-0"
                      />
                      <span class="text-highlighted min-w-0 flex-1 text-sm">
                        {{ t(`${K}.delete`) }}
                      </span>
                    </DmsRowButton>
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
                :disabled="isLocked"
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
      <DmsSegmentedControl
        v-model="levelModel"
        :items="levels"
        size="sm"
        block
        :aria-label="t(`${K}.level`)"
        data-dms-design-level
      />
    </header>
    <div
      ref="scroller"
      class="min-h-0 flex-1 overflow-y-auto px-4 py-4"
      data-dms-design-scroller
    >
      <DesignAdvanced
        v-if="level === 'advanced'"
        :tokens="tokens"
        :scheme="scheme"
        :disabled="isLocked"
        @change="apply"
      />
      <div v-else-if="shown" class="flex flex-col gap-5">
        <DesignLogo
          data-dms-design-section="logos"
          :tiles="logos"
          :values="canvasValues ?? shown"
          :disabled="isLocked"
          @set="setLogo"
        />
        <section data-dms-design-section="colours">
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
            <DesignNeutral
              :design="design"
              :colors="colors"
              :palettes="palettes"
              :disabled="isLocked"
              :open="openRole === 'neutral'"
              @update:open="openRole = $event ? 'neutral' : undefined"
            />
          </div>
        </section>
        <DesignPresetConfirm
          v-if="pending"
          :change="pending"
          @confirm="colors.confirm"
          @cancel="colors.cancel"
        />
        <section
          class="flex flex-col gap-1.5"
          data-dms-design-section="typography"
          data-dms-design-fonts
        >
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
          data-dms-design-section="shape"
          :radius-px="radiusPx(document)"
          :density-percent="densityPercent(document)"
          :disabled="isLocked"
          @preview="design.preview([$event])"
          @commit="apply"
        />
        <DesignShadow
          data-dms-design-shadows
          :current="shadowStyleOf(document)"
          :disabled="isLocked"
          @commit="apply"
        />
        <DesignStyle
          data-dms-design-section="style"
          :document="document"
          :disabled="isLocked"
          @start="pickStart"
          @change="apply"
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
    <footer
      class="border-default border-t-thin flex items-center gap-2 px-4 py-2.5"
    >
      <DesignWriteStatus :design="design" />
      <DesignExportMenu :design="design" />
    </footer>
  </div>
</template>
