import { vi } from "vitest";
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

export async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

/** Mounts the viewer on its Components tab, over the canvas blocks and the `tier-pill` composition. */
export async function openComponents(
  query?: Record<string, string>,
): Promise<{ viewer: MountedViewer; runtime: MockupRuntime }> {
  const runtime = stubMockupRuntime({
    blocks: CANVAS_BLOCKS,
    design: fakeDesign(),
    ...(query && { query }),
  });
  vi.stubGlobal("resolveDmsComponent", () => COMPOSITION_ATOM);
  runtime.intercept((url) =>
    url.endsWith("/api/mockup-components")
      ? Promise.resolve(COMPOSITIONS)
      : undefined,
  );
  const viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  viewer.host
    .querySelector<HTMLElement>(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_components"]',
    )
    ?.click();
  await settle();
  return { viewer, runtime };
}
