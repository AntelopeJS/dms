// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openComponents, settle } from "./helpers/components-focus";
import type { MountedViewer } from "./helpers/mockup-runtime";

let viewer: MountedViewer;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

beforeEach(async () => {
  ({ viewer } = await openComponents());
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

function links(selector: string, name: string): string[] {
  return [...viewer.host.querySelectorAll<HTMLElement>(selector)].map(
    (path) => {
      const state = path.getAttribute("data-state");
      const head = path.getAttribute("marker-end") ?? "";
      const isHeadOfState = head.endsWith(state === "lit" ? "-lit)" : "-rest)");
      return `${state}:${path.getAttribute(name)}${isHeadOfState ? "" : ":wrong-head"}`;
    },
  );
}
const canvasLinks = () =>
  links("[data-dms-composition-link]", "data-dms-composition-link");
const focusLinks = () => links("[data-dms-focus-link]", "data-dms-focus-link");
const litOf = (drawn: string[]) =>
  drawn.filter((link) => link.startsWith("lit:"));

async function click(selector: string): Promise<void> {
  find(selector)?.click();
  await settle();
}

describe("the links of the Components canvas and of Focus", () => {
  it("stay at rest while a card is hovered, and light the chain of the card a click selects while the others fade, each ending in a head of its state (fails when a hover lights a chain, a click leaves it at rest, or a lit link keeps the rest head)", async () => {
    const atRest = canvasLinks();
    expect(atRest.length).toBeGreaterThan(0);
    expect(atRest.every((link) => link.startsWith("rest:"))).toBe(true);

    find('[data-dms-component-card="cards"]')?.dispatchEvent(
      new PointerEvent("pointerenter"),
    );
    await settle();
    expect(canvasLinks()).toEqual(atRest);

    await click('[data-dms-component-card="cards"]');
    expect(litOf(canvasLinks())).toEqual([
      "lit:cards>block:KpiCard",
      "lit:cards>block:Form",
      "lit:block:KpiCard>block:KpiRow",
      "lit:cards>block:ChartCard",
      "lit:block:KpiRow>block:Dashboard",
    ]);
    const others = canvasLinks().filter((link) => !link.startsWith("lit:"));
    expect(
      others.every(
        (link) => link.startsWith("faded:") && !link.endsWith(":wrong-head"),
      ),
    ).toBe(true);
  });

  it("lights in Focus the links that touch the node in focus, leaves the further ones at rest, and follows the node a click moves to (fails when every link is lit alike, or the lit ones stay on the old node)", async () => {
    find('[data-dms-component-card="cards"]')?.dispatchEvent(
      new MouseEvent("dblclick", { bubbles: true }),
    );
    await settle();
    expect(litOf(focusLinks())).toEqual([
      "lit:cards>block:KpiCard",
      "lit:cards>block:Form",
      "lit:cards>block:ChartCard",
      "lit:cards>composition:tier-pill",
    ]);
    expect(focusLinks()).toContain("rest:block:KpiCard>block:KpiRow");

    await click(
      '[data-dms-focus-column="1"] [data-dms-focus-node="block:KpiCard"] [data-dms-component-card]',
    );
    expect(find("[data-dms-focus-center]")?.dataset.dmsFocusCenter).toBe(
      "block:KpiCard",
    );
    expect(litOf(focusLinks())).toEqual([
      "lit:cards>block:KpiCard",
      "lit:block:KpiCard>block:KpiRow",
      "lit:block:KpiCard>page:orders",
    ]);
  });
});
