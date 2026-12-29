import { ref, shallowRef } from "vue";

/**
 * Loads a version list with latest-request-wins ordering and loading/error
 * flags; `onRead` runs after the latest read finishes.
 */
export function useVersionList<T, Raw>(
  fetchList: () => Promise<Raw>,
  parse: (answer: Raw) => T[] | undefined,
  onRead?: () => void,
) {
  const versions = shallowRef<T[]>([]);
  const isLoading = ref(false);
  const hasFailed = ref(false);
  let asked = 0;

  async function load(): Promise<void> {
    const ticket = ++asked;
    isLoading.value = true;
    let list: T[] | undefined;
    try {
      const answer = await fetchList();
      list = parse(answer);
    } catch {
      list = undefined;
    }
    if (ticket !== asked) return;
    hasFailed.value = !list;
    if (list) versions.value = list;
    isLoading.value = false;
    onRead?.();
  }

  return { versions, isLoading, hasFailed, load };
}
