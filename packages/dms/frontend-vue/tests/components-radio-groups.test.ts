// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { USlider } from "./helpers/mockup-ui-stand-ins";
import { pressKey, tabStops } from "./helpers/radio-groups";

let viewer: MountedViewer;
const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

const selectedCard = () =>
  find("[data-dms-component-card][data-selected]")?.dataset.dmsComponentCard ??
  null;

beforeEach(async () => {
  stubMockupRuntime({ design: fakeDesign() });
  viewer = await mountViewer({ USlider });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
  find("[data-dms-workshop-sample='button:neutral-outline:rest']")?.click();
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the radio groups of the inspector", () => {
  it.each([
    ["the variants", "[data-dms-components-variants]"],
    ["Apply to", "[data-dms-tuner-reach]"],
    ["the fill", "[data-dms-tuner-fill]"],
    ["the role", "[data-dms-tuner-role]"],
  ])(
    "%s: one tab stop on the checked radio, and an arrow checks the next, the canvas still on its component (fails when every radio is a tab stop, or the arrow does nothing or walks the canvas)",
    async (_name, selector) => {
      const group = () => {
        const found = find(selector);
        if (!found) throw new Error(`nothing matches ${selector}`);
        return found;
      };
      const radios = () => [
        ...group().querySelectorAll<HTMLElement>("[role=radio]"),
      ];
      const checked = () =>
        radios().findIndex(
          (radio) => radio.getAttribute("aria-checked") === "true",
        );
      const from = checked();
      const radio = radios()[from];
      if (!radio) throw new Error("no radio is checked");
      expect(tabStops(group())).toEqual([radio]);

      radio.focus();
      pressKey(radio, "ArrowRight");
      await settle();

      expect(checked()).toBe((from + 1) % radios().length);
      expect(document.activeElement).toBe(radios()[checked()]);
      expect(tabStops(group())).toEqual([document.activeElement]);
      expect(selectedCard()).toBe("buttons");
    },
  );

  it("has a name on each (fails when a screen reader reaches the roles with no word for what they are)", () => {
    const names = [
      ...viewer.host.querySelectorAll(
        "[data-dms-tuner-defaults] [role=radiogroup]",
      ),
    ].map((group) => group.getAttribute("aria-label"));
    expect(names).toEqual([
      "dms.mockup.design_system.tuner.fill",
      "dms.mockup.design_system.tuner.role",
    ]);
  });
});
