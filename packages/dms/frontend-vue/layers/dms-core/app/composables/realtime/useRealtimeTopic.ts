import { useUserRealtime, type RealtimeTopicHandler } from "./useUserRealtime";

export function useRealtimeTopic(
  topic: MaybeRefOrGetter<string | undefined>,
  handler: RealtimeTopicHandler,
): void {
  const api = useUserRealtime();

  watch(
    () => toValue(topic),
    (next, _previous, onCleanup) => {
      if (!next) return;
      onCleanup(api.subscribe(next, handler));
    },
    { immediate: true },
  );
}
