import { compileDesign, dmsDefaultDesign } from "@antelopejs/dms-design";
import { expect, it } from "vitest";
import { outputsCompiler } from "../build/dms-design-outputs.ts";
import {
  color,
  dirs,
  serve,
  stylesheet,
  useDesignProjects,
  write,
  writeJson,
} from "./helpers/dms-design-server";

const ROOT = ":root[data-dms-studio]";
const STUDIO = [
  ROOT,
  `${ROOT}.dark`,
  `${ROOT}.dms-increase-contrast`,
  `${ROOT}.dms-increase-contrast.dark`,
] as const;
const PLATFORM = [
  ":root, :host",
  ":root",
  ".dark",
  ":root.dms-increase-contrast",
  ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark",
] as const;
const ASSISTANT_FOLLOWS = "secondary";
const HOSTED_FONT_FILE = "manrope-5.3.0-latin-wght-normal.woff2";

const defaults = dmsDefaultDesign();
const compiledDefault = compileDesign(defaults.sources, defaults);
const SCHEMES = [
  { rule: STUDIO[0], values: compiledDefault.resolved.light },
  { rule: STUDIO[1], values: compiledDefault.resolved.dark },
  { rule: STUDIO[2], values: compiledDefault.increasedContrast.light },
  { rule: STUDIO[3], values: compiledDefault.increasedContrast.dark },
] as const;

useDesignProjects();

interface Rule {
  readonly layer: string;
  readonly declarations: ReadonlyMap<string, string>;
}

/** The rules of the `theme` and `dms` layers of the stylesheet the plugin generates, by selector. */
function rulesOf(css: string): Map<string, Rule> {
  const rules = new Map<string, Rule>();
  let layer: string | undefined;
  let declarations: Map<string, string> | undefined;
  for (const line of css.split("\n")) {
    const opened = /^@layer (\S+) \{$/u.exec(line);
    if (opened?.[1] !== undefined) {
      layer = opened[1];
    } else if (line === "}") {
      layer = undefined;
    } else if (layer !== undefined) {
      const selector = /^ {2}(.+) \{$/u.exec(line)?.[1];
      const declaration = /^ {4}(--[\w-]+): (.+);$/u.exec(line);
      if (selector !== undefined) {
        declarations = new Map();
        rules.set(selector, { layer, declarations });
      } else if (declaration?.[1] !== undefined) {
        declarations?.set(declaration[1], declaration[2] ?? "");
      }
    }
  }
  return rules;
}

function generated(): string {
  return outputsCompiler(dirs.project).code("stylesheet");
}

function studioBlock(css: string): string {
  const start = css.indexOf(`@layer dms {\n  ${ROOT} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf("\n}\n", start));
}

function declarationsOf(rules: Map<string, Rule>, selector: string) {
  const rule = rules.get(selector);
  if (rule === undefined) throw new Error(`the stylesheet has no ${selector}`);
  return rule.declarations;
}

/** A design system that differs from the DMS default in every way the Studio draws: each role's palette, the neutral, the backgrounds, the radius, the fonts, in light, dark and increased contrast. */
function writeDifferentPlatform(): void {
  const fontFamily = (...names: string[]) => ({
    $type: "fontFamily",
    $value: names,
  });
  writeJson("design/theme.json", {
    resolver: "tokens/design.resolver.json",
    roles: {
      primary: "indigo",
      secondary: "rose",
      success: "lime",
      info: "sky",
      warning: "orange",
      error: "fuchsia",
      neutral: "slate",
    },
    inputRoles: { assistant: "info" },
  });
  writeJson("design/tokens/design.resolver.json", {
    version: "2025.10",
    modifiers: {
      theme: {
        default: "light",
        contexts: {
          light: [{ $ref: "light.tokens.json" }],
          dark: [{ $ref: "dark.tokens.json" }],
        },
      },
      contrast: {
        default: "normal",
        contexts: {
          normal: [],
          increased: [{ $ref: "increased-contrast.tokens.json" }],
        },
      },
    },
    resolutionOrder: [
      { $ref: "#/modifiers/theme" },
      { $ref: "#/modifiers/contrast" },
    ],
  });
  writeJson("design/tokens/light.tokens.json", {
    ui: {
      bg: color("#fdf6e3"),
      "bg-muted": color("#eee8d5"),
      radius: { $type: "dimension", $value: { value: 1.25, unit: "rem" } },
    },
    color: {
      dms: { 500: color("#ff00aa") },
      neutral: { 500: color("#8b4513"), 900: color("#2b1b0e") },
    },
    font: {
      sans: fontFamily("Manrope", "Georgia", "serif"),
      mono: fontFamily("Fira Code", "monospace"),
      heading: fontFamily("Fraunces", "serif"),
    },
  });
  writeJson("design/tokens/dark.tokens.json", {
    ui: { bg: color("#1c1917"), "bg-muted": color("#0c0a09") },
  });
  writeJson("design/tokens/increased-contrast.tokens.json", {
    ui: { border: color("#ff0000") },
  });
  write(`design/fonts/${HOSTED_FONT_FILE}`, "wOF2".padEnd(8192, "\0"));
}

it("writes one rule for each scheme on the root alone, in the dms layer, and no other rule for the Studio; a descendant `.dark`, which the canvas cards match, or a layer the platform's rules outweigh, fails it", () => {
  writeDifferentPlatform();
  const rules = rulesOf(generated());
  const studio = [...rules].filter(([selector]) =>
    selector.includes("data-dms-studio"),
  );
  expect(studio.map(([selector]) => selector)).toEqual([...STUDIO]);
  for (const [selector, { layer }] of studio) {
    expect(selector).toMatch(/^:root\[data-dms-studio\][^\s,]*$/u);
    expect(layer).toBe("dms");
  }
});

it("draws the same Studio rules over a platform system that differs in every role, the neutral, the backgrounds, the radius and the fonts as over none; a Studio compiled over the platform system fails it", () => {
  const withoutPlatform = generated();
  writeDifferentPlatform();
  const withPlatform = generated();
  const platform = rulesOf(withPlatform);
  expect(declarationsOf(platform, ":root").get("--ui-bg")).toBe("#fdf6e3");
  expect(declarationsOf(platform, ".dark").get("--ui-bg")).toBe("#1c1917");
  expect(
    declarationsOf(platform, ":root.dms-increase-contrast").get("--ui-border"),
  ).toBe("#ff0000");
  expect(studioBlock(withPlatform)).toBe(studioBlock(withoutPlatform));
});

it("declares in each Studio rule every variable any block of the platform system declares; a Studio of the resolved values alone, which has no `--shadow-halo` (it holds currentColor), or of the blocks of one scheme, fails it", () => {
  writeDifferentPlatform();
  const rules = rulesOf(generated());
  const platformNames = new Set(
    PLATFORM.flatMap((selector) => [...declarationsOf(rules, selector).keys()]),
  );
  expect(platformNames).toContain("--shadow-halo");
  expect(platformNames).toContain("--color-data-4");
  expect(platformNames).toContain("--dms-accent");
  for (const selector of STUDIO) {
    const declared = declarationsOf(rules, selector);
    expect(
      [...platformNames].filter((name) => !declared.has(name)),
      selector,
    ).toEqual([]);
  }
});

it("gives each rule the default's value in its own scheme, whatever the platform system sets; a Studio that holds the platform's value, or one scheme's value under another's, fails it", () => {
  writeDifferentPlatform();
  const rules = rulesOf(generated());
  const names = [
    "--ui-bg",
    "--ui-border",
    "--ui-primary",
    "--ui-color-primary-500",
    "--ui-radius",
    "--font-sans",
    "--color-neutral-500",
    "--color-dms-500",
    "--dms-accent",
    "--dms-assistant-tint",
  ];
  for (const { rule, values } of SCHEMES) {
    const declared = declarationsOf(rules, rule);
    for (const name of names) {
      expect(declared.get(name), `${name} in ${rule}`).toBe(values[name]);
    }
  }
  const light = declarationsOf(rules, STUDIO[0]);
  const dark = declarationsOf(rules, STUDIO[1]);
  expect(light.get("--ui-bg")).toBe("#ffffff");
  expect(dark.get("--ui-bg")).not.toBe(light.get("--ui-bg"));
  expect(light.get("--ui-primary")).not.toBe(dark.get("--ui-primary"));
});

it("gives the input role the steps of the role it follows in the default, in every scheme; a Studio that leaves `assistant` to Nuxt UI, which reads the platform's palette, fails it", () => {
  writeDifferentPlatform();
  const rules = rulesOf(generated());
  const steps = Object.keys(compiledDefault.resolved.light)
    .map((name) =>
      new RegExp(`^--ui-color-${ASSISTANT_FOLLOWS}-(\\d+)$`, "u").exec(name),
    )
    .flatMap((match) => (match?.[1] === undefined ? [] : [match[1]]));
  expect(steps).toHaveLength(11);
  for (const { rule, values } of SCHEMES) {
    const declared = declarationsOf(rules, rule);
    for (const step of steps) {
      expect(declared.get(`--ui-color-assistant-${step}`), rule).toBe(
        values[`--ui-color-${ASSISTANT_FOLLOWS}-${step}`],
      );
    }
  }
});

it("leaves the platform system's hosted @font-face rules in the stylesheet and draws the Studio in the default's fonts; a Studio that replaces the faces, or follows the platform's font tokens, fails it", () => {
  writeDifferentPlatform();
  const css = generated();
  expect(css.match(/@font-face \{/gu)).toHaveLength(1);
  expect(css).toContain('font-family: "Manrope";');
  expect(studioBlock(css)).not.toContain("@font-face");
  const rules = rulesOf(css);
  expect(declarationsOf(rules, ":root").get("--font-sans")).toContain(
    "Manrope",
  );
  for (const { rule, values } of SCHEMES) {
    const declared = declarationsOf(rules, rule);
    expect(declared.get("--font-sans")).toBe(values["--font-sans"]);
    expect(declared.get("--font-heading")).toBe(values["--font-heading"]);
    expect(declared.get("--font-mono")).toBe(values["--font-mono"]);
  }
});

it("serves the four Studio rules in the dms layer through the stylesheet Tailwind compiles, byte for byte the same over two platform systems; a rule the compilation drops or moves out of the layer fails it", async () => {
  const studioOf = async () => {
    const server = await serve();
    const css = await stylesheet(server);
    await server.close();
    return STUDIO.map((selector) => {
      const head = `\n  ${selector} {\n`;
      const start = css.indexOf(head);
      expect(start, selector).toBeGreaterThanOrEqual(0);
      const before = css.slice(0, start);
      expect(before.lastIndexOf("\n@layer dms {")).toBeGreaterThan(
        before.lastIndexOf("\n}\n"),
      );
      return css.slice(start, css.indexOf("\n  }\n", start));
    }).join("\n");
  };
  const withoutPlatform = await studioOf();
  writeDifferentPlatform();
  const withPlatform = await studioOf();
  expect(withPlatform).toContain("--ui-bg: #ffffff;");
  expect(withPlatform).toContain("--ui-bg: #10151a;");
  expect(withPlatform).toBe(withoutPlatform);
}, 30_000);
