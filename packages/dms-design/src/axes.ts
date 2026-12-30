/**
 * The resolver modifiers the DMS compiles to CSS, each with its contexts, the
 * default first. `theme` follows the `.dark` class and `contrast` the
 * `dms-increase-contrast` class that Settings › Appearance sets.
 */
export const AXES = {
  theme: ["light", "dark"],
  contrast: ["normal", "increased"],
} as const;

/** A modifier name of {@link AXES}. */
export type Axis = keyof typeof AXES;

/** A context of the modifier `A`. */
export type AxisContext<A extends Axis> = (typeof AXES)[A][number];

/** One context per axis: what the resolver resolves the tokens for. */
export type DesignInput = { readonly [A in Axis]: AxisContext<A> };

/** The input every axis default makes: light theme, normal contrast. */
export const DEFAULT_INPUT: DesignInput = {
  theme: "light",
  contrast: "normal",
};

/** An axis set to one of its contexts: when a resolver source applies. */
export type AxisCondition = {
  readonly [A in Axis]: { readonly axis: A; readonly context: AxisContext<A> };
}[Axis];

/** Every context of every axis, in the order the DMS writes them. */
export const CONDITIONS: readonly AxisCondition[] = [
  ...AXES.theme.map((context): AxisCondition => ({ axis: "theme", context })),
  ...AXES.contrast.map((context): AxisCondition => ({
    axis: "contrast",
    context,
  })),
];

/**
 * The seven Nuxt UI color roles, a closed list: a design system points each
 * one at a palette, and declares no role of its own.
 */
export const ROLES = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
  "neutral",
] as const;

/** One of {@link ROLES}. */
export type Role = (typeof ROLES)[number];

export function isRole(name: string): name is Role {
  return ROLES.some((role) => role === name);
}

const INPUT_ROLE_NAME = /[a-z][\da-z]*(?:-[a-z][\da-z]*)*/u.source;

export const INPUT_ROLE = new RegExp(`^${INPUT_ROLE_NAME}$`, "u");

export const INPUT_ROLE_RULE =
  "an input role is lowercase words joined by -, each starting with a letter";

export const ROLE_SHADE = new RegExp(`^(${INPUT_ROLE_NAME})-(\\d+)$`, "u");
