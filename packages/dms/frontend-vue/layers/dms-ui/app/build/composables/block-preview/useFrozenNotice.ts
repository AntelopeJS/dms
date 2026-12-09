import { previewFrozenMessage } from "../../utils/blockPreviewPointer";
import { postToParent } from "./previewParent";

/** The id of the notice's toast: a click repeated while it shows updates it in place, so one is on screen at a time. */
export const FROZEN_TOAST_ID = "dms-preview-frozen";

/**
 * Shows the notice of a built block drawn read-only: a neutral toast, never a
 * success, since nothing happened. The editor calls it for the preview's
 * `frozen` message, so the toast sits in the editor's own corner and not at
 * the foot of a preview frame as tall as its page.
 */
export function useFrozenToast(): () => void {
  const { t } = useI18n();
  const toast = useToast();
  return () => {
    toast.add({
      id: FROZEN_TOAST_ID,
      color: "neutral",
      icon: "i-ph-lock-simple",
      title: t("dms.block_preview.frozen_toast"),
    });
  };
}

/**
 * The notice a click on a built block gives in the mockup viewer's page
 * frame, where that block is drawn read-only. Shared by the block's frozen
 * layer and the inspector, whose Ctrl or ⌘ click on such a block follows
 * nothing. A framed preview hands it to the embedding editor; a preview
 * opened alone shows the toast itself.
 */
export function useFrozenNotice(): () => void {
  const showToast = useFrozenToast();
  return () => {
    if (window.parent === window) showToast();
    else postToParent(previewFrozenMessage());
  };
}
