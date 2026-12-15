import { vi } from "vitest";
import { ref } from "vue";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import { defined } from "./defined";
import { ENTITIES } from "./mockup-database";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";

/** The viewer on a page of a mockup with the database's entities, its frame ready, as the top bar's tests start it. */
export async function mountTopBarViewer(
  state: Partial<MockupState> = {},
  query?: Record<string, string>,
): Promise<{ viewer: MountedViewer; runtime: MockupRuntime }> {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("useComponentEvent", () => ({ sendComponentEvent: vi.fn() }));
  vi.stubGlobal("useWatch", () => ({ state: ref({}) }));
  const runtime = stubMockupRuntime(query ? { query } : {});
  const viewer = await mountViewer();
  await viewer.publish("state", mockupState({ entities: ENTITIES, ...state }));
  await viewer.say({ type: "ready" });
  return { viewer, runtime };
}

/** The top bar's view tab named by `dms.mockup.<value>`. */
export function topBarTab(host: HTMLElement, value: string): HTMLElement {
  return defined(
    host.querySelector<HTMLElement>(
      `[data-dms-mockup-mode-switch] [aria-label="dms.mockup.${value}"]`,
    ),
  );
}
