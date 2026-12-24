import { defineAsyncComponent } from "vue";
import { blocksDeclareType } from "./declaredTypes";

export const IDENTITY_TYPE = "identity";

/** The cell of the `identity` data type, whose file only a page that draws one loads. */
export const IdentityCell = defineAsyncComponent(
  () => import("../../components/table-view/IdentityCell.vue"),
);

/** Whether one of a page's `blocks` declares a value drawn by {@link IdentityCell}. */
export const blocksDrawIdentities = (
  blocks: readonly ComponentInfo[],
): boolean => blocksDeclareType(blocks, IDENTITY_TYPE);
