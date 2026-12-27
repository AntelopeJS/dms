import { onBeforeUnmount, onMounted, type Ref, shallowRef, watch } from "vue";
import type { JsonValue } from "../../../../../dms-core/app/types/json";
import { MOCKUP_COMPONENTS_ENDPOINT } from "../../utils/mockupComponents";
import {
  type ProjectComposition,
  parseProjectCompositions,
} from "../../utils/projectCompositions";

/** The project's named compositions as the Design system tab lists them, and a way to read them again after a change. */
export interface ProjectCompositions {
  list: Readonly<Ref<readonly ProjectComposition[]>>;
  read: () => Promise<void>;
}

/**
 * The project's named compositions, `design/components/`: read when `isOpen`
 * turns on, and again while it stays on each time the window takes the focus
 * back, so a composition converted or edited elsewhere shows once the person
 * is back. A failed read keeps the last list.
 */
export function useProjectCompositions(
  get: (url: string) => Promise<JsonValue>,
  isOpen: Readonly<Ref<boolean>>,
): ProjectCompositions {
  const list = shallowRef<readonly ProjectComposition[]>([]);
  let asked = 0;
  let listed = 0;

  async function read(): Promise<void> {
    asked += 1;
    const mine = asked;
    const answer = await get(MOCKUP_COMPONENTS_ENDPOINT).catch(() => undefined);
    const parsed = parseProjectCompositions(answer);
    if (!parsed || mine < listed) return;
    listed = mine;
    list.value = parsed;
  }

  watch(
    isOpen,
    (open) => {
      if (open) read().catch(() => undefined);
    },
    { immediate: true },
  );
  const onFocus = () => {
    if (isOpen.value) read().catch(() => undefined);
  };
  onMounted(() => window.addEventListener("focus", onFocus));
  onBeforeUnmount(() => window.removeEventListener("focus", onFocus));
  return { list, read };
}
