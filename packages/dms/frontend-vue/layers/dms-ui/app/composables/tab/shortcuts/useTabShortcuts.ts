import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { buildTabShortcuts } from "./tabBuildShortcuts";

interface UseTabShortcutsParams {
  items: MaybeRefOrGetter<TabItem[]>;
  goToTab: (index: number) => void;
}

export function useTabShortcuts({
  items,
  goToTab,
}: UseTabShortcutsParams): void {
  defineShortcuts(computed(() => buildTabShortcuts(toValue(items), goToTab)));
}
