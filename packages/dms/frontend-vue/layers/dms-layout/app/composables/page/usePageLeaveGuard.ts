export function usePageLeaveGuard() {
  const route = useDmsRoute();
  const { addGuard } = useLeaveGuard();

  const pageKey = computed(() => `${PAGE_GUARD_PREFIX}-${route.path}`);

  const removals: Array<() => void> = [];

  function registerGuard(callback: LeaveGuardCallback): () => void {
    const remove = addGuard(pageKey.value, callback);
    removals.push(remove);
    return remove;
  }

  onBeforeUnmount(() => {
    for (const remove of removals.splice(0)) remove();
  });

  return { registerGuard };
}
