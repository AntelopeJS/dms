import { useWatch } from "#dms-core/app/composables/watch/useWatch";
import type { DefaultComponentProps } from "#dms-core/app/types/component";

/** Subscribes to `props.watchActions` and returns a getter for the serialized watch state. */
export function useWatchSource(
  props: Pick<Partial<DefaultComponentProps>, "watchActions" | "componentId">,
): () => string {
  const { state } = useWatch(props.watchActions || [], props.componentId);
  return () => JSON.stringify(state.value);
}
