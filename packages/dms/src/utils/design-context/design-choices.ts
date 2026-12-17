import {
  type AtomSettingKey,
  COMPONENT_ATOMS,
  type ComponentAtomName,
  type DesignPreset,
  EVERY_INSTANCE,
  ROLES,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "@antelopejs/dms-design";

export const PRESET_LOOKS: Record<DesignPreset, string> = {
  clean:
    "blue on white, light lines, rounded corners: close to the DMS default",
  editorial:
    "a cream page, a dark green sidebar, serif headings and figures, thin rules, terracotta and green charts",
  brutalist:
    "a yellow sidebar, thick black borders, heavy type, a solid black active item, outlined bars",
  pastel:
    "a lavender canvas, 24 px corners, pill buttons and bars, a floating sidebar",
  terminal:
    "dark only, monospace everywhere, square corners, a solid lime active item, hatched secondary series, wide-spaced labels",
};

const SETTING_VALUES = new Map<string, readonly string[]>([
  ...Object.entries(SETTING_STEPS),
  ...Object.entries(SETTING_CHOICES),
]);

export interface AtomSettingChoice {
  key: AtomSettingKey;
  values: readonly string[];
  /** Whether the setting is a named choice, whose first value is the default. A stepped setting has none: it keeps the DMS default until set. */
  named: boolean;
}

export interface AtomChoices {
  name: ComponentAtomName;
  /** Whether a setting can be set for one color role or one fill, besides `*`. */
  scoped: boolean;
  fills: readonly string[];
  settings: AtomSettingChoice[];
}

function valuesOf(
  fills: readonly string[],
  key: AtomSettingKey,
): readonly string[] {
  if (key === "fill") return fills;
  if (key === "color") return ROLES;
  return SETTING_VALUES.get(key) ?? [];
}

export function atomChoices(): AtomChoices[] {
  return [...COMPONENT_ATOMS].map(([name, atom]) => ({
    name,
    scoped: atom.scoped,
    fills: atom.fills,
    settings: atom.keys.map((key) => ({
      key,
      values: valuesOf(atom.fills, key),
      named: Object.hasOwn(SETTING_CHOICES, key),
    })),
  }));
}

function codes(values: readonly string[]): string {
  return values.map((value) => `\`${value}\``).join(", ");
}

export function scopesOf({ scoped, fills, settings }: AtomChoices): string {
  if (!scoped) return `\`${EVERY_INSTANCE}\` only`;
  const wide = settings
    .filter(({ key, named }) => named || key === "fill" || key === "color")
    .map(({ key }) => key);
  return `\`${EVERY_INSTANCE}\`, a color role (\`primary\`), or a role and a fill (\`primary-${fills[0] ?? "solid"}\`), ${codes(wide).replace(/, (?=[^,]*$)/u, " and ")} under \`${EVERY_INSTANCE}\` only`;
}

export function atomLine(atom: AtomChoices): string {
  const settings = atom.settings.map(({ key, values, named }) =>
    named || key === "fill" ? `\`${key}\` (${codes(values)})` : `\`${key}\``,
  );
  return `\`${atom.name}\` takes ${settings.join(", ")} at ${scopesOf(atom)}`;
}

export function stepsLine(): string {
  const steps = Object.entries(SETTING_STEPS).map(
    ([key, values]) => `\`${key}\` ${codes(values)}`,
  );
  return `A stepped setting takes one of its steps: ${steps.join("; ")}. \`color\` takes a color role.`;
}

export function componentsDescription(): string {
  return `The settings of the atoms the design system tunes, per scope: \`{ "button": { "*": { "radius": "full" }, "primary-solid": { "padX": "4" } } }\`. ${atomChoices().map(atomLine).join("; ")}. The first value of a named choice is its default. ${stepsLine()} \`null\` removes a setting, a scope or an atom.`;
}
