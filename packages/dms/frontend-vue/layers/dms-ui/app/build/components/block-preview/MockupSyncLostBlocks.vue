<script setup lang="ts">
import {
  localBlockLabel,
  type MockupLocalBlock,
} from "../../utils/mockupBuilt";

defineProps<{
  /** The blocks of a mockup page that Sync from build loses, as its confirmation lists them. */
  blocks: readonly MockupLocalBlock[];
}>();

const { t } = useI18n();
</script>

<template>
  <div class="flex flex-col gap-1 text-sm" data-dms-mockup-sync-lost>
    <template v-if="blocks.length > 0">
      <p class="text-highlighted font-medium">
        {{
          t(
            "dms.mockup.resync_lost_blocks",
            { count: blocks.length },
            blocks.length,
          )
        }}
      </p>
      <ul class="text-muted list-disc ps-5">
        <li
          v-for="block in blocks"
          :key="block.pointer"
          class="font-label text-xs"
          data-dms-mockup-sync-lost-block
        >
          {{ localBlockLabel(block) }}
        </li>
      </ul>
    </template>
    <p v-else class="text-muted">{{ t("dms.mockup.resync_nothing_lost") }}</p>
  </div>
</template>
