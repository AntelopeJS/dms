<script setup lang="ts">
import { computed } from "vue";
import {
  type MockupBuiltRelation,
  syncBlockedKey,
} from "../../utils/mockupBuilt";

defineOptions({ inheritAttrs: false });

/**
 * Sync from build on a page related to a built page, wherever it is offered:
 * it always shows on such a page, none on a page without `relation`, and is
 * disabled, its reason in its tooltip, while the built page cannot be read.
 * Its attributes, such as its size, colour and data attribute, go to the
 * button.
 */
const props = defineProps<{
  relation?: MockupBuiltRelation;
  /** This page is being synced: the button spins. */
  isSyncing?: boolean;
  /** Another sync runs: the button waits. */
  isBusy?: boolean;
}>();

const emit = defineEmits<{ sync: [] }>();

const { t } = useI18n();

const blocked = computed(() =>
  props.relation ? syncBlockedKey(props.relation) : undefined,
);
const hint = computed(() =>
  t(
    blocked.value === undefined
      ? "dms.mockup.resync_hint"
      : `dms.mockup.${blocked.value}`,
  ),
);
</script>

<template>
  <UTooltip v-if="relation" :text="hint">
    <span
      class="inline-flex"
      :title="hint"
      :data-dms-mockup-sync-blocked="relation.unreadable?.reason"
    >
      <UButton
        v-bind="$attrs"
        icon="i-ph-arrows-clockwise"
        :loading="isSyncing"
        :disabled="blocked !== undefined || isSyncing || isBusy"
        @click.stop="emit('sync')"
      >
        <slot>{{ t("dms.mockup.resync") }}</slot>
      </UButton>
    </span>
  </UTooltip>
</template>
