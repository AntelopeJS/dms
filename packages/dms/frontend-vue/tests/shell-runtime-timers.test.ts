// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { installShellRuntime } from "./helpers/live-shell-runtime";

function trackPendingTimers(): Set<unknown> {
  const pending = new Set<unknown>();
  const schedule = globalThis.setTimeout;
  const cancel = globalThis.clearTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(
    (handler: () => void, timeout?: number) => {
      const id = schedule(() => {
        pending.delete(id);
        handler();
      }, timeout);
      pending.add(id);
      return id;
    },
  );
  vi.spyOn(globalThis, "clearTimeout").mockImplementation((id) => {
    pending.delete(id);
    cancel(id);
  });
  return pending;
}

afterEach(() => {
  vi.restoreAllMocks();
});

it("returns from the shell runtime install with no Inertia timer left to fire after the file ends", async () => {
  (await installShellRuntime())();
  const pending = trackPendingTimers();
  const disposeRuntime = await installShellRuntime();
  expect(pending.size).toBe(0);
  disposeRuntime();
});
