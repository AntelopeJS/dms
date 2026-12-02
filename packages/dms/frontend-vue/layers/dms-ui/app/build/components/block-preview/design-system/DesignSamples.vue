<script setup lang="ts">
import { computed, ref } from "vue";
import DmsCardPanel from "../../../../components/card/CardPanel.vue";
import DmsSegmentedControl from "../../../../components/segmented/SegmentedControl.vue";
import DmsStatusPill from "../../../../components/status-pill/StatusPill.vue";
import { DESIGN_ROLES } from "../../../utils/designSystem";

/** The real atoms of the DMS drawn in the design: buttons, badges and statuses, then fields. */
const { t } = useI18n();
const sample = (key: string): string =>
  t(`dms.mockup.design_system.sample_${key}`);

const BUTTON_VARIANTS = ["solid", "soft", "outline", "ghost"] as const;
const FILLED_ROLES = DESIGN_ROLES.filter((role) => role !== "neutral");

const period = ref("30");
const isOn = ref(true);
const isChecked = ref(true);
const periods = computed(() =>
  ["7", "30", "90"].map((value) => ({
    value,
    label: sample(`period_${value}`),
  })),
);
</script>

<template>
  <div class="grid gap-4 @3xl:grid-cols-2" data-dms-design-group="components">
    <DmsCardPanel :title="sample('buttons')" data-dms-design-sample="buttons">
      <div class="flex flex-col gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <UButton
            v-for="variant in BUTTON_VARIANTS"
            :key="variant"
            :variant="variant"
            :label="sample(`button_${variant}`)"
          />
          <UButton
            color="neutral"
            variant="outline"
            icon="i-ph-plus"
            :label="sample('button_add')"
          />
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            v-for="role in FILLED_ROLES"
            :key="role"
            size="sm"
            :color="role"
            :label="t(`dms.mockup.design_system.role_${role}`)"
            :data-dms-design-solid="role"
          />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <UBadge
            v-for="role in DESIGN_ROLES"
            :key="role"
            :color="role"
            variant="subtle"
            :label="t(`dms.mockup.design_system.role_${role}`)"
          />
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <DmsStatusPill
            tone="success"
            dot="static"
            :label="sample('status_active')"
          />
          <DmsStatusPill
            tone="warning"
            dot="static"
            :label="sample('status_follow_up')"
          />
          <DmsStatusPill
            tone="error"
            dot="static"
            :label="sample('status_late')"
          />
        </div>
      </div>
    </DmsCardPanel>
    <DmsCardPanel :title="sample('fields')" data-dms-design-sample="fields">
      <div class="flex flex-col gap-3">
        <UInput
          icon="i-ph-magnifying-glass"
          :placeholder="sample('search')"
          class="w-full"
        />
        <div class="flex flex-wrap items-center gap-4">
          <USwitch v-model="isOn" :label="sample('notifications')" />
          <UCheckbox v-model="isChecked" :label="sample('active_only')" />
        </div>
        <DmsSegmentedControl
          v-model="period"
          :items="periods"
          :aria-label="sample('period')"
        />
      </div>
    </DmsCardPanel>
  </div>
</template>
