// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignDocument } from "../layers/dms-ui/app/entries/utils/designSystem";
import { DARK_SIDEBAR_TOKENS } from "../layers/dms-ui/app/entries/utils/designStyle";
import { fakeDesign } from "./helpers/mockup-design-backend";
import { designModeDriver } from "./helpers/mockup-design-mode";
import {
  mockupState,
  mountViewer,
  stubMockupRuntime,
  type MockupRuntime,
  type MountedViewer,
} from "./helpers/mockup-runtime";

const K = "dms.mockup.design_system";

let runtime: MockupRuntime;
let viewer: MountedViewer;

const { find, findAll, settle, openDesign } = designModeDriver(
  () => viewer.host,
);

async function mount(
  document?: DesignDocument,
  locked?: string,
): Promise<void> {
  const design = fakeDesign(document);
  design.locked = locked;
  design.systems = [{ name: "default", platform: true, seq: 1 }];
  runtime = stubMockupRuntime({ design });
  viewer = await mountViewer();
  await viewer.publish("state", mockupState());
  await viewer.say({ type: "ready" });
  await settle();
  await openDesign();
}

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

const ROWS = [
  "active",
  "sidebar-scheme",
  "layout",
  "borders",
  "shadow",
  "corners",
  "seriesFill",
];

/** The segments of a row, and the samples of the shadow row, which is a group of buttons. */
function segments(row: string): HTMLElement[] {
  return findAll(
    row === "shadow"
      ? '[data-dms-design-style="shadow"] [data-dms-design-shadow]'
      : `[data-dms-design-style="${row}"] [role="radio"]`,
  );
}

function isChecked(segment: HTMLElement): boolean {
  return (
    segment.getAttribute("aria-checked") === "true" ||
    segment.getAttribute("aria-pressed") === "true"
  );
}

/** The place of the segment of `row` that is checked, or -1 when none is. */
function checkedAt(row: string): number {
  return segments(row).findIndex(isChecked);
}

async function pick(row: string, at: number): Promise<void> {
  segments(row)[at]?.click();
  await settle();
}

function written(): DesignDocument {
  return runtime.design.document;
}

const dark = (): DesignDocument => ({
  theme: {},
  tokens: {
    base: {
      dms: {
        sidebar: Object.fromEntries(
          Object.entries(DARK_SIDEBAR_TOKENS).map(([name, value]) => [
            name,
            { $type: "color", $value: value },
          ]),
        ),
      },
    },
    light: {},
    dark: {},
  },
});

describe("the Style section of the Simple level", () => {
  it("sits between Shape and the brand vision, with the five presets and the seven controls in order (fails when the section moves, a preset or a control is missing, or the order changes)", async () => {
    await mount();

    const radius = find('[data-dms-design-section="shape"]');
    const style = find('[data-dms-design-section="style"]');
    const vision = find("[data-dms-design-vision-field]");
    expect(radius && style && radius.compareDocumentPosition(style)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(style && vision && style.compareDocumentPosition(vision)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(
      findAll("[data-dms-design-style-preset]").map((button) =>
        button.getAttribute("data-dms-design-style-preset"),
      ),
    ).toEqual(["clean", "editorial", "brutalist", "pastel", "terminal"]);
    expect(
      findAll("[data-dms-design-style]").map((row) =>
        row.getAttribute("data-dms-design-style"),
      ),
    ).toEqual(ROWS);
    expect(segments("active")).toHaveLength(3);
    expect(segments("sidebar-scheme")).toHaveLength(2);
    expect(segments("layout")).toHaveLength(2);
    expect(segments("borders")).toHaveLength(3);
    expect(segments("shadow")).toHaveLength(5);
    expect(segments("corners")).toHaveLength(3);
    expect(segments("seriesFill")).toHaveLength(4);
  });

  it("holds the shadow control, and no section of Simple shows it on its own (fails when the control stays after Shape as a second copy, or sits outside the Style section)", async () => {
    await mount();

    const style = find('[data-dms-design-section="style"]');
    expect(findAll("[data-dms-design-shadows]")).toHaveLength(1);
    expect(style?.contains(find("[data-dms-design-shadows]") ?? null)).toBe(
      true,
    );
    expect(
      findAll('[data-dms-design-section="shape"] [data-dms-design-shadow]'),
    ).toEqual([]);
  });

  it("shows the DMS default's value on every control for a design that sets none (fails when a control highlights nothing or the wrong value for a design with no setting)", async () => {
    await mount();

    expect(ROWS.map(checkedAt)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it("shows the value the design holds on each control (fails when a control keeps showing the default over a stored value)", async () => {
    const document = dark();
    await mount({
      theme: {
        components: {
          nav: { "*": { active: "outline" } },
          sidebar: { "*": { layout: "floating" } },
          chart: { "*": { seriesFill: "hatched" } },
          iconWell: { "*": { corners: "square" } },
          surface: { "*": { cardShadow: "hard", controlShadow: "hard" } },
        },
      },
      tokens: {
        ...document.tokens,
        base: {
          ...document.tokens.base,
          "border-width": {
            thin: { $type: "dimension", $value: { value: 3, unit: "px" } },
          },
        },
      },
    });

    expect(ROWS.map(checkedAt)).toEqual([2, 1, 1, 2, 2, 2, 3]);
  });

  it("highlights nothing for a value the control does not offer (fails when an unoffered value shows as the default or as the nearest choice)", async () => {
    await mount({
      theme: {
        components: {
          nav: { "*": { active: "glow" } },
          sidebar: { "*": { layout: "tiled" } },
          chart: { "*": { seriesFill: "dotted" } },
          iconWell: { "*": { corners: "hexagon" } },
          surface: { "*": { cardShadow: "hard" } },
        },
      },
      tokens: {
        base: {
          "border-width": {
            thin: { $type: "dimension", $value: { value: 5, unit: "px" } },
          },
          dms: {
            sidebar: { bg: { $type: "color", $value: "{color.red.500}" } },
          },
        },
        light: {},
        dark: {},
      },
    });

    expect(ROWS.map(checkedAt)).toEqual([-1, -1, -1, -1, -1, -1, -1]);
  });

  it("opens the Start screen on the preset, and writes nothing (fails when a preset button writes the preset itself)", async () => {
    await mount();

    find('[data-dms-design-style-preset="pastel"]')?.click();
    await settle();

    expect(
      find("[data-dms-design-start-modal]")?.getAttribute(
        "data-dms-design-start-modal",
      ),
    ).toBe("preset-pastel");
    expect(runtime.design.writes).toEqual([]);
  });

  it("locks every control while the design cannot be edited (fails when a control stays clickable on a design system that cannot be written)", async () => {
    await mount(undefined, "read only");
    const buttons = [
      ...findAll("[data-dms-design-style-preset]"),
      ...ROWS.flatMap(segments),
    ];

    expect(buttons).toHaveLength(5 + 3 + 2 + 2 + 3 + 5 + 3 + 4);
    expect(buttons.every((button) => button.hasAttribute("disabled"))).toBe(
      true,
    );

    await pick("active", 1);
    expect(runtime.design.writes).toEqual([]);
  });
});

describe("a choice of the Style section", () => {
  it("writes the active menu item to nav, in one versioned write (fails when the write goes to another atom or key, or sends no expectedVersion)", async () => {
    await mount();

    await pick("active", 1);

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      theme: { components: { nav: { "*": { active: "solid" } } } },
      expectedVersion: "v1",
    });
    expect(checkedAt("active")).toBe(1);
  });

  it("writes the sidebar layout and the chart fill to their atoms (fails when either goes to the other's atom)", async () => {
    await mount();

    await pick("layout", 1);
    await pick("seriesFill", 3);

    expect(runtime.design.writes.map((body) => body.theme)).toEqual([
      { components: { sidebar: { "*": { layout: "floating" } } } },
      { components: { chart: { "*": { seriesFill: "hatched" } } } },
    ]);
    expect(runtime.design.writes.map((body) => body.expectedVersion)).toEqual([
      "v1",
      "v2",
    ]);
  });

  it("writes the dark sidebar's table to base in one write, and the page's colours back by removing it (fails when the scheme writes several requests, another set, or leaves the tokens after Page)", async () => {
    await mount();

    await pick("sidebar-scheme", 1);

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]?.expectedVersion).toBe("v1");
    expect(written().tokens).toEqual(dark().tokens);
    expect(checkedAt("sidebar-scheme")).toBe(1);

    await pick("sidebar-scheme", 0);

    expect(runtime.design.writes).toHaveLength(2);
    expect(written().tokens.base.dms).not.toHaveProperty("sidebar");
    expect(written().tokens.light).toEqual({});
    expect(written().tokens.dark).toEqual({});
    expect(checkedAt("sidebar-scheme")).toBe(0);
  });

  it("writes the border width as a px token in base, and removes the token at 1 px (fails when 1 px pins a token or another width goes to another path)", async () => {
    await mount();

    await pick("borders", 2);

    expect(runtime.design.writes).toHaveLength(1);
    expect(written().tokens.base).toEqual({
      "border-width": {
        thin: { $type: "dimension", $value: { value: 3, unit: "px" } },
      },
    });
    expect(checkedAt("borders")).toBe(2);

    await pick("borders", 0);

    expect(written().tokens.base["border-width"]).not.toHaveProperty("thin");
    expect(checkedAt("borders")).toBe(0);
  });

  it("names its history entries in words (fails when a write sends text only, or the scheme has no phrase)", async () => {
    await mount();

    await pick("sidebar-scheme", 1);
    await pick("active", 2);

    expect(
      runtime.design.writes.map(({ action, phrases }) => ({
        action,
        phrases,
      })),
    ).toEqual([
      {
        action: "Design system mode: Set the sidebar to the dark colour scheme",
        phrases: [{ kind: "sidebar_scheme", values: { scheme: "dark" } }],
      },
      {
        action: "Design system mode: Set the active of nav * to outline",
        phrases: [
          {
            kind: "atom",
            values: {
              atom: "nav",
              scope: "*",
              key: "active",
              value: "outline",
            },
          },
        ],
      },
    ]);
  });

  it("says why a write was refused when the design changed under the panel, then writes against the version it read again (fails when a stale write is applied anyway, dropped silently, or leaves the panel on the old version)", async () => {
    await mount();
    runtime.design.version += 1;

    await pick("active", 1);

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]?.expectedVersion).toBe("v1");
    expect(written().theme).toEqual({});
    expect(find("[data-dms-design-status]")?.textContent).toContain(
      `${K}.write_failed`,
    );

    await pick("active", 1);

    expect(runtime.design.writes.at(-1)?.expectedVersion).toBe("v2");
    expect(written().theme).toEqual({
      components: { nav: { "*": { active: "solid" } } },
    });
  });
});

describe("the shadow and the icon wells of the Style section", () => {
  it("writes the icon well corners to iconWell under every scope, in one versioned write (fails when the write goes to another atom, key or scope, or sends no expectedVersion)", async () => {
    await mount();

    await pick("corners", 1);

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      theme: { components: { iconWell: { "*": { corners: "circle" } } } },
      expectedVersion: "v1",
    });
    expect(checkedAt("corners")).toBe(1);
  });

  it("writes one shadow style to the cards and the controls together, in one versioned write (fails when the pick sets the cards only, or sends two writes)", async () => {
    await mount();

    await pick("shadow", 2);

    expect(runtime.design.writes).toHaveLength(1);
    expect(runtime.design.writes[0]).toMatchObject({
      theme: {
        components: {
          surface: { "*": { cardShadow: "hard", controlShadow: "hard" } },
        },
      },
      expectedVersion: "v1",
    });
    expect(checkedAt("shadow")).toBe(2);
  });
});
