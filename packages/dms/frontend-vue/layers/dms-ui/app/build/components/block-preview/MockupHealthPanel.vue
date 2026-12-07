<script setup lang="ts">
import { computed } from "vue";
import {
  sidePanelWidthStyle,
  useActiveSidePanel,
} from "../../composables/layout/sidePanelState";
import {
  SIDE_RAIL_WIDTH_VARIABLE,
  useSideRailWidth,
} from "../../composables/layout/useSideRailWidth";
import type { DesignHealth } from "../../composables/block-preview/useDesignHealth";
import {
  AA_CONTRAST,
  type ContrastFinding,
  type HealthFinding,
  healthKey,
  healthPlace,
} from "../../utils/designHealth";

/**
 * The Health panel (D42): every finding, errors first, each with its kind,
 * what it reads, and "Go to" where it has a place. Alerts, never blocking.
 */
const props = defineProps<{ health: DesignHealth }>();
const { t } = useI18n();
const K = "dms.mockup.health";
const { findings, count, isOpen, goTo } = props.health;
/** The panel stops short of the assistant's folded bar and of a docked side panel, as the editor's frame does, so neither covers its right edge. */
const ROOM_CLASS =
  "right-[var(--dms-side-rail-width,0px)] lg:right-[calc(min(var(--dms-side-panel-width,0px),60vw)+var(--dms-side-rail-width,0px))]";
const { panel, width } = useActiveSidePanel();
const railWidth = useSideRailWidth();
/** Its room, empty while there is neither a docked panel nor a rail, so the panel keeps its own layout; it sits in the body, outside the frame whose variables would reach it. */
const room = computed(() => {
  const hasRail = railWidth.value > 0;
  const hasRoom = hasRail || !!panel.value;
  const style: Record<string, string> = {};
  if (panel.value) Object.assign(style, sidePanelWidthStyle(width.value));
  if (hasRail) style[SIDE_RAIL_WIDTH_VARIABLE] = `${railWidth.value}px`;
  return {
    class: hasRoom ? ROOM_CLASS : undefined,
    style: hasRoom ? style : undefined,
  };
});
const rows = computed(() =>
  findings.value.map((finding, index) => ({
    finding,
    key: healthKey(finding, index),
    place: healthPlace(finding),
  })),
);

const SEVERITY_ICON = {
  error: "i-ph-x-circle",
  warning: "i-ph-warning",
} as const;
const SEVERITY_CLASS = {
  error: "text-error",
  warning: "text-warning",
} as const;

function kindLabel(finding: HealthFinding): string {
  if (finding.kind !== "contrast")
    return t(`${K}.kind_${finding.kind.replace("-", "_")}`);
  return t(`${K}.kind_${finding.pair === "on-fill" ? "on_fill" : "contrast"}`);
}

function contextLabel(finding: ContrastFinding): string {
  const scheme = t(`dms.mockup.design_system.scheme_${finding.scheme}`);
  return finding.contrast === "normal"
    ? scheme
    : t(`${K}.scheme_increased`, { scheme });
}

function message(finding: HealthFinding): string {
  if (finding.kind === "design-problem") {
    return t(`${K}.design_problem`, { message: finding.message });
  }
  if (finding.kind !== "contrast") {
    return `${(finding.block ?? finding.path) || "/"} · ${finding.message}`;
  }
  const values = {
    ratio: finding.ratio,
    aa: AA_CONTRAST,
    role: t(`dms.mockup.design_system.role_${finding.role}`),
    scheme: contextLabel(finding),
    text: finding.text,
    surface: finding.surface,
    computed: finding.computedRatio ?? "",
  };
  if (finding.pair !== "on-fill") {
    return t(`${K}.contrast_${finding.pair.replace("-", "_")}`, values);
  }
  if (!finding.ownInk) return t(`${K}.contrast_on_fill`, values);
  return t(
    finding.computedRatio === undefined
      ? `${K}.contrast_own_ink`
      : `${K}.contrast_own_ink_computed`,
    values,
  );
}
</script>

<template>
  <USlideover
    v-model:open="isOpen"
    :title="t(`${K}.title`, { count })"
    :description="t(`${K}.description`)"
    :ui="{ content: ['max-w-md', room.class] }"
    :content="{
      'data-dms-mockup-health-panel': '',
      'data-dms-chrome': '',
      style: room.style,
    }"
  >
    <template #body>
      <p v-if="!findings.length" class="text-muted text-sm">
        {{ t(`${K}.none`) }}
      </p>
      <ul v-else class="flex flex-col gap-2">
        <li
          v-for="{ finding, key, place } in rows"
          :key="key"
          class="ring-default flex gap-2.5 rounded-lg p-3 ring-1"
          :data-dms-health-finding="finding.kind"
          :data-dms-health-severity="finding.severity"
          :data-dms-health-role="
            finding.kind === 'contrast' ? finding.role : undefined
          "
          :data-dms-health-pair="
            finding.kind === 'contrast' ? finding.pair : undefined
          "
        >
          <UIcon
            :name="SEVERITY_ICON[finding.severity]"
            class="mt-0.5 size-4 shrink-0"
            :class="SEVERITY_CLASS[finding.severity]"
          />
          <div class="min-w-0 flex-1">
            <p class="text-dimmed text-2xs font-medium tracking-wide uppercase">
              {{ kindLabel(finding) }}
            </p>
            <p class="text-default mt-0.5 text-sm break-words">
              {{ message(finding) }}
            </p>
            <p
              v-if="finding.kind === 'spec-warning' && finding.fix"
              class="text-muted mt-0.5 text-xs break-words"
              data-dms-health-fix
            >
              {{ t("dms.mockup.warning_fix", { fix: finding.fix }) }}
            </p>
            <UButton
              v-if="place"
              class="-ms-2 mt-1"
              size="xs"
              color="neutral"
              variant="link"
              trailing-icon="i-ph-arrow-right"
              :label="t(`${K}.go_to`)"
              data-dms-health-go
              @click="goTo(place)"
            />
          </div>
        </li>
      </ul>
    </template>
  </USlideover>
</template>
