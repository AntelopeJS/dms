// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MountedViewer } from "./helpers/mockup-runtime";
import {
  KPI_CARD_SAMPLE,
  LOYALTY_BANNER,
  openComponents,
  settle,
} from "./helpers/components-focus";
import { scrollAllIntoView, stubObservers } from "./helpers/fake-observers";

let viewer: MountedViewer;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const center = () =>
  find("[data-dms-focus-center]")?.dataset.dmsFocusCenter ?? null;
const node = (column: number, id: string) =>
  find(`[data-dms-focus-column="${column}"] [data-dms-focus-node="${id}"]`);

async function focusOn(card: string): Promise<void> {
  find(`[data-dms-component-card="${card}"]`)?.dispatchEvent(
    new MouseEvent("dblclick", { bubbles: true }),
  );
  await settle();
}

async function drawPreviews(): Promise<void> {
  scrollAllIntoView();
  await new Promise((resolve) => setTimeout(resolve, 60));
  await settle();
}

beforeEach(async () => {
  stubObservers();
  ({ viewer } = await openComponents(undefined, [KPI_CARD_SAMPLE]));
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the neighbours of Focus", () => {
  it("draw a canvas card as the card of the canvas, in its own column (fails when a neighbour stays a text row)", async () => {
    await focusOn("cards");

    for (const id of ["block:KpiCard", "block:Form", "block:ChartCard"]) {
      expect(
        node(1, id)?.querySelector(`[data-dms-component-card="${id}"]`),
      ).not.toBeNull();
    }
    expect(find('[data-dms-focus-column="1"] button')).toBeNull();
  });

  it("draw a project composition as its drawing, not as a name row (fails when a composition falls to the compact tile)", async () => {
    await focusOn("cards");

    const tile = node(1, "composition:tier-pill");
    expect(tile?.tagName).toBe("DIV");
    expect(
      tile?.querySelector('article[aria-label="tier-pill"]'),
    ).not.toBeNull();
  });

  it("keep a compact tile for a node with no rendering, such as an atom no card draws (fails when it is drawn as a card or loses its tile)", async () => {
    viewer.unmount();
    vi.unstubAllGlobals();
    ({ viewer } = await openComponents(undefined, [], [LOYALTY_BANNER]));
    await focusOn("composition:loyalty-banner");

    const atom = node(-1, "registry:DmsSectionHeader");
    expect(atom?.tagName).toBe("BUTTON");
    expect(atom?.querySelector("[data-dms-component-card]")).toBeNull();
  });

  it("mount the preview of a block neighbour that has a sample (fails when the previews are not provided to Focus, so the card stays on its text)", async () => {
    await focusOn("cards");
    await drawPreviews();

    const preview = node(1, "block:KpiCard")?.querySelector(
      "[data-dms-component-card-preview]",
    );
    expect(preview?.hasAttribute("data-mounted")).toBe(true);
  });

  it("leave a block neighbour with no sample on its description (fails when every neighbour is forced to mount a preview)", async () => {
    await focusOn("cards");
    await drawPreviews();

    const preview = node(1, "block:Form")?.querySelector(
      "[data-dms-component-card-preview]",
    );
    expect(preview).not.toBeNull();
    expect(preview?.hasAttribute("data-mounted")).toBe(false);
  });

  it("move the focus when a neighbour card is clicked, and mark no neighbour selected (fails when the click does not move the focus, or a neighbour is drawn as the selected card)", async () => {
    await focusOn("cards");
    expect(find("[data-dms-focus-column='1'] [data-selected]")).toBeNull();

    node(1, "block:KpiCard")
      ?.querySelector<HTMLElement>("[data-dms-component-card]")
      ?.click();
    await settle();

    expect(center()).toBe("block:KpiCard");
  });

  it("move the focus when a neighbour composition is clicked (fails when only cards are clickable)", async () => {
    await focusOn("cards");

    node(1, "composition:tier-pill")?.click();
    await settle();

    expect(center()).toBe("composition:tier-pill");
  });
});
