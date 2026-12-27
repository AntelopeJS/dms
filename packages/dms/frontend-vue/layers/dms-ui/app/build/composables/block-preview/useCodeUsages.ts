import { onBeforeUnmount, onMounted, type Ref, shallowRef, watch } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { DESIGN_API } from "../../utils/designSystem";
import {
  type CodeAtomUsage,
  parseCodeUsages,
} from "../../utils/mockupAtomUsage";

/**
 * The public atoms the project's own Vue code uses, as the dev server counts
 * them: read when `isOpen` turns on, and again while it stays on after each
 * hot update and each time the window takes the focus back, so a component
 * edited in another window, one the dashboard never loaded included, counts
 * once the person is back. A failed read keeps the last count.
 */
export function useCodeUsages(
  get: (url: string) => Promise<JsonValue>,
  isOpen: Readonly<Ref<boolean>>,
): Readonly<Ref<readonly CodeAtomUsage[]>> {
  const usages = shallowRef<readonly CodeAtomUsage[]>([]);
  let asked = 0;
  let counted = 0;

  async function read(): Promise<void> {
    asked += 1;
    const mine = asked;
    const answer = await get(`${DESIGN_API}/usages`).catch(() => undefined);
    if (answer === undefined || mine < counted) return;
    counted = mine;
    usages.value = parseCodeUsages(answer);
  }

  watch(
    isOpen,
    (open) => {
      if (open) read().catch(() => undefined);
    },
    { immediate: true },
  );

  const onChange = () => {
    if (isOpen.value) read().catch(() => undefined);
  };
  onMounted(() => window.addEventListener("focus", onChange));
  onBeforeUnmount(() => window.removeEventListener("focus", onChange));
  const hot = import.meta.hot;
  if (hot && "off" in hot) {
    hot.on("vite:afterUpdate", onChange);
    onBeforeUnmount(() => hot.off("vite:afterUpdate", onChange));
  }
  return usages;
}
