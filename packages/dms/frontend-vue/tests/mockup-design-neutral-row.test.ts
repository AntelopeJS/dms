// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

const K = "dms.mockup.design_system";
const ROW = '[data-dms-design-role-row="neutral"]';

let viewer: MountedViewer;

const { find, findAll, settle, openDesign, typeColor } = designModeDriver(
  () => viewer.host,
);

beforeEach(async () => {
  const design = fakeDesign();
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  stubMockupRuntime({ design });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const toggle = (role: string) =>
  find(`[data-dms-design-role-row="${role}"] button[aria-expanded]`);
const closed = () =>
  [...(toggle("neutral")?.querySelectorAll("span") ?? [])]
    .map((part) => part.textContent?.trim())
    .filter(Boolean)
    .join(" ");
const pressed = () =>
  findAll(`${ROW} [data-dms-design-neutral-choice][aria-pressed="true"]`).map(
    (tile) => tile.getAttribute("data-dms-design-neutral-choice"),
  );

async function openNeutral(): Promise<void> {
  if (toggle("neutral")?.getAttribute("aria-expanded") !== "true") {
    toggle("neutral")?.click();
    await settle();
  }
}

describe("the neutral colour as a role row", () => {
  it("is a row among the roles' with the colour field, its name and the preset in use, and draws no 'based on' line (fails when the neutral keeps its own section, or the line comes back)", () => {
    expect(find(`[data-dms-design-roles] ${ROW}`)).not.toBeNull();
    expect(
      find(`${ROW} [data-dms-design-role-color="neutral"]`),
    ).not.toBeNull();
    expect(closed()).toBe(`${K}.role_neutral ${K}.neutral_dms`);
    expect(find("[data-dms-design-neutral-base]")).toBeNull();
  });

  it("opens on the shade ramp and the presets the design declares after 'DMS' and 'neutral', 'DMS' outlined, and closes the role row that was open (fails when a preset is missing, the outline is on another tile, or two rows stay open)", async () => {
    toggle("primary")?.click();
    await settle();
    expect(toggle("primary")?.getAttribute("aria-expanded")).toBe("true");

    await openNeutral();

    expect(toggle("primary")?.getAttribute("aria-expanded")).toBe("false");
    expect(find(`${ROW} [data-dms-design-shades="neutral"]`)).not.toBeNull();
    expect(
      findAll(`${ROW} [data-dms-design-neutral-choice]`).map((tile) =>
        tile.getAttribute("data-dms-design-neutral-choice"),
      ),
    ).toEqual(["dms", "neutral", "slate", "stone"]);
    expect(pressed()).toEqual(["dms"]);
  });

  it("names the preset picked, and keeps it named and outlined once a shade is set by hand, with 'edited' after it (fails when an edited preset loses its name or its outline)", async () => {
    await openNeutral();

    find(`${ROW} [data-dms-design-neutral-choice="slate"]`)?.click();
    await settle();

    expect(closed()).toBe(`${K}.role_neutral slate`);
    expect(pressed()).toEqual(["slate"]);

    find(`${ROW} [data-dms-design-shade="300"]`)?.click();
    await settle();
    await typeColor(`${ROW} [data-dms-design-shades="neutral"]`, "#aabbcc");

    expect(closed()).toBe(`${K}.role_neutral slate · ${K}.neutral_edited`);
    expect(pressed()).toEqual(["slate"]);
  });

  it("keeps 'DMS' named and outlined once a shade of it is set by hand (fails when the DMS neutral edited reads as Tailwind's 'neutral')", async () => {
    await openNeutral();

    find(`${ROW} [data-dms-design-shade="300"]`)?.click();
    await settle();
    await typeColor(`${ROW} [data-dms-design-shades="neutral"]`, "#aabbcc");

    expect(closed()).toBe(
      `${K}.role_neutral ${K}.neutral_dms · ${K}.neutral_edited`,
    );
    expect(pressed()).toEqual(["dms"]);
  });

  it("says Custom, with no preset outlined, for a neutral made from a colour typed in (fails when a typed colour outlines a tile or reads as DMS)", async () => {
    await openNeutral();

    await typeColor('[data-dms-design-role-color="neutral"]', "#778899");

    expect(closed()).toBe(`${K}.role_neutral ${K}.neutral_custom`);
    expect(pressed()).toEqual([]);
  });
});
