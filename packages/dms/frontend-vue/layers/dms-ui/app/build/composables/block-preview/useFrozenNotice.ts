/** The id of the notice's toast: a click repeated while it shows updates it in place, so one is on screen at a time. */
export const FROZEN_TOAST_ID = "dms-preview-frozen";

/**
 * The notice a click on a built block gives in the mockup viewer's page
 * frame, where that block is drawn read-only: a neutral toast, never a
 * success, since nothing happened. Shared by the block's frozen layer and the
 * inspector, whose Ctrl or ⌘ click on such a block follows nothing.
 */
export function useFrozenNotice(): () => void {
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
