import { onBeforeUnmount, watch, type ShallowRef } from "vue";
import type { MockupState } from "../../utils/mockup";
import {
  clearMockupCaptures,
  keepPageCaptures,
} from "../../utils/mockupCaptures";
import { statePagesOf } from "../../utils/mockupPageStates";

/**
 * Releases the Overview's captures of the mockup `name` that its live state
 * no longer calls for: a page the state stopped listing, and every capture
 * once the state says `spec.json` is gone, as it does for a mockup deleted or
 * renamed through MCP or on disk. Captures a missing mockup's frames still
 * draw are released when the viewer closes.
 */
export function useMockupCaptureRelease(
  name: string,
  state: Readonly<ShallowRef<MockupState | undefined>>,
): void {
  watch(
    state,
    (next) => {
      if (!next) return;
      if (next.specMissing) clearMockupCaptures(name);
      else
        keepPageCaptures(name, [
          ...next.pages.map((page) => page.id),
          ...statePagesOf(next.pages).map((page) => page.id),
        ]);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    if (state.value?.specMissing) clearMockupCaptures(name);
  });
}
