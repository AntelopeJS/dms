<script setup lang="ts">
import { computed } from "vue";
import type { DesignHealth } from "../../composables/block-preview/useDesignHealth";
import {
  AA_CONTRAST,
  type ContrastFinding,
  type HealthFinding,
  healthKey,
  healthPlace,
} from "../../utils/designHealth";
import MockupDrawerToggle from "./MockupDrawerToggle.vue";

/**
 * The Health panel (D42), the body of the right-hand drawer while Health is
 * open: every finding, errors first, each with its kind, what it reads, and
 * "Go to" where it has a place. Alerts, never blocking.
 */
const props = defineProps<{ health: DesignHealth }>();
const { t } = useI18n();
const K = "dms.mockup.health";
const { findings, count, isOpen, goTo, where } = props.health;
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
    const place = where(finding);
    return place ? `${place} · ${finding.message}` : finding.message;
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
  <div class="flex min-h-0 flex-1 flex-col" data-dms-mockup-health-panel>
    <header class="border-default flex items-center gap-2 border-b px-3 py-2">
      <h2 class="text-highlighted flex-1 text-sm font-semibold">
        {{ t(`${K}.title`, { count }) }}
      </h2>
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        icon="i-ph-x"
        :aria-label="t(`${K}.close`)"
        data-dms-mockup-health-close
        @click="isOpen = false"
      />
      <MockupDrawerToggle
        :label="t(`${K}.hide`)"
        data-dms-mockup-panel-close="right"
      />
    </header>
    <p class="text-muted px-3 py-2 text-xs">{{ t(`${K}.description`) }}</p>
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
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
    </div>
  </div>
</template>
