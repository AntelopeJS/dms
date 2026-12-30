import { vi } from "vitest";
import type { MockupState } from "../../layers/dms-ui/app/entries/utils/mockup";
import { fakeDesign, type FakeDesign } from "./mockup-design-backend";
import { CANVAS_BLOCKS } from "./component-blocks";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./mockup-runtime";
import { USlider } from "./mockup-ui-stand-ins";
import { settle } from "./mockup-waits";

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

export { settle };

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

/**
 * Mounts the viewer on its Design system tab with `USlider`, and clicks the
 * `button:neutral-outline:rest` workshop sample so the Buttons card is selected.
 */
export async function mountDesignSample(
  design: FakeDesign = fakeDesign(),
): Promise<{ viewer: MountedViewer; design: FakeDesign }> {
  stubMockupRuntime({ design });
  const viewer = await mountViewer({ DmsKpiCard: KPI_CARD_STAND_IN, USlider });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  viewer.host
    .querySelector<HTMLElement>(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
    )
    ?.click();
  await settle();
  viewer.host
    .querySelector<HTMLElement>(
      "[data-dms-workshop-sample='button:neutral-outline:rest']",
    )
    ?.click();
  await settle();
  return { viewer, design };
}

/** Query and interaction helpers for the Design system canvas and Focus stage. */
export function canvasDriver(current: () => MountedViewer) {
  const find = (selector: string) =>
    current().host.querySelector<HTMLElement>(selector);
  const findAll = (selector: string) => [
    ...current().host.querySelectorAll<HTMLElement>(selector),
  ];
  const press = async (
    target: string,
    key: string,
    init: KeyboardEventInit = {},
  ): Promise<void> => {
    find(target)?.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
    );
    await settle();
  };
  const onCanvas = (key: string, init?: KeyboardEventInit) =>
    press("[data-dms-components-viewport]", key, init);
  const inFocus = (key: string, init?: KeyboardEventInit) =>
    press("[data-dms-focus-stage]", key, init);
  const center = () =>
    find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
  const column = (index: number) =>
    findAll(`[data-dms-focus-column="${index}"] [data-dms-focus-node]`).map(
      (node) => node.dataset.dmsFocusNode,
    );
  const selectedCard = () =>
    find("[data-dms-component-card][data-selected]")?.dataset
      .dmsComponentCard ?? null;
  const select = async (card: string): Promise<void> => {
    find(`[data-dms-component-card="${card}"]`)?.click();
    await settle();
  };
  return {
    find,
    findAll,
    press,
    onCanvas,
    inFocus,
    center,
    column,
    selectedCard,
    select,
  };
}
