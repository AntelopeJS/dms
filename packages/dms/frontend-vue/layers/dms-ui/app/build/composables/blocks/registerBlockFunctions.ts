import type { WatchAction } from "../../../../../dms-core/app/types/watch";
import { BlockFunctions, refreshPageBlocks } from "../../../utils/blockRefresh";

export function registerBlockFunctions() {
  const { registerFunction } = useDefinedFunctions();

  registerFunction(BlockFunctions.REFRESH_PAGE, (action?: WatchAction) => {
    const params: { blocks?: string | string[] } = action?.params ?? {};
    return refreshPageBlocks(params.blocks);
  });
}
