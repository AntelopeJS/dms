import { vi } from "vitest";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import { fakeDesign } from "./mockup-design-backend";
import { CANVAS_BLOCKS } from "./component-blocks";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";

const KPI_CARD_STAND_IN = { name: "KpiCardStandIn", render: () => null };
const COMPOSITION_ATOM = { name: "CompositionAtom", render: () => null };

const COMPOSITIONS = {
  compositions: [
    {
      name: "tier-pill",
      props: {},
      atoms: ["DmsCardPanel", "DmsStatusPill"],
      tree: { component: "DmsCardPanel", children: [] },
      usedIn: [{ mockup: "crm", places: 2 }],
    },
  ],
};

/** A composition that draws an atom no card draws, so Focus has a registry node of its own to show. */
export const LOYALTY_BANNER = {
  name: "loyalty-banner",
  props: {},
  atoms: ["DmsSectionHeader"],
  tree: { component: "DmsSectionHeader", children: [] },
  usedIn: [],
};

export async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** The sample the `KpiCard` block's card draws its preview with. */
export const KPI_CARD_SAMPLE = {
  kind: "block",
  type: "KpiCard",
  id: "default",
  tree: { type: "KpiCard", options: {} },
  fixtures: {},
};

/**
 * Mounts the viewer on its Design system tab, over the canvas blocks and the
 * `tier-pill` composition, and any `extraCompositions`. With `samples`, the
 * block cards of those types have a preview to draw.
 */
export async function openComponents(
  query?: Record<string, string>,
  samples: readonly object[] = [],
  extraCompositions: readonly object[] = [],
  state: Partial<MockupState> = {},
): Promise<{ viewer: MountedViewer; runtime: MockupRuntime }> {
  const runtime = stubMockupRuntime({
    blocks: CANVAS_BLOCKS,
    design: fakeDesign(),
    ...(query && { query }),
  });
  vi.stubGlobal("resolveDmsComponent", () => COMPOSITION_ATOM);
  runtime.intercept((url) => {
    if (url.endsWith("/api/mockup-components")) {
      return Promise.resolve({
        compositions: [...COMPOSITIONS.compositions, ...extraCompositions],
      });
    }
    if (url.endsWith("/schema/samples")) return Promise.resolve({ samples });
    if (url.endsWith("/api/block-preview/types")) return Promise.resolve({});
    return undefined;
  });
  const viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
  await viewer.publish("state", mockupState(state));
  await viewer.say({ type: "ready" });
  await settle();
  viewer.host
    .querySelector<HTMLElement>(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )
    ?.click();
  await settle();
  return { viewer, runtime };
}
