<script setup lang="ts" generic="C, Current">
import { detach } from "../../composables/detach";
import type { UseBlockSave } from "../../composables/block-save/useBlockSave";

/**
 * The save bar of a block in `staged` mode: how many edits wait, Discard all,
 * and Save, which lists the edits first when the block has `review` on.
 */
export interface BlockSaveBarProps<C, Current> {
  save: Pick<
    UseBlockSave<C, Current>,
    "count" | "sendable" | "isSaving" | "requestSave" | "discardAll"
  >;
}

const props = defineProps<BlockSaveBarProps<C, Current>>();
const { t } = useI18n();
</script>

<template>
  <DmsSaveBar
    :dirty="props.save.count.value > 0"
    :saving="props.save.isSaving.value"
    :changes="[
      t(
        'dms.block_save.edits_count',
        { count: props.save.count.value },
        props.save.count.value,
      ),
    ]"
    :save-label="
      t(
        'dms.block_save.save_label',
        { count: props.save.sendable.value.length },
        props.save.sendable.value.length,
      )
    "
    :discard-label="t('dms.block_save.discard_all')"
    @save="detach(props.save.requestSave())"
    @discard="props.save.discardAll()"
  />
</template>
