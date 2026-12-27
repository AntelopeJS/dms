import { onBeforeUnmount, shallowRef, watch, type Ref } from "vue";

/** How long a page whose capture failed waits before its live frame is asked again: a slow page or a busy machine may draw it next time. */
const CAPTURE_RETRY_MS = 60_000;

function failureOf(page: string, key: string): string {
  return JSON.stringify([page, key]);
}

/**
 * The tries to capture a page for a key that failed. A page is not asked
 * again for the same key until {@link CAPTURE_RETRY_MS} passed, or the
 * Overview opens again.
 */
export function useCaptureFailures(isOpen: Readonly<Ref<boolean>>) {
  const failed = shallowRef<ReadonlySet<string>>(new Set());
  const retries = new Set<ReturnType<typeof setTimeout>>();
  function forget(failure: string): void {
    if (!failed.value.has(failure)) return;
    const next = new Set(failed.value);
    next.delete(failure);
    failed.value = next;
  }
  function clearRetries(): void {
    for (const retry of retries) clearTimeout(retry);
    retries.clear();
  }
  watch(isOpen, () => {
    clearRetries();
    if (failed.value.size) failed.value = new Set();
  });
  onBeforeUnmount(clearRetries);
  return {
    /** The failed tries, which a reader of them re-runs on. */
    failed,
    /** Whether capturing `page` for `key` failed and is not yet asked again. */
    has: (page: string, key: string) => failed.value.has(failureOf(page, key)),
    /** Records that capturing `page` for `key` failed. */
    add: (page: string, key: string) => {
      const failure = failureOf(page, key);
      failed.value = new Set(failed.value).add(failure);
      const retry = setTimeout(() => {
        retries.delete(retry);
        forget(failure);
      }, CAPTURE_RETRY_MS);
      retries.add(retry);
    },
  };
}
