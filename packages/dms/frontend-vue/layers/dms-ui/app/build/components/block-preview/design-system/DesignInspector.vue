<script setup lang="ts">
import { computed, ref, watch } from "vue";
import DmsSegmentedControl from "../../../../components/segmented/SegmentedControl.vue";
import {
  logoUpload,
  type DesignSystem,
} from "../../../composables/block-preview/useDesignSystem";
import {
  DESIGN_ROLES,
  DESIGN_SCHEMES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
} from "../../../utils/designSystem";
import type { DesignChange } from "../../../utils/designSystemEdits";
import {
  advancedTokens,
  brandName,
  densityChoice,
  designPalettes,
  fontFamily,
  hasOwnFont,
  neutralPalettes,
  ownLogo,
  radiusChoice,
} from "../../../utils/designSystemView";
import DesignAdvanced from "./DesignAdvanced.vue";
import DesignFontSelect from "./DesignFontSelect.vue";
import DesignLogo from "./DesignLogo.vue";
import DesignRadiusDensity from "./DesignRadiusDensity.vue";
import DesignRoleRow from "./DesignRoleRow.vue";
import DesignSeedField from "./DesignSeedField.vue";
import DesignStartList from "./start/DesignStartList.vue";
import type { DesignStart } from "../../../utils/designImport";

/**
 * The Design system inspector, at two levels. Simple opens on the logo, then
 * the canvas's scheme, the seed colour, the roles, the neutral, the fonts,
 * radius and density, and the brand vision; Advanced lists every public
 * variable. Each change is written to `design/` at once: there is no Save.
 * The header offers the starting points. The footer says what was written
 * last, or why a write failed.
 */
const props = defineProps<{
  design: DesignSystem;
  /** The logo the dashboard draws in each scheme. */
  logos: Partial<Record<DesignScheme, string>>;
  /** Every variable the design draws in each scheme, which the logo slots draw their background with. */
  canvasValues: DesignValues | undefined;
}>();
const scheme = defineModel<DesignScheme>("scheme", { required: true });
const emit = defineEmits<{ start: [start: DesignStart] }>();
const isStartsOpen = ref(false);
const { t } = useI18n();
const K = "dms.mockup.design_system";

const { snapshot, shown, status, problem, last, isEditable } = props.design;
const level = ref<"simple" | "advanced">("simple");
const openRole = ref<DesignRole>();
const LABEL = "text-muted mb-1.5 text-xs font-medium";

const document = computed(() => snapshot.value?.document);
const isLocked = computed(
  () => !isEditable.value || status.value === "writing",
);
const palettes = computed(() =>
  snapshot.value ? designPalettes(snapshot.value) : [],
);
const neutrals = computed(() => neutralPalettes(palettes.value));
const roles = DESIGN_ROLES.filter((role) => role !== "neutral");
const tokens = computed(() =>
  snapshot.value && shown.value
    ? advancedTokens(snapshot.value, shown.value)
    : [],
);
const own = computed(() => ({
  light: ownLogo(document.value, "light") !== undefined,
  dark: ownLogo(document.value, "dark") !== undefined,
}));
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
const schemeModel = computed({
  get: () => scheme.value,
  set: (value: string | number | undefined) =>
    (scheme.value = value === "dark" ? "dark" : "light"),
});
const levels = computed(() =>
  (["simple", "advanced"] as const).map((value) => ({
    value,
    label: t(`${K}.level_${value}`),
  })),
);
const schemes = computed(() =>
  DESIGN_SCHEMES.map((value) => ({
    value,
    icon: value === "dark" ? "i-ph-moon" : "i-ph-sun",
    label: t(`${K}.scheme_${value}`),
  })),
);
const statusText = computed(() => {
  if (status.value === "failed")
    return t(`${K}.write_failed`, { error: problem.value ?? "" });
  if (status.value === "writing") return t(`${K}.writing`);
  if (!isEditable.value)
    return t(`${K}.not_editable`, { reason: snapshot.value?.reason ?? "" });
  if (!last.value) return t(`${K}.source`);
  const what = t(`${K}.change_${last.value.change.kind}`);
  return t(last.value.undone ? `${K}.undone` : `${K}.written`, { what });
});

function pickStart(start: DesignStart): void {
  isStartsOpen.value = false;
  emit("start", start);
}

function apply(change: DesignChange): void {
  void props.design.apply(change);
}

async function setLogo(mode: DesignScheme, file: File | null): Promise<void> {
  apply({ kind: "logo", mode, upload: file && (await logoUpload(file, mode)) });
}

function commitVision(): void {
  const text = vision.value.trim();
  if (text === (document.value?.vision ?? "").trim()) return;
  apply({ kind: "vision", text: text === "" ? null : text });
}
</script>

<template>
  <aside
    class="border-default bg-default flex min-h-0 flex-col border-s"
    :aria-label="t(`${K}.inspector`)"
    data-dms-design-inspector
  >
    <header class="border-default flex flex-col gap-3 border-b px-4 py-3">
      <div class="flex items-center gap-2">
        <UIcon name="i-ph-palette" class="text-muted size-4" />
        <h2
          class="text-highlighted min-w-0 flex-1 truncate text-sm font-semibold"
        >
          {{ brandName(document) ?? t(`${K}.name`) }}
        </h2>
        <UBadge
          size="sm"
          color="neutral"
          variant="soft"
          class="font-mono"
          label="design/"
        />
        <UPopover
          v-model:open="isStartsOpen"
          :content="{ side: 'bottom', align: 'end', 'data-dms-chrome': '' }"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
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
              <DesignStartList @pick="pickStart" />
            </div>
          </template>
        </UPopover>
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
          :shown="logos"
          :own="own"
          :values="canvasValues ?? shown"
          :disabled="isLocked"
          @set="setLogo"
        />
        <section>
          <h3 :class="LABEL">{{ t(`${K}.canvas_scheme`) }}</h3>
          <DmsSegmentedControl
            v-model="schemeModel"
            :items="schemes"
            size="sm"
            block
            :aria-label="t(`${K}.canvas_scheme`)"
            data-dms-design-scheme
          />
        </section>
        <section>
          <h3 :class="LABEL">{{ t(`${K}.seed`) }}</h3>
          <DesignSeedField
            :value="snapshot?.values.light['--ui-color-primary-500']"
            :disabled="isLocked"
            @preview="design.previewSeed"
            @commit="design.applySeed"
          />
          <p class="text-dimmed mt-1.5 text-xs">{{ t(`${K}.seed_hint`) }}</p>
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
              :disabled="isLocked"
              :open="openRole === role"
              @update:open="openRole = $event ? role : undefined"
              @pick="apply({ kind: 'role', role, palette: $event })"
            />
          </div>
        </section>
        <section data-dms-design-neutral>
          <h3 :class="LABEL">{{ t(`${K}.role_neutral`) }}</h3>
          <div class="grid grid-cols-5 gap-1.5">
            <button
              v-for="palette in neutrals"
              :key="palette.name"
              type="button"
              class="hover:bg-elevated focus-visible:ring-primary flex flex-col items-center gap-1 rounded-md py-1.5 text-[11px] ring-1 outline-none focus-visible:ring-2 disabled:opacity-50"
              :class="
                palette.name === snapshot?.colors.neutral
                  ? 'bg-elevated ring-highlighted text-highlighted font-medium'
                  : 'ring-default text-muted'
              "
              :aria-pressed="palette.name === snapshot?.colors.neutral"
              :disabled="isLocked"
              :data-dms-design-neutral-choice="palette.name"
              @click="apply({ kind: 'neutral', palette: palette.name })"
            >
              <span
                class="ring-default flex overflow-hidden rounded ring-1"
                aria-hidden="true"
              >
                <span
                  v-for="step in ['100', '300', '500', '700', '900'] as const"
                  :key="step"
                  class="h-4 w-1.5"
                  :style="{ background: palette.steps[step] }"
                />
              </span>
              {{ palette.name }}
            </button>
          </div>
        </section>
        <section class="flex flex-col gap-1.5" data-dms-design-fonts>
          <h3 :class="LABEL">{{ t(`${K}.fonts`) }}</h3>
          <DesignFontSelect
            v-for="font in ['sans', 'mono'] as const"
            :key="font"
            :font="font"
            :family="fontFamily(shown, font)"
            :is-own="hasOwnFont(document, font)"
            :hosted-fonts="snapshot?.hostedFonts ?? []"
            :disabled="isLocked"
            @pick="apply({ kind: 'font', slot: font, stack: $event })"
          />
          <p class="text-dimmed text-xs">{{ t(`${K}.fonts_hint`) }}</p>
        </section>
        <DesignRadiusDensity
          :radius="radiusChoice(document)"
          :density="densityChoice(document)"
          :disabled="isLocked"
          @radius="apply({ kind: 'radius', choice: $event })"
          @density="apply({ kind: 'density', choice: $event })"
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
      <p
        class="min-w-0 flex-1 truncate text-xs"
        :class="status === 'failed' ? 'text-error' : 'text-muted'"
        role="status"
        :title="statusText"
        data-dms-design-status
      >
        {{ statusText }}
      </p>
    </footer>
  </aside>
</template>
