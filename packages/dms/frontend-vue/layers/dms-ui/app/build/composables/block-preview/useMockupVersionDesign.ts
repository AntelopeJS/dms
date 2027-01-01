import { watch, type ShallowRef } from "vue";
import {
  designHistoryEndpoint,
  parseDesignVersion,
  previewedDesign,
} from "../../utils/designVersions";
import type { MockupVersion } from "../../utils/mockupVersions";
import type { DesignSystem } from "./useDesignSystem";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

interface MockupVersionDesignOptions {
  authFetch: AuthFetch;
  /** The version of the mockup the canvas previews, if any. */
  previewing: Readonly<ShallowRef<MockupVersion | undefined>>;
  design: Pick<DesignSystem, "showVersion">;
  /** Told the number of the version whose design the previews draw once it is in place, none for the design as written. */
  onShown?: (seq: number | undefined) => void;
}

/**
 * Draws a mockup's past version with the design version it was made with:
 * while one is previewed whose recorded design version is no longer its
 * system's newest, every page preview draws that version's values and logos,
 * as a version of the design system is previewed. Leaving the preview, or
 * previewing a version made with the design as it is, draws the design as
 * written again.
 */
export function useMockupVersionDesign(
  options: MockupVersionDesignOptions,
): void {
  let requested = 0;
  watch(options.previewing, async (version) => {
    const ticket = ++requested;
    const used = version?.design;
    const show = (design: Parameters<DesignSystem["showVersion"]>[0]) => {
      options.design.showVersion(design);
      options.onShown?.(version?.seq);
    };
    if (!used) {
      show(undefined);
      return;
    }
    try {
      const answer = parseDesignVersion(
        await options.authFetch(
          designHistoryEndpoint(used.system, `/${used.seq}`),
        ),
      );
      if (ticket !== requested) return;
      const isPast = answer?.ok && answer.data.seq !== answer.data.current;
      show(answer?.ok && isPast ? previewedDesign(answer.data) : undefined);
    } catch {
      if (ticket === requested) show(undefined);
    }
  });
}
