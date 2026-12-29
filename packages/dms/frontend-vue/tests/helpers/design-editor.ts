import { vi } from "vitest";
import { effectScope, nextTick, ref, type Ref } from "vue";
import { useDesignSystem } from "../../layers/dms-ui/app/entries/composables/block-preview/useDesignSystem";
import { fakeDesign, type FakeDesign } from "./mockup-design-backend";
import type { FakeSystem } from "./mockup-design-systems";

export type DesignFetchInit = { method?: string; body?: unknown };

export const DEFAULT: FakeSystem = { name: "default", platform: true, seq: 1 };
const SUMMER: FakeSystem = { name: "summer", platform: false, seq: 3 };

/**
 * Starts a `useDesignSystem` editor over `fakeDesign()` with two systems
 * (`default` and `summer`), forwarding each request through `answer`.
 */
export function designEditor(
  answer: (
    design: FakeDesign,
    named: Ref<string | undefined>,
    url: string,
    init?: DesignFetchInit,
  ) => Promise<ReturnType<FakeDesign["answer"]>>,
) {
  const design = fakeDesign();
  design.systems = [DEFAULT, SUMMER];
  const named = ref<string>();
  vi.stubGlobal("useAuthFetch", () => ({
    $authFetch: (url: string, init?: DesignFetchInit) =>
      answer(design, named, url, init),
  }));
  const scope = effectScope();
  const system = scope.run(() =>
    useDesignSystem({
      authFetch: useAuthFetch().$authFetch,
      logoUrl: () => undefined,
      mockup: "demo",
      base: "/",
      specDesign: () => named.value,
    }),
  );
  if (!system) throw new Error("the design system did not start");
  return { system, design, named, scope };
}

export async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await nextTick();
    await Promise.resolve();
  }
}
