import { getCurrentInstance, onBeforeUnmount, onMounted } from "vue";

/**
 * Unmounts the preview as its frame is removed, while its document is still
 * whole. The removal ends the requests its blocks wait for, which would
 * otherwise draw them again in a document that is gone: a copy button that
 * unmounts there drops a listener of a `PermissionStatus`, which crashes
 * Chrome's tab. A page kept for the browser's back button stays mounted.
 */
export function useFrameTeardown(): void {
  const app = getCurrentInstance()?.appContext.app;
  function onPageHide(event: PageTransitionEvent): void {
    if (!event.persisted) app?.unmount();
  }
  onMounted(() => window.addEventListener("pagehide", onPageHide));
  onBeforeUnmount(() => window.removeEventListener("pagehide", onPageHide));
}
