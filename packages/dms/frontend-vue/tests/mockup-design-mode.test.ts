// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fakeDesign, rolesOf } from "./helpers/mockup-design-backend";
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

/** `#rrggbb` as jsdom serializes a style colour. */
function rgb(hex: string): string {
  const [red, green, blue] = [1, 3, 5].map((at) =>
    Number.parseInt(hex.slice(at, at + 2), 16),
  );
  return `rgb(${red}, ${green}, ${blue})`;
}

function colorField(scope: string): HTMLInputElement {
  const field = find(`${scope} input[data-dms-design-color-hex]`);
  if (!(field instanceof HTMLInputElement))
    throw new Error(`no colour field in ${scope}`);
  return field;
}

async function typeColor(scope: string, text: string): Promise<void> {
  const field = colorField(scope);
  field.value = text;
  field.dispatchEvent(new Event("input"));
  await settle();
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
  );
  await settle();
}

const seedsOnDisk = z.object({
  $extensions: z.object({
    "com.antelopejs.dms": z.object({
      seeds: z.record(z.string(), z.object({ color: z.string() })),
    }),
  }),
});

function seedOnDisk(role: string): string | undefined {
  const theme = seedsOnDisk.safeParse(runtime.design.document.theme);
  if (!theme.success) return undefined;
  const { seeds } = theme.data.$extensions["com.antelopejs.dms"];
  return new Map(Object.entries(seeds)).get(role)?.color;
}

async function remount(): Promise<void> {
  viewer.unmount();
  vi.unstubAllGlobals();
  runtime = stubMockupRuntime({ design: runtime.design });
  viewer = await mountViewer({ UColorPicker });
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
}

async function pickPalette(role: string, palette: string): Promise<void> {
  find(`[data-dms-design-role-row="${role}"] button[aria-expanded]`)?.click();
  await settle();
  find(
    `[data-dms-design-role-row="${role}"] [data-dms-design-palette="${palette}"]`,
  )?.click();
  await settle();
}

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

  it("draws the chip as the Aa mark, swatches of the system's primary, secondary and neutral, its name and a ★ on the platform one, named by its tooltip's text (fails when the chip prints no name, shows a dot of one colour, drops the ★, or has no accessible name)", () => {
    const chip = find("[data-dms-design-chip]");

    expect(chip?.textContent?.replace(/\s+/g, "")).toBe("Aadefault★");
    expect(
      chip?.querySelector("[data-dms-design-chip-name]")?.textContent?.trim(),
    ).toBe("default");
    expect(chip?.querySelector("[data-dms-design-chip-star]")).not.toBeNull();
    const swatches = [
      ...(chip?.querySelectorAll<HTMLElement>(
        "[data-dms-design-chip-swatch]",
      ) ?? []),
    ].map((swatch) => [
      swatch.getAttribute("data-dms-design-chip-swatch"),
      swatch.style.background,
    ]);
    expect(swatches).toEqual([
      ["primary", rgb("#4dd9e6")],
      ["secondary", rgb("#8e51ff")],
      ["neutral", rgb("#5b6671")],
    ]);
    expect(chip?.getAttribute("trailing-icon")).toBe("i-ph-caret-up");
    const hint = chip?.closest("[data-tooltip]")?.getAttribute("data-tooltip");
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

    find(
      '[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]',
    )?.click();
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

describe("a seed colour applied in the Design system mode", () => {
  it("writes nothing while the seed is typed, and Apply shows the colours it changes before it writes them (fails when the seed writes on its own)", async () => {
    await openDesign();
    await typeColor("[data-dms-design-seed]", "#0a7fc0");

    expect(runtime.design.writes).toEqual([]);
    find("[data-dms-design-seed-apply]")?.click();
    await settle();

    expect(runtime.design.writes).toEqual([]);
    expect(
      findAll("[data-dms-design-seed-row]").map((row) =>
        row.getAttribute("data-dms-design-seed-row"),
      ),
    ).toEqual(["primary", "secondary"]);
  });

  it("writes primary and secondary in one write that one undo takes back, and leaves the other roles and the neutral as they were (fails when the seed reaches another role or takes two entries)", async () => {
    await openDesign();
    const before = structuredClone(runtime.design.document);
    const rolesBefore = rolesOf(before);
    await typeColor("[data-dms-design-seed]", "#0a7fc0");
    find("[data-dms-design-seed-apply]")?.click();
    await settle();

    find("[data-dms-design-seed-confirm]")?.click();
    await settle();

    expect(runtime.design.writes).toHaveLength(1);
    const roles = rolesOf(runtime.design.document);
    expect(roles.get("primary")).toBe("seed");
    expect(roles.get("secondary")).toBe("seed-secondary");
    for (const role of ["success", "info", "warning", "error", "neutral"]) {
      expect(roles.get(role)).toBe(rolesBefore.get(role));
    }
    expect(runtime.design.document.tokens.light).toEqual(before.tokens.light);
    expect(runtime.design.document.tokens.dark).toEqual(before.tokens.dark);
    expect(seedOnDisk("primary")).toBe("#0a7fc0");

    find(
      '[data-dms-mockup-mode-view="design"] [data-dms-canvas-undo]',
    )?.click();
    await settle();
    expect(runtime.design.writes).toHaveLength(2);
    expect(runtime.design.document).toEqual(before);
  });

  it("draws the dialog's labels with the inks of the scheme it shows, light on dark in dark (fails when the labels keep the editor's ink on the dark canvas)", async () => {
    const color = (hex: string) => ({ $type: "color", $value: { hex } });
    const dark = { bg: "#16191c", ink: "#f4f6f7" };
    const ui = {
      bg: color(dark.bg),
      "text-highlighted": color(dark.ink),
      "text-muted": color("#a3abb3"),
    };
    viewer.unmount();
    vi.unstubAllGlobals();
    runtime = stubMockupRuntime({
      design: fakeDesign({
        theme: {},
        tokens: { base: {}, light: {}, dark: { ui } },
      }),
    });
    viewer = await mountViewer({ UColorPicker });
    await viewer.publish("state", mockupState());
    await viewer.say({ type: "ready" });
    await settle();
    await openDesign();
    await typeColor("[data-dms-design-seed]", "#0a7fc0");
    find("[data-dms-design-seed-apply]")?.click();
    await settle();

    find(
      '[data-dms-design-seed-scheme] [aria-label="dms.mockup.design_system.scheme_dark"]',
    )?.click();
    await settle();

    const preview = find('[data-dms-design-seed-preview="dark"]');
    const label = find('[data-dms-design-seed-row="primary"] p');
    expect(preview?.style.background).toBe(rgb(dark.bg));
    expect(label?.style.color).toBe(rgb(dark.ink));
  });

  it("writes nothing when the dialog is cancelled (fails when closing the dialog applies the seed)", async () => {
    await openDesign();
    await typeColor("[data-dms-design-seed]", "#0a7fc0");
    find("[data-dms-design-seed-apply]")?.click();
    await settle();

    find("[data-dms-design-seed-cancel]")?.click();
    await settle();

    expect(find("[data-dms-design-seed-modal]")).toBeNull();
    expect(runtime.design.writes).toEqual([]);
  });
});

describe("a role's colour in the Design system mode", () => {
  it("makes only primary's own palette from primary's colour, and shows the colour back as typed once the design is read again (fails when the field shows the palette's 500 step)", async () => {
    await openDesign();

    await typeColor('[data-dms-design-role-color="primary"]', "#E11D48");

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]?.theme).toMatchObject({
      roles: { primary: "seed" },
    });
    expect(Object.keys(runtime.design.writes[0]?.theme?.roles ?? {})).toEqual([
      "primary",
    ]);
    expect(seedOnDisk("primary")).toBe("#E11D48");

    await remount();
    expect(colorField('[data-dms-design-role-color="primary"]').value).toBe(
      "#E11D48",
    );
  });
});

describe("a shade edited by hand in the Design system mode", () => {
  const edited = (role: string) =>
    findAll(
      `[data-dms-design-shades="${role}"] [data-dms-design-shade-edited]`,
    ).map((chip) => chip.getAttribute("data-dms-design-shade"));

  async function editShade(role: string, step: string, hex: string) {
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
