// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeDesign,
  holdWrites,
  rolesOf,
} from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, findAll, settle, openDesign, typeColor } = designModeDriver(
  () => viewer.host,
);

beforeEach(async () => {
  const design = fakeDesign();
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  runtime = stubMockupRuntime({ design });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

async function openRow(role: string): Promise<void> {
  const toggle = find(
    `[data-dms-design-role-row="${role}"] button[aria-expanded]`,
  );
  if (toggle?.getAttribute("aria-expanded") !== "true") toggle?.click();
  await settle();
}

describe("a shade edited by hand in the Design system mode", () => {
  const edited = (role: string) =>
    findAll(
      `[data-dms-design-shades="${role}"] [data-dms-design-shade-edited]`,
    ).map((chip) => chip.getAttribute("data-dms-design-shade"));

  async function editShade(role: string, step: string, hex: string) {
    await openRow(role);
    find(
      `[data-dms-design-shades="${role}"] [data-dms-design-shade="${step}"]`,
    )?.click();
    await settle();
    await typeColor(`[data-dms-design-shades="${role}"]`, hex);
  }

  it("copies the neutral's palette into its own, sets the one step and marks it with a dot, which Reset takes away (fails when a shade edit leaves no mark or edits the named palette)", async () => {
    await openDesign();

    await editShade("neutral", "300", "#aabbcc");

    expect(runtime.design.writes).toHaveLength(1);
    expect(rolesOf(runtime.design.document).get("neutral")).toBe(
      "seed-neutral",
    );
    expect(edited("neutral")).toEqual(["300"]);

    find(
      '[data-dms-design-shades="neutral"] [data-dms-design-shades-reset]',
    )?.click();
    await settle();
    expect(runtime.design.writes).toHaveLength(2);
    expect(edited("neutral")).toEqual([]);
  });

  it("keeps a shade edited while the write of another is under way, and asks before a preset picked then replaces them (fails when a change is made from the design as it was before the write)", async () => {
    await openDesign();
    const release = holdWrites(runtime.design);

    await editShade("primary", "300", "#aabbcc");
    await editShade("primary", "700", "#123456");
    find(
      '[data-dms-design-role-row="primary"] [data-dms-design-palette="rose"]',
    )?.click();
    release();
    await settle();
    await settle();

    expect(edited("primary")).toEqual(["300", "700"]);
    expect(runtime.design.document.tokens.base).toMatchObject({
      color: {
        seed: {
          300: { $value: { hex: "#aabbcc" } },
          700: { $value: { hex: "#123456" } },
        },
      },
    });
    expect(find("[data-dms-design-preset-confirm]")).not.toBeNull();
  });

  it("gives the surfaces back to the DMS default on the Reset of a neutral that stood on it (fails when Reset puts the surfaces on Tailwind's grey, which shares the palette's name)", async () => {
    await openDesign();
    await editShade("neutral", "300", "#aabbcc");
    find(
      '[data-dms-design-shades="neutral"] [data-dms-design-shades-reset]',
    )?.click();
    await settle();

    expect(runtime.design.writes.at(-1)).toMatchObject({
      theme: { roles: { neutral: null } },
      tokens: { light: { ui: { "bg-muted": null } } },
    });
  });

  it("asks before a preset replaces shades edited by hand, and writes nothing when the shades are kept (fails when a preset drops hand edits unasked)", async () => {
    await openDesign();
    find('[data-dms-design-role-row="primary"] button[aria-expanded]')?.click();
    await settle();
    await editShade("primary", "700", "#123456");
    expect(edited("primary")).toEqual(["700"]);

    find(
      '[data-dms-design-role-row="primary"] [data-dms-design-palette="rose"]',
    )?.click();
    await settle();
    expect(find("[data-dms-design-preset-confirm]")).not.toBeNull();
    find("[data-dms-design-preset-cancel]")?.click();
    await settle();
    expect(runtime.design.writes).toHaveLength(1);

    find(
      '[data-dms-design-role-row="primary"] [data-dms-design-palette="rose"]',
    )?.click();
    await settle();
    find("[data-dms-design-preset-replace]")?.click();
    await settle();
    expect(runtime.design.writes).toHaveLength(2);
    expect(rolesOf(runtime.design.document).get("primary")).toBe("rose");
    expect(edited("primary")).toEqual([]);
  });
});

describe("the neutral tiles of the Design system mode", () => {
  it("applies Tailwind's true grey with 'neutral' and gives the surfaces back to the DMS default with 'DMS' (fails when 'neutral' is a reset)", async () => {
    await openDesign();
    await openRow("neutral");

    find('[data-dms-design-neutral-choice="neutral"]')?.click();
    await settle();
    expect(runtime.design.writes.at(-1)).toMatchObject({
      theme: { roles: { neutral: "neutral" } },
      tokens: {
        light: {
          ui: {
            "bg-muted": { $type: "color", $value: "{color.old-neutral.50}" },
          },
        },
      },
    });

    find('[data-dms-design-neutral-choice="dms"]')?.click();
    await settle();
    expect(runtime.design.writes.at(-1)).toMatchObject({
      theme: { roles: { neutral: null } },
      tokens: { light: { ui: { "bg-muted": null } } },
    });
  });
});
