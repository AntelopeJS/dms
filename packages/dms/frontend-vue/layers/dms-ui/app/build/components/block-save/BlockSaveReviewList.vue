<script setup lang="ts" generic="C, Current">
import { computed } from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type {
  BlockSaveLine,
  SaveCore,
  SaveEdit,
} from "../../composables/block-save/saveTypes";

/**
 * The changes before they are written (`review`): each one's title and detail,
 * what it replaces and what it writes, and a refused or conflicting change's
 * message with Retry, or Overwrite and Discard. The body of a confirm dialog.
 */
export interface BlockSaveReviewListProps<C, Current> {
  save: Pick<SaveCore<C, Current>, "edits" | "retry" | "overwrite" | "discard">;
  describe: (edit: SaveEdit<C, Current>) => BlockSaveLine;
}

/** A change of the review, as its row draws it. */
interface ReviewLine extends BlockSaveLine {
  key: string;
  status: SaveEdit<unknown>["status"];
  message?: string;
  isRetryable: boolean;
}

const props = defineProps<BlockSaveReviewListProps<C, Current>>();
const { t } = useI18n();
const { processText } = useComposedText();

function messageOf(edit: SaveEdit<C, Current>): string | undefined {
  if (edit.status !== "refused" && edit.status !== "conflict") return undefined;
  return edit.message === undefined ? undefined : processText(edit.message);
}

const lines = computed<ReviewLine[]>(() =>
  props.save.edits.value
    .filter((edit) => edit.status !== "saving")
    .map((edit) => ({
      ...props.describe(edit),
      key: edit.key,
      status: edit.status,
      message: messageOf(edit),
      isRetryable: edit.status === "refused" && edit.retryable,
    })),
);
</script>

<template>
  <DmsGridTable data-dms-block-save-review>
    <template #thead>
      <tr>
        <th class="py-1.5 pe-3">{{ t("dms.block_save.review.change") }}</th>
        <th class="py-1.5">{{ t("dms.block_save.review.values") }}</th>
      </tr>
    </template>
    <template #tbody>
      <tr
        v-for="line in lines"
        :key="line.key"
        :data-block-save-line="line.key"
        :data-status="line.status"
      >
        <td class="py-2 pe-3 align-top">
          <p class="text-highlighted font-medium">{{ line.title }}</p>
          <p v-if="line.detail" class="text-muted text-xs">{{ line.detail }}</p>
        </td>
        <td class="py-2 align-top">
          <p
            v-if="line.before || line.after"
            class="text-muted flex flex-wrap items-center gap-1.5 text-xs"
          >
            <span v-if="line.before" class="line-through">
              {{ line.before }}
            </span>
            <UIcon
              v-if="line.before && line.after"
              name="i-ph-arrow-right"
              class="size-3"
            />
            <span v-if="line.after" class="text-default">{{ line.after }}</span>
          </p>
          <template
            v-if="line.status === 'refused' || line.status === 'conflict'"
          >
            <p class="text-error mt-1 text-xs" role="alert">
              {{ line.message || t(`dms.block_save.status_${line.status}`) }}
            </p>
            <div class="mt-1 flex flex-wrap gap-1">
              <UButton
                v-if="line.isRetryable"
                size="xs"
                color="neutral"
                variant="outline"
                :label="t('dms.block_save.retry')"
                @click="props.save.retry(line.key)"
              />
              <template v-if="line.status === 'conflict'">
                <UButton
                  size="xs"
                  color="warning"
                  variant="solid"
                  :label="t('dms.block_save.overwrite')"
                  @click="props.save.overwrite(line.key)"
                />
                <UButton
                  size="xs"
                  color="neutral"
                  variant="outline"
                  :label="t('dms.block_save.discard')"
                  @click="props.save.discard(line.key)"
                />
              </template>
            </div>
          </template>
        </td>
      </tr>
    </template>
  </DmsGridTable>
</template>
