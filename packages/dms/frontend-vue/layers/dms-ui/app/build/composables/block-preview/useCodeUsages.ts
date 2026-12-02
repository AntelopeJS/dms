import { onBeforeUnmount, type Ref, shallowRef, watch } from "vue";
import { DESIGN_API } from "../../utils/designSystem";
import {
  type CodeAtomUsage,
  parseCodeUsages,
} from "../../utils/mockupAtomUsage";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/**
 * The public atoms the project's own Vue code uses, as the dev server counts
 * them: read when `isOpen` turns on, and again after each hot update while it
 * stays on, so an edited component counts at once. A failed read keeps the
 * last count.
 */
export function useCodeUsages(
  authFetch: AuthFetch,
  isOpen: Readonly<Ref<boolean>>,
): Readonly<Ref<readonly CodeAtomUsage[]>> {
  const usages = shallowRef<readonly CodeAtomUsage[]>([]);

  async function read(): Promise<void> {
    const answer: unknown = await authFetch(`${DESIGN_API}/usages`).catch(
      () => undefined,
    );
    if (answer !== undefined) usages.value = parseCodeUsages(answer);
  }

  watch(
    isOpen,
    (open) => {
      if (open) read().catch(() => undefined);
    },
    { immediate: true },
  );

  const hot = import.meta.hot;
  if (hot && "off" in hot) {
    const onUpdate = () => {
      if (isOpen.value) read().catch(() => undefined);
    };
    hot.on("vite:afterUpdate", onUpdate);
    onBeforeUnmount(() => hot.off("vite:afterUpdate", onUpdate));
  }
  return usages;
}
