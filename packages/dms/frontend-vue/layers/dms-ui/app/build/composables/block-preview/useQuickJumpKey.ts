import { onBeforeUnmount, onMounted, type Ref } from "vue";

/** Whether `event` is Cmd+K or Ctrl+K without Alt. */
export const isJumpKey = (event: KeyboardEvent): boolean =>
  (event.metaKey || event.ctrlKey) &&
  !event.altKey &&
  event.key.toLowerCase() === "k";

/**
 * Opens the quick jump on Cmd or Ctrl and K while `isActive` holds, before the
 * dashboard's own command palette sees the key.
 */
export function useQuickJumpKey(
  isActive: Readonly<Ref<boolean>>,
  open: () => void,
): void {
  const onKey = (event: KeyboardEvent) => {
    if (!isActive.value || !isJumpKey(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    open();
  };
  onMounted(() => window.addEventListener("keydown", onKey, true));
  onBeforeUnmount(() => window.removeEventListener("keydown", onKey, true));
}
