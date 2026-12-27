import type { ConfirmOptions } from "./types";
import { publicComponent } from "../../build/registry/publicComponent";

/**
 * Opens the DMS confirmation modal.
 *
 * @returns `confirm(options)`, resolving `true` when the user confirmed.
 */
export function useConfirm() {
  const overlay = useOverlay();

  async function confirm(options: ConfirmOptions): Promise<boolean> {
    const modal = overlay.create(publicComponent("DmsConfirmModal"), {
      destroyOnClose: true,
      props: options,
    });

    const result: unknown = await modal.open();
    return result === true;
  }

  return { confirm };
}
