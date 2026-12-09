// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { PREVIEW_POST_MAX_WAIT_MS } from "../layers/dms-ui/app/entries/composables/block-preview/useMockupWorkbench";
import { FAKE_SEED_ANCHOR, fakeDesign } from "./helpers/mockup-design-backend";
import {
  flush,
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";
import { UColorPicker } from "./helpers/mockup-ui-stand-ins";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const find = (selector: string) =>
  viewer.host.querySelector<HTMLElement>(selector);
const findAll = (selector: string) => [
  ...viewer.host.querySelectorAll<HTMLElement>(selector),
];

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) await flush();
}

async function openDesign(): Promise<void> {
  find(
    '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.mode_design"]',
  )?.click();
  await settle();
}

async function press(
  key: string,
  init: KeyboardEventInit = {},
): Promise<boolean> {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  window.dispatchEvent(event);
  await settle();
  return event.defaultPrevented;
}

function seedPicker(): HTMLInputElement {
  const picker = find("[data-dms-design-seed-color]");
  if (!(picker instanceof HTMLInputElement)) throw new Error("no seed picker");
  return picker;
}

async function dragSeed(...steps: string[]): Promise<void> {
  const picker = seedPicker();
  for (const hex of steps) {
    picker.value = hex;
    picker.dispatchEvent(new Event("input"));
    await settle();
  }
  window.dispatchEvent(new Event("pointerup"));
  await settle();
}

function seedHex(): string {
  const field = find(
    "[data-dms-design-seed-hex] input, input[data-dms-design-seed-hex]",
  );
  if (!(field instanceof HTMLInputElement)) throw new Error("no seed hex");
  return field.value;
}

const seedTokens = z.object({
  color: z.object({
    seed: z.record(
      z.string(),
      z.object({ $value: z.object({ hex: z.string() }) }),
    ),
  }),
});

function seedOnDisk(): string | undefined {
  const base = seedTokens.safeParse(runtime.design.document.tokens.base);
  return base.success
    ? base.data.color.seed[FAKE_SEED_ANCHOR]?.$value.hex
    : undefined;
}

function boardPrimary(): string | undefined {
  return find("[data-dms-design-board]")?.style.getPropertyValue(
    `--ui-color-primary-${FAKE_SEED_ANCHOR}`,
  );
}

async function pickPalette(role: string, palette: string): Promise<void> {
  find(`[data-dms-design-role-row="${role}"] button`)?.click();
  await settle();
  find(
    `[data-dms-design-role-row="${role}"] [data-dms-design-palette="${palette}"]`,
  )?.click();
  await settle();
}

beforeEach(async () => {
  runtime = stubMockupRuntime({ design: fakeDesign() });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the Design system mode", () => {
  it("draws every group of the design system on its board, and the inspector's sections (fails when a group of C1 is missing)", async () => {
    await openDesign();

    const groups = findAll("[data-dms-design-group]").map((group) =>
      group.getAttribute("data-dms-design-group"),
    );
    expect(groups).toEqual([
      "brand",
      "logos",
      "colours",
      "shape",
      "typography",
      "components",
    ]);
    expect(findAll("[data-dms-design-role-card]")).toHaveLength(7);
    expect(find("[data-dms-design-logo]")).not.toBeNull();
    expect(find("[data-dms-design-seed]")).not.toBeNull();
    expect(findAll("[data-dms-design-role-row]")).toHaveLength(6);
    expect(find("[data-dms-design-neutral]")).not.toBeNull();
    expect(
      findAll("[data-dms-design-font]").map((row) =>
        row.getAttribute("data-dms-design-font"),
      ),
    ).toEqual(["sans", "heading", "mono"]);
    expect(
      findAll("[data-dms-design-type-card]").map((card) =>
        card.getAttribute("data-dms-design-type-card"),
      ),
    ).toEqual(["sans", "heading", "mono", "scale"]);
    expect(findAll("[data-dms-design-radius]")).toHaveLength(4);
    expect(findAll("[data-dms-design-density]")).toHaveLength(3);
  });

  it("keeps the Pages view and its preview frame mounted while the Design system shows (fails when a mode switch reloads the page preview)", async () => {
    const frame = find("iframe");
    expect(frame).not.toBeNull();

    await openDesign();
    expect(find('[data-dms-mockup-mode-view="pages"]')?.style.display).toBe(
      "none",
    );
    expect(find("iframe")).toBe(frame);

    find(
      '[data-dms-mockup-mode-switch] [aria-label="dms.mockup.view_pages"]',
    )?.click();
    await settle();
    expect(find("iframe")).toBe(frame);
    expect(find('[data-dms-mockup-mode-view="design"]')?.style.display).toBe(
      "none",
    );
  });

  it("prints the brand vision on the board as plain text, its Markdown read and not shown (fails when the board prints the vision's markup)", async () => {
    await openDesign();
    const field = find("[data-dms-design-vision-field] textarea");
    if (!(field instanceof HTMLTextAreaElement)) throw new Error("no vision");

    field.value =
      "# Atelier\n\n**Warm, crafted, calm.** Made for _small_ shops, see [our story](https://example.com).\n\n- `Fraunces` headings";
    field.dispatchEvent(new Event("input"));
    field.dispatchEvent(new Event("blur"));
    await settle();

    expect(runtime.design.document.vision).toContain("**Warm");
    expect(find("[data-dms-design-vision]")?.textContent?.trim()).toBe(
      "Atelier Warm, crafted, calm. Made for small shops, see our story. Fraunces headings",
    );
  });

  it("draws the chip as the Aa mark and its caret alone, named by its tooltip's text (fails when the project's name stays printed in the chip, or the button has no accessible name once the text is gone)", () => {
    const chip = find("[data-dms-design-chip]");

    expect(chip?.textContent?.replace(/\s+/g, "")).toBe("Aa");
    expect(chip?.getAttribute("trailing-icon")).toBe("i-ph-caret-up");
    const hint = chip
      ?.closest("[data-tooltip]")
      ?.getAttribute("data-tooltip");
    expect(hint).toMatch(/^dms\.mockup\.design_system\.chip_hint /);
    expect(chip?.getAttribute("aria-label")).toBe(hint);
  });

  it("marks the chip's popover, which it teleports out of the editor, as its chrome (fails when the project's heading font reaches the popover's title)", async () => {
    find("[data-dms-design-chip]")?.click();
    await settle();

    expect(
      document.body
        .querySelector("[data-dms-design-chip-panel]")
        ?.closest("[data-dms-chrome]"),
    ).toBeInstanceOf(HTMLElement);
  });

  it("switches the canvas, and the canvas alone, between light and dark on Shift+D (fails when the board keeps its scheme)", async () => {
    await openDesign();
    expect(
      find("[data-dms-design-board]")?.getAttribute("data-dms-design-board"),
    ).toBe("light");

    expect(await press("D", { shiftKey: true })).toBe(true);

    const board = find("[data-dms-design-board]");
    expect(board?.getAttribute("data-dms-design-board")).toBe("dark");
    expect(board?.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("lets no key reach the hidden page outside Pages: Escape and Delete do nothing (fails when Escape closes the page unseen)", async () => {
    await openDesign();

    expect(await press("Escape")).toBe(false);
    expect(await press("Delete")).toBe(false);
    expect(runtime.file.version).toBe(1);
  });
});

describe("a change made in the Design system mode", () => {
  it("writes a role's palette through design_update, and undo and redo write it back and again (fails when a change is not one history entry)", async () => {
    await openDesign();
    await pickPalette("secondary", "rose");

    expect(runtime.design.writes.at(-1)).toMatchObject({
      theme: { roles: { secondary: "rose" } },
      expectedVersion: "v1",
    });
    expect(
      find('[data-dms-design-role-card="secondary"]')?.textContent,
    ).toContain("rose");

    find("[data-dms-mockup-undo]")?.click();
    await settle();
    expect(runtime.design.writes.at(-1)).toMatchObject({
      expectedVersion: "v2",
    });
    expect(runtime.design.document.theme).toEqual({});
    expect(runtime.design.writes.at(-1)?.action).toMatch(/^Undo: /);
    expect(
      find('[data-dms-design-role-card="secondary"]')?.textContent,
    ).toContain("violet");

    expect(await press("z", { ctrlKey: true, shiftKey: true })).toBe(true);
    expect(runtime.design.writes.at(-1)).toMatchObject({
      theme: { roles: { secondary: "rose" } },
      expectedVersion: "v3",
    });
    expect(runtime.design.document.theme).toEqual({
      roles: { secondary: "rose" },
    });
    expect(runtime.design.writes).toHaveLength(3);
  });
});

describe("the heading font picked in the Design system mode", () => {
  function fontSelect(slot: string): HTMLSelectElement {
    const select = find(`[data-dms-design-font="${slot}"] select`);
    if (!(select instanceof HTMLSelectElement)) throw new Error("no select");
    return select;
  }

  async function typeGoogleFont(slot: string, family: string): Promise<void> {
    const select = fontSelect(slot);
    select.selectedIndex = [...select.options].findIndex(
      (option) => option.value === "google",
    );
    select.dispatchEvent(new Event("change"));
    await settle();
    const input = find(`[data-dms-design-font="${slot}"] form input`);
    if (!(input instanceof HTMLInputElement)) throw new Error("no field");
    input.value = family;
    input.dispatchEvent(new Event("input"));
    await settle();
    find(`[data-dms-design-font="${slot}"] form`)?.dispatchEvent(
      new Event("submit", { cancelable: true }),
    );
    await settle();
  }

  it("follows the body until set, and writes a Google family typed for it as font.heading alone, which the builder completes with its category's fallbacks (fails when headings have no slot of their own, the typed family is dropped, or a sans-serif stack is written for it)", async () => {
    await openDesign();
    expect(fontSelect("heading").value).toBe("default");
    expect(
      find('[data-dms-design-type-card="heading"] [data-dms-design-font-name]')
        ?.textContent,
    ).toContain("Geist");

    await typeGoogleFont("heading", "  Fraunces ");

    expect(runtime.design.writes.at(-1)).toMatchObject({
      tokens: {
        base: {
          font: {
            heading: {
              $type: "fontFamily",
              $value: ["Fraunces"],
            },
          },
        },
      },
    });
    expect(fontSelect("heading").value).toBe("Fraunces");
    expect(
      find('[data-dms-design-type-card="heading"] [data-dms-design-font-name]')
        ?.textContent,
    ).toContain("Fraunces");
    expect(find('[data-dms-design-font="heading"] form')).toBeNull();
  });

  it("shows why the builder refused a font (fails when the editor shows only the refusal's code)", async () => {
    await openDesign();
    runtime.design.refusal = {
      code: "unsupported",
      detail: '"Nope Font" is not a Google Fonts family',
    };

    await typeGoogleFont("sans", "Nope Font");

    expect(viewer.host.textContent).toContain(
      '"Nope Font" is not a Google Fonts family',
    );
  });
});

describe("a seed colour picked in the Design system mode", () => {
  it("draws a seed colour being dragged in the previews, in both schemes, before it writes it (fails when a drag writes design/ or reaches only light)", async () => {
    await openDesign();
    viewer.posted.length = 0;
    const picker = find("[data-dms-design-seed-color]");
    if (!(picker instanceof HTMLInputElement))
      throw new Error("no seed picker");

    picker.value = "#ff2056";
    picker.dispatchEvent(new Event("input"));
    await settle();
    await new Promise((resolve) =>
      setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS),
    );
    await settle();

    expect(runtime.design.writes).toEqual([]);
    const sent = viewer.posted.filter(
      (message) => message.type === "variables",
    );
    expect(sent.at(-1)).toMatchObject({
      variables: {
        light: { [`--ui-color-primary-${FAKE_SEED_ANCHOR}`]: "#ff2056" },
        dark: { [`--ui-color-primary-${FAKE_SEED_ANCHOR}`]: "#ff2056" },
      },
    });
  });

  it("writes the colour a drag lets go on, though the drag already draws it (fails when the release is compared with the drawn draft)", async () => {
    await openDesign();
    await dragSeed("#0ea5e9", "#0a7fc0");

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.document.theme).toMatchObject({
      roles: { primary: "seed" },
    });
    expect(seedOnDisk()).toBe("#0a7fc0");
  });

  it("writes the colour a drag lets go on when it is the step the field shows (fails when the release is compared with step 500 and not the seed)", async () => {
    await openDesign();
    await dragSeed("#0ea5e9", "#7c3aed");
    const shown = seedHex();
    expect(shown).not.toBe("#7c3aed");

    await dragSeed("#0ea5e9", shown);

    expect(runtime.design.writes).toHaveLength(2);
    expect(seedOnDisk()).toBe(shown);
    expect(boardPrimary()).toBe(shown);
  });

  it("writes nothing for a drag let go on the seed design/ holds, and draws design/ again (fails when the drag stays drawn)", async () => {
    await openDesign();
    await dragSeed("#0ea5e9", "#7c3aed");

    await dragSeed("#0ea5e9", "#7c3aed");

    expect(runtime.design.writes).toHaveLength(1);
    expect(boardPrimary()).toBe("#7c3aed");
    expect(find("[data-dms-design-status]")?.textContent).not.toMatch(/fail/i);
  });

  it("posts a drag's variables to the previews at most once per wait, and its last step at the end (fails when every step redraws the frames)", async () => {
    await openDesign();
    viewer.posted.length = 0;
    const picker = find("[data-dms-design-seed-color]");
    if (!(picker instanceof HTMLInputElement))
      throw new Error("no seed picker");

    for (const hex of [
      "#100000",
      "#200000",
      "#300000",
      "#400000",
      "#500000",
      "#600000",
    ]) {
      picker.value = hex;
      picker.dispatchEvent(new Event("input"));
      await settle();
    }
    await new Promise((resolve) =>
      setTimeout(resolve, PREVIEW_POST_MAX_WAIT_MS),
    );
    await settle();

    const sent = viewer.posted.filter(
      (message) => message.type === "variables",
    );
    expect(sent.length).toBeLessThan(3);
    expect(sent.at(-1)).toMatchObject({
      variables: {
        light: { [`--ui-color-primary-${FAKE_SEED_ANCHOR}`]: "#600000" },
      },
    });
  });
});
