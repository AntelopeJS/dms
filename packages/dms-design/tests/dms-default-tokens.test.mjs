import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  DEFAULT_INPUT,
  dmsDefaultDesign,
  resolveDesign,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import { blockOf } from "./helpers/designs.mjs";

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
  "--dms-success-line",
  "--dms-success-tint",
  "--dms-surface-card",
  "--dms-warning-line",
  "--dms-warning-tint",
  "--font-heading",
  "--font-mono",
  "--font-sans",
  "--font-weight-medium",
  "--font-weight-normal",
  "--font-weight-semibold",
  "--radius-lg",
  "--radius-md",
  "--radius-sm",
  "--radius-xl",
  "--radius-xs",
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

await test("the DMS default holds every Tailwind 4.3.5 palette with its eleven steps 50 to 950 in OKLCH, Tailwind's neutral as Nuxt UI's old-neutral, leaves them out of its CSS since Tailwind and Nuxt UI declare them, and gives every step in sRGB to the resolved values, where each DMS formula then reduces to a value; a default missing a palette or a step, or one that writes them twice, fails it", () => {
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
      Object.keys(formulasOf[theme]).filter(
        (variable) => compiled.resolved[theme][variable] === undefined,
      ),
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
