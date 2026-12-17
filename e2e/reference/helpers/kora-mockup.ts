import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  DESIGN_PRESETS,
  type DesignPreset,
  designPresetDirectory,
  readDesign,
} from "@antelopejs/dms-design";
import { z } from "zod";

/** The seeded mockup every design system is checked on: `packages/dms/playground/mockups/kora`. */
const SEED = "kora";

/** The page of the seed that is drawn. */
export const KORA_PAGE = "tableau-de-bord";

export const SCHEMES = ["light", "dark"] as const;
export type Scheme = (typeof SCHEMES)[number];

/** A folder of `design-systems/`, or `default` for `design/`, as a mockup's `design` takes it. */
const designSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);

/**
 * The design systems the page is checked under: `DMS_REFERENCE_DESIGNS`,
 * comma separated, `default` and every preset the DMS ships when it is unset
 * or empty.
 */
export function parseDesigns(value: string | undefined): readonly string[] {
  const names = value?.trim()
    ? value.split(",")
    : ["default", ...DESIGN_PRESETS];
  return z
    .array(designSchema)
    .nonempty()
    .parse(names.map((name) => name.trim()));
}

function presetNamed(design: string): DesignPreset | undefined {
  return DESIGN_PRESETS.find((preset) => preset === design);
}

/** The schemes `design` is drawn in: the color modes of a preset that supports one, both otherwise. */
export function schemesOf(design: string): readonly Scheme[] {
  const preset = presetNamed(design);
  const modes =
    preset && readDesign(designPresetDirectory(preset))?.envelope.colorModes;
  return modes ? SCHEMES.filter((scheme) => modes.includes(scheme)) : SCHEMES;
}

/**
 * Puts the design system `design` in a run's playground: a preset is copied to
 * `design-systems/<design>/`. A mockup whose `design` names a folder the
 * project does not have falls back to the platform system without a word, so
 * the folder is checked, a preset's or one the playground ships.
 */
function installDesign(playground: string, design: string): void {
  if (design === "default") return;
  const folder = join(playground, "design-systems", design);
  const preset = presetNamed(design);
  if (preset)
    cpSync(designPresetDirectory(preset), folder, { recursive: true });
  if (!existsSync(join(folder, "theme.json"))) {
    throw new Error(`the playground has no design system ${folder}`);
  }
}

const seedSchema = z.looseObject({
  pages: z.array(
    z.looseObject({
      id: z.string(),
      options: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
});

/**
 * Writes the mockup `name` into a run's playground: the seed drawn with
 * `design`, installed first, its page `KORA_PAGE` in `scheme`.
 */
export function writeKoraMockup(
  playground: string,
  name: string,
  design: string,
  scheme: Scheme,
): void {
  installDesign(playground, design);
  const seed = seedSchema.parse(
    JSON.parse(
      readFileSync(join(playground, "mockups", SEED, "spec.json"), "utf8"),
    ),
  );
  const folder = join(playground, "mockups", name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "spec.json"),
    JSON.stringify({
      ...seed,
      design,
      pages: seed.pages.map((page) =>
        page.id === KORA_PAGE
          ? { ...page, options: { ...page.options, theme: scheme } }
          : page,
      ),
    }),
  );
}
