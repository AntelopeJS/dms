import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  DEFAULT_INPUT,
  dmsDefaultDesign,
  resolveDesign,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import { contextValues } from "./helpers/cascade.mjs";
import { blockOf, srgb, tokensDesign } from "./helpers/designs.mjs";

const STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
];

const TAILWIND_PALETTES = [
  "amber",
  "blue",
  "cyan",
  "emerald",
  "fuchsia",
  "gray",
  "green",
  "indigo",
  "lime",
  "mauve",
  "mist",
  "old-neutral",
  "olive",
  "orange",
  "pink",
  "purple",
  "red",
  "rose",
  "sky",
  "slate",
  "stone",
  "taupe",
  "teal",
  "violet",
  "yellow",
  "zinc",
];

const PUBLIC_CONTRACT = [
  "--border-width-thick",
  "--border-width-thin",
  "--color-brand-claude",
  "--color-brand-openai",
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--color-data-${slot}`),
  "--color-media-overlay",
  "--color-on-media-overlay",
  "--dms-accent",
  "--dms-accent-fill",
  "--dms-accent-fill-hover",
  "--dms-accent-line",
  "--dms-accent-on-fill",
  "--dms-accent-tint",
  "--dms-accent-tint-strong",
  "--dms-bg-field",
  "--dms-bg-muted",
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => `--dms-data-${slot}`),
  "--dms-error-line",
  "--dms-error-tint",
  "--dms-halo-accent",
  "--dms-halo-accent-sm",
  "--dms-halo-error-sm",
  "--dms-info-line",
  "--dms-info-tint",
  "--dms-neutral-tint",
  "--dms-on-scrim",
  "--dms-on-scrim-light",
  "--dms-radius-card",
  "--dms-scrim",
  "--dms-scrim-light",
  "--dms-scrim-strong",
  "--dms-shadow-card",
  "--dms-shadow-diffuse",
  "--dms-shadow-glow",
  "--dms-shadow-hard",
  "--dms-sidebar-active",
  "--dms-sidebar-active-fill",
  "--dms-sidebar-bg",
  "--dms-sidebar-border",
  "--dms-sidebar-field",
  "--dms-sidebar-hover",
  "--dms-sidebar-on-active",
  "--dms-sidebar-surface",
  "--dms-sidebar-text",
  "--dms-sidebar-text-dimmed",
  "--dms-sidebar-text-highlighted",
  "--dms-sidebar-text-muted",
  "--dms-sidebar-text-toned",
  "--dms-success-line",
  "--dms-success-tint",
  "--dms-surface-card",
  "--dms-warning-line",
  "--dms-warning-tint",
  "--font-data",
  "--font-heading",
  "--font-label",
  "--font-mono",
  "--font-sans",
  "--font-weight-medium",
  "--font-weight-normal",
  "--font-weight-semibold",
  "--radius-lg",
  "--radius-md",
  "--radius-pill",
  "--radius-sm",
  "--radius-xl",
  "--radius-xs",
  "--shadow-edge",
  "--shadow-edge-end",
  "--shadow-glow",
  "--shadow-halo",
  "--shadow-halo-lg",
  "--shadow-halo-sm",
  "--shadow-halo-xl",
  "--shadow-lg",
  "--shadow-md",
  "--shadow-sm",
  "--shadow-xl",
  "--shadow-xs",
  ...["2xs", "3xs", "base", "md", "sm", "xs"].flatMap((step) => [
    `--text-${step}`,
    `--text-${step}--line-height`,
  ]),
  "--ui-bg",
  "--ui-bg-accented",
  "--ui-bg-elevated",
  "--ui-bg-muted",
  "--ui-border",
  "--ui-border-accented",
  "--ui-border-muted",
  "--ui-error",
  "--ui-info",
  "--ui-on-error",
  "--ui-on-info",
  "--ui-on-primary",
  "--ui-on-secondary",
  "--ui-on-success",
  "--ui-on-warning",
  "--ui-primary",
  "--ui-radius",
  "--ui-secondary",
  "--ui-success",
  "--ui-text",
  "--ui-text-dimmed",
  "--ui-text-highlighted",
  "--ui-text-muted",
  "--ui-text-toned",
  "--ui-warning",
];

const compiledDefault = () => {
  const dms = dmsDefaultDesign();
  return { dms, compiled: compileDesign(dms.sources, dms) };
};

await test("the DMS default holds every Tailwind 4.3.5 palette with its eleven steps 50 to 950 in OKLCH, Tailwind's neutral as Nuxt UI's old-neutral, leaves them out of its CSS since Tailwind and Nuxt UI declare them, and gives every step in sRGB to the resolved values, where each DMS formula then reduces to a value, except a mix of currentColor, which only the element that paints it can read; a default missing a palette or a step, or one that writes them twice, fails it", () => {
  const { dms, compiled } = compiledDefault();
  const mirrored = [...resolveDesign(dms.sources, DEFAULT_INPUT)].filter(
    ([path, token]) =>
      path.startsWith("color.") && token.declaredBy !== undefined,
  );
  const palettes = Map.groupBy(mirrored, ([path]) => path.split(".")[1] ?? "");
  assert.deepEqual([...palettes.keys()].sort(), TAILWIND_PALETTES);
  for (const [palette, steps] of palettes) {
    assert.deepEqual(
      steps.map(([path]) => path.split(".")[2]),
      STEPS,
      palette,
    );
    for (const [path, token] of steps) {
      const variable = `--${path.replaceAll(".", "-")}`;
      assert.equal(token.type === "color" && token.value.colorSpace, "oklch");
      assert.equal(
        token.declaredBy,
        palette === "old-neutral" ? "@nuxt/ui" : "tailwindcss",
      );
      assert.match(compiled.resolved.light[variable] ?? "", /^#[\da-f]{6}$/u);
      assert.ok(!compiled.css.includes(`${variable}:`), variable);
    }
  }
  assert.equal(compiled.resolved.light["--color-violet-500"], "#8e51ff");
  assert.equal(compiled.resolved.light["--ui-color-secondary-500"], "#8e51ff");
  assert.equal(compiled.resolved.light["--ui-color-neutral-500"], "#737373");
  const formulasOf = {
    light: { ...dms.formulas.base, ...dms.formulas.light },
    dark: { ...dms.formulas.base, ...dms.formulas.light, ...dms.formulas.dark },
  };
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    assert.deepEqual(
      Object.entries(formulasOf[theme])
        .filter(
          ([variable, formula]) =>
            compiled.resolved[theme][variable] === undefined &&
            !/color-mix\([^)]*currentColor/u.test(formula),
        )
        .map(([variable]) => variable),
      [],
      theme,
    );
  }
});

await test("the DMS text scale has six steps in rem whose unitless line heights make 14, 16, 16, 20, 20 and 24 px at 10, 11, 12, 13, 14 and 16 px, three weights, and the CSS declares only the steps Tailwind lacks; a scale in px, a rounded line height, or a Tailwind step written again fails it", () => {
  const { dms, compiled } = compiledDefault();
  const tokens = resolveDesign(dms.sources, DEFAULT_INPUT);
  /** @type {Record<string, readonly [number, number, boolean]>} */
  const steps = {
    "3xs": [10, 14, false],
    "2xs": [11, 16, false],
    xs: [12, 16, true],
    md: [13, 20, false],
    sm: [14, 20, true],
    base: [16, 24, true],
  };
  const base = blockOf(compiled.css, ":root, :host");
  for (const [step, [size, line, tailwind]] of Object.entries(steps)) {
    const text = tokens.get(`text.${step}`);
    const leading = tokens.get(`text.${step}--line-height`);
    assert.deepEqual(text?.type === "dimension" && text.value, {
      value: size / 16,
      unit: "rem",
    });
    assert.equal(leading?.type === "number" && leading.value, line / size);
    assert.equal(base.has(`--text-${step}`), !tailwind, step);
    assert.equal(base.has(`--text-${step}--line-height`), !tailwind, step);
  }
  assert.deepEqual(
    ["normal", "medium", "semibold"].map((weight) => {
      const token = tokens.get(`font-weight.${weight}`);
      return token?.type === "fontWeight" ? token.value : undefined;
    }),
    [400, 500, 600],
  );
});

await test("the DMS keeps --ui-radius at calc(0.5rem / 1.5) and declares --radius-xs to --radius-xl as Nuxt UI computes them from it, which Nuxt UI only inlines into its classes; a rounded radius unit, or radii in px, fails it", () => {
  const light = blockOf(compiledDefault().compiled.css, ":root");
  assert.deepEqual(
    [
      "--ui-radius",
      "--radius-xs",
      "--radius-sm",
      "--radius-md",
      "--radius-lg",
      "--radius-xl",
    ].map((variable) => light.get(variable)),
    [
      "calc(0.5rem / 1.5)",
      "calc(var(--ui-radius) * 0.5)",
      "var(--ui-radius)",
      "calc(var(--ui-radius) * 1.5)",
      "calc(var(--ui-radius) * 2)",
      "calc(var(--ui-radius) * 3)",
    ],
  );
});

await test("the data palette has eight distinct sRGB colors in light and in dark, the first the DMS cyan, and reports the contrast of each on the card and canvas surfaces of its theme without blocking on it; a palette missing a slot or repeating a color fails it", (t) => {
  const { resolved } = compiledDefault().compiled;
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    const values = resolved[theme];
    const colors = [1, 2, 3, 4, 5, 6, 7, 8].map(
      (slot) => values[`--dms-data-${slot}`] ?? "",
    );
    for (const color of colors) assert.match(color, /^#[\da-f]{6}$/u);
    assert.equal(new Set(colors).size, 8, theme);
    const card = values["--ui-bg"] ?? "";
    const canvas = values["--ui-bg-muted"] ?? "";
    for (const [index, color] of colors.entries()) {
      t.diagnostic(
        `${theme} --dms-data-${index + 1} ${color}: ${wcagContrast(color, card).toFixed(2)}:1 on --ui-bg ${card}, ${wcagContrast(color, canvas).toFixed(2)}:1 on --ui-bg-muted ${canvas}`,
      );
    }
  }
  assert.equal(
    resolved.light["--dms-data-1"],
    resolved.light["--color-dms-600"],
  );
});

await test("the on-media scrims are the same in light and dark and keep their text readable over any picture: white on the dark scrim and the light scrim's ink stay above 4.5:1 over a white or a black image; a scrim that follows the theme, or turns too thin to carry a label, fails it", () => {
  const { resolved } = compiledDefault().compiled;
  for (const variable of [
    "--dms-scrim",
    "--dms-scrim-strong",
    "--dms-on-scrim",
    "--dms-scrim-light",
    "--dms-on-scrim-light",
  ]) {
    assert.equal(resolved.dark[variable], resolved.light[variable], variable);
  }
  /**
   * @param {string} veil
   * @param {string} image
   */
  const over = (veil, image) => {
    const [, red, green, blue, alpha] =
      /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/u.exec(veil) ?? [];
    const under = parseInt(image.slice(1, 3), 16);
    const mixed = [red, green, blue].map((channel) =>
      Math.round(Number(channel) * Number(alpha) + under * (1 - Number(alpha))),
    );
    return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  };
  const light = resolved.light;
  for (const image of ["#ffffff", "#000000"]) {
    for (const [veil, ink] of [
      ["--dms-scrim", "--dms-on-scrim"],
      ["--dms-scrim-strong", "--dms-on-scrim"],
      ["--dms-scrim-light", "--dms-on-scrim-light"],
    ]) {
      const ratio = wcagContrast(
        light[ink] ?? "",
        over(light[veil] ?? "", image),
      );
      assert.ok(ratio >= 4.5, `${ink} on ${veil} over ${image}: ${ratio}`);
    }
  }
});

await test("the public contract of the DMS default is these variables, generated from the public flags of its tokens and its public formulas; renaming or dropping one breaks every sketch and skill that names it, and making an internal one public widens what agents may write, so a default that does either fails it", () => {
  const { compiled } = compiledDefault();
  assert.deepEqual(
    compiled.publicVariables.map((variable) => variable.name),
    PUBLIC_CONTRACT,
  );
  for (const variable of compiled.publicVariables) {
    assert.ok(variable.description, `${variable.name} has a description`);
  }
});

const HALO_WIDTHS = {
  "--shadow-halo-sm": 3,
  "--shadow-halo": 4,
  "--shadow-halo-lg": 6,
  "--shadow-halo-xl": 8,
};

await test("--shadow-halo-sm, --shadow-halo, --shadow-halo-lg and --shadow-halo-xl are 3, 4, 6 and 8 px halos of the current color at 15 %, and --shadow-glow is a 6 px glow of the current color, each the same in light, in dark and on a .dark part of the page, and the accent glow they replace is gone; a halo that keeps one width for two steps, a fixed color, one that differs per theme, or the old accent --shadow-glow fails it", () => {
  const { css, resolved } = compiledDefault().compiled;
  for (const [name, width] of Object.entries(HALO_WIDTHS)) {
    const halo = `0 0 0 ${width}px color-mix(in srgb, currentColor 15%, transparent)`;
    assert.deepEqual(
      [...new Set(Object.values(contextValues(css, name)))],
      [halo],
      name,
    );
    assert.equal(css.match(new RegExp(`${name}:`, "gu"))?.length, 1, name);
  }
  const glow = "0 0 6px currentColor";
  assert.deepEqual(
    [...new Set(Object.values(contextValues(css, "--shadow-glow")))],
    [glow],
  );
  assert.equal(resolved.light["--shadow-glow"], glow);
  assert.equal(resolved.dark["--shadow-glow"], glow);
  assert.equal(css.includes("--dms-accent) 30%"), false);
  assert.equal(css.includes("--dms-accent) 35%"), false);
  assert.equal(css.match(/--shadow-glow:/gu)?.length, 1);
});

await test("--shadow-edge casts 2px toward the end and --shadow-edge-end casts the same edge toward the start, in the ink of the DMS at 6 % in light and black at 40 % in dark, on every context a theme reaches; an edge pair that does not mirror, or a dark edge that stays the light shade, fails it", (t) => {
  const { css, resolved } = compiledDefault().compiled;
  const values = {
    light: "rgb(11 17 20 / 0.06)",
    dark: "rgb(0 0 0 / 0.4)",
  };
  const start = contextValues(css, "--shadow-edge");
  const end = contextValues(css, "--shadow-edge-end");
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    assert.equal(start[theme], `2px 0px 0px 0px ${values[theme]}`);
    assert.equal(end[theme], `-2px 0px 0px 0px ${values[theme]}`);
  }
  assert.equal(
    end["a .dark part of a light page"],
    `-2px 0px 0px 0px ${values.dark}`,
  );
  assert.equal(
    resolved.light["--shadow-edge-end"],
    "-2px 0px 0px 0px rgba(11, 17, 20, 0.06)",
  );
  assert.equal(
    resolved.dark["--shadow-edge"],
    "2px 0px 0px 0px rgba(0, 0, 0, 0.4)",
  );
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    const [, red, green, blue, alpha] =
      /^[\d-]+px \d+px \d+px \d+px rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/u.exec(
        resolved[theme]["--shadow-edge"] ?? "",
      ) ?? [];
    const row = resolved[theme]["--ui-bg"] ?? "";
    const under = [1, 3, 5].map((index) =>
      parseInt(row.slice(index, index + 2), 16),
    );
    const mixed = [red, green, blue].map((channel, index) =>
      Math.round(
        Number(channel) * Number(alpha) +
          (under[index] ?? 0) * (1 - Number(alpha)),
      ),
    );
    const edge = `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
    t.diagnostic(
      `${theme} edge ${edge} on --ui-bg ${row}: ${wcagContrast(edge, row).toFixed(2)}:1`,
    );
    assert.notEqual(edge, row, theme);
  }
});

await test("color.media-overlay is black and color.on-media-overlay is white in light and in dark, public, with dms.on-scrim the same color by alias, and dms.scrim and dms.scrim-strong are media-overlay at 60 % and 80 %; a pair that follows the theme, or a scrim that drifts from the overlay, fails it", () => {
  const { compiled } = compiledDefault();
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    const values = compiled.resolved[theme];
    assert.equal(values["--color-media-overlay"], "#000000", theme);
    assert.equal(values["--color-on-media-overlay"], "#ffffff", theme);
    assert.equal(
      values["--dms-on-scrim"],
      values["--color-on-media-overlay"],
      theme,
    );
    assert.equal(values["--dms-scrim"], "rgba(0, 0, 0, 0.6)", theme);
    assert.equal(values["--dms-scrim-strong"], "rgba(0, 0, 0, 0.8)", theme);
  }
  const names = new Set(compiled.publicVariables.map(({ name }) => name));
  assert.ok(names.has("--color-media-overlay"));
  assert.ok(names.has("--color-on-media-overlay"));
  assert.ok(
    wcagContrast("#ffffff", "#000000") >= 4.5,
    "text-on-media-overlay on bg-media-overlay",
  );
});

await test("--color-data-1 to --color-data-8 are the --dms-data-N colors of the theme, in the CSS of each context and in the resolved values, public; an alias that fixes the light value, a slot that points at another number, or one the contract leaves out fails it", () => {
  const { compiled } = compiledDefault();
  for (const slot of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const color = contextValues(compiled.css, `--color-data-${slot}`);
    const source = contextValues(compiled.css, `--dms-data-${slot}`);
    assert.deepEqual(color, source, `slot ${slot}`);
    for (const theme of /** @type {const} */ (["light", "dark"])) {
      assert.equal(
        compiled.resolved[theme][`--color-data-${slot}`],
        compiled.resolved[theme][`--dms-data-${slot}`],
        `${theme} slot ${slot}`,
      );
    }
  }
  assert.notEqual(
    compiled.resolved.light["--color-data-4"],
    compiled.resolved.dark["--color-data-4"],
  );
  assert.equal(compiled.resolved.dark["--color-data-4"], "#d08700");
});

await test("--color-brand-claude and --color-brand-openai are the owners' colors, the same in light and in dark, public, and a project adds its own color.brand.<name> next to them; a mark that follows the theme, or one the contract leaves out, fails it", () => {
  const dms = dmsDefaultDesign();
  const project = tokensDesign({
    base: {
      color: {
        brand: {
          mistral: {
            $type: "color",
            $value: srgb("#fa520f"),
            $extensions: { "com.antelopejs.dms": { public: true } },
          },
        },
      },
    },
  });
  const compiled = compileDesign([...dms.sources, project], dms);
  for (const [variable, hex] of [
    ["--color-brand-claude", "#d97757"],
    ["--color-brand-openai", "#10a37f"],
    ["--color-brand-mistral", "#fa520f"],
  ]) {
    assert.equal(compiled.resolved.light[variable], hex, variable);
    assert.equal(compiled.resolved.dark[variable], hex, variable);
    assert.ok(
      compiled.publicVariables.some(({ name }) => name === variable),
      variable,
    );
    assert.ok(
      Object.values(contextValues(compiled.css, variable)).every(
        (value) => value === hex,
      ),
      variable,
    );
  }
});
