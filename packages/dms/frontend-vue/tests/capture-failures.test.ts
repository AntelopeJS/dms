// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createApp, nextTick, ref } from "vue";
import { useCaptureFailures } from "../layers/dms-ui/app/entries/composables/block-preview/useCaptureFailures";

afterEach(() => vi.useRealTimers());

it("asks a page again a minute after its last failure (fails when a failure from before the Overview was opened again ends the wait)", async () => {
  vi.useFakeTimers();
  const isOpen = ref(true);
  let failures!: ReturnType<typeof useCaptureFailures>;
  const app = createApp({
    setup() {
      failures = useCaptureFailures(isOpen);
      return () => null;
    },
  });
  app.mount(document.createElement("div"));
  failures.add("orders", "light");
  vi.advanceTimersByTime(30_000);
  isOpen.value = false;
  await nextTick();
  isOpen.value = true;
  await nextTick();
  expect(failures.has("orders", "light")).toBe(false);

  failures.add("orders", "light");
  vi.advanceTimersByTime(59_000);
  expect(failures.has("orders", "light")).toBe(true);
  vi.advanceTimersByTime(1000);
  expect(failures.has("orders", "light")).toBe(false);
  app.unmount();
});
