// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MODULE_COMPONENTS } from "./helpers/component-blocks";
import { openComponents, settle } from "./helpers/components-focus";
import { scrollAllIntoView, stubObservers } from "./helpers/fake-observers";
import type { MountedViewer } from "./helpers/mockup-runtime";

const BANNER = "component:SeatQuotaBanner";
const EDITOR = "component:MailTemplateEditor";

const MODULE_CARDS = MODULE_COMPONENTS.map((component) => ({
  ...component,
  madeOf: ["card"],
}));

const BANNER_SAMPLE = {
  kind: "component",
  component: "SeatQuotaBanner",
  id: "default",
  tree: { componentName: "SeatQuotaBanner", options: { seats: 8 } },
  fixtures: {},
};

let viewer: MountedViewer | undefined;

async function openWith(samples: readonly object[]): Promise<void> {
  stubObservers();
  ({ viewer } = await openComponents(undefined, samples, [], {
    moduleComponents: MODULE_CARDS,
  }));
  viewer.host
    .querySelector("[data-dms-component-card='cards']")
    ?.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
  await settle();
  scrollAllIntoView();
  await new Promise((resolve) => setTimeout(resolve, 60));
  await settle();
}

const previewOf = (card: string) =>
  viewer?.host.querySelector(
    `[data-dms-component-card="${card}"] [data-dms-component-card-preview]`,
  );

afterEach(() => {
  viewer?.unmount();
  viewer = undefined;
  vi.unstubAllGlobals();
});

describe("a module component's card on the Design system canvas", () => {
  it("draws a preview on the card's sample, as a block's card does (fails when only block cards mount a preview, so a module card never leaves its description)", async () => {
    await openWith([BANNER_SAMPLE]);

    expect(previewOf(BANNER)?.hasAttribute("data-mounted")).toBe(true);
  });

  it("keeps the description of a module card the answer holds no sample of (fails when every module card is forced to mount a preview)", async () => {
    await openWith([BANNER_SAMPLE]);

    expect(previewOf(EDITOR)).not.toBeNull();
    expect(previewOf(EDITOR)?.hasAttribute("data-mounted")).toBe(false);
  });
});
