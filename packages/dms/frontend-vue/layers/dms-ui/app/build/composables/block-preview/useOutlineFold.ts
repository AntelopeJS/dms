import { onMounted, ref, type Ref, watch } from "vue";

/** `localStorage` key of whether the Components mode's outline is folded to its rail. */
export const OUTLINE_FOLD_STORAGE_KEY = "dms-components-outline-folded";

function readStored(): boolean {
  try {
    return localStorage.getItem(OUTLINE_FOLD_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function store(isFolded: boolean): void {
  try {
    localStorage.setItem(OUTLINE_FOLD_STORAGE_KEY, String(isFolded));
  } catch {
    return;
  }
}

/**
 * Whether the Components mode's outline is folded, open at first. The choice
 * is kept in this browser for every mockup and read once mounted, so the
 * server render and the hydrating browser draw the same outline.
 */
export function useOutlineFold(): Ref<boolean> {
  const isFolded = ref(false);
  onMounted(() => {
    isFolded.value = readStored();
    watch(isFolded, store);
  });
  return isFolded;
}
