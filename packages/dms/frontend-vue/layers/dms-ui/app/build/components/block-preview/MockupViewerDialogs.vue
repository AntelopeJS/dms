<script setup lang="ts">
import type { MockupFallback } from "../../composables/block-preview/useMockupHandoff";
import type { SectionRemoval } from "../../composables/block-preview/useMockupSectionWrites";
import type { MockupBlockType } from "../../utils/mockupCatalog";
import MockupPlacementChip from "./MockupPlacementChip.vue";
import MockupPromptModal from "./MockupPromptModal.vue";
import MockupReplaceModal from "./MockupReplaceModal.vue";
import MockupSectionDeleteModal from "./MockupSectionDeleteModal.vue";
import MockupShortcutsModal from "./MockupShortcutsModal.vue";

defineProps<{
  /** The name of the block armed from the catalog, while one is. */
  placing: string | undefined;
  blocks: readonly MockupBlockType[];
  removing: SectionRemoval | undefined;
}>();
const prompt = defineModel<MockupFallback | undefined>("prompt", {
  required: true,
});
const isShortcutsOpen = defineModel<boolean>("shortcuts", { required: true });
const replacing = defineModel<string>("replacing");
const emit = defineEmits<{
  pick: [pointer: string, type: string];
  cancel: [];
  confirm: [];
}>();
</script>

<template>
  <MockupPlacementChip v-if="placing" :name="placing" />
  <MockupPromptModal v-model:prompt="prompt" />
  <MockupShortcutsModal v-model:open="isShortcutsOpen" />
  <MockupSectionDeleteModal
    :removing="removing"
    @cancel="emit('cancel')"
    @confirm="emit('confirm')"
  />
  <MockupReplaceModal
    v-model:pointer="replacing"
    :blocks="blocks"
    @pick="(pointer, type) => emit('pick', pointer, type)"
  />
</template>
