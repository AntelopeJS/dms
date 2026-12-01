import { onBeforeUnmount, watch, type ShallowRef } from "vue";
import { isMockupSpecMissing, type MockupState } from "../../utils/mockup";
import {
  clearMockupCaptures,
  keepPageCaptures,
} from "../../utils/mockupCaptures";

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
      if (isMockupSpecMissing(next)) clearMockupCaptures(name);
      else
        keepPageCaptures(
          name,
          next.pages.map((page) => page.id),
        );
    },
    { immediate: true },
  );
  onBeforeUnmount(() => {
    if (isMockupSpecMissing(state.value)) clearMockupCaptures(name);
  });
}
