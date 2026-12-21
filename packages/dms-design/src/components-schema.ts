import { z } from "zod";
import { ROLES } from "./axes";
import {
  type AtomSettingKey,
  atomOf,
  type ComponentAtom,
  type ComponentAtomName,
  EVERY_INSTANCE,
  isChoiceKey,
  SETTING_CHOICES,
  SETTING_STEPS,
} from "./components";

const WIDE_ONLY: ReadonlySet<string> = new Set([
  "fill",
  "color",
  "primaryFill",
]);

function settingValues(
  atom: ComponentAtom,
  key: AtomSettingKey,
): readonly string[] {
  if (key === "fill") return atom.fills;
  if (key === "color") return ROLES;
  if (isChoiceKey(key)) return SETTING_CHOICES[key];
  return SETTING_STEPS[key];
}

const isRole = (name: string): boolean => ROLES.some((role) => role === name);

function isScopeOf(atom: ComponentAtom, scope: string): boolean {
  if (scope === EVERY_INSTANCE) return true;
  if (!atom.scoped) return false;
  const [role = "", fill, ...rest] = scope.split("-");
  if (rest.length > 0 || !isRole(role)) return false;
  return fill === undefined || atom.fills.includes(fill);
}

function atomSchema(name: ComponentAtomName) {
  const atom = atomOf(name);
  const settings = z.strictObject(
    Object.fromEntries(
      atom.keys.map((key) => {
        const values = settingValues(atom, key);
        return [
          key,
          z
            .string()
            .refine((value) => values.includes(value), {
              message: `must be one of ${values.join(", ")}`,
            })
            .optional(),
        ];
      }),
    ),
  );
  return z
    .record(z.string(), settings)
    .superRefine((scopes, context) => {
      for (const [scope, own] of Object.entries(scopes)) {
        if (!isScopeOf(atom, scope))
          context.addIssue({
            code: "custom",
            path: [scope],
            message: atom.scoped
              ? "a scope is *, a color role, or a role and a fill such as primary-solid"
              : "this atom is tuned as a whole: its only scope is *",
          });
        for (const key of Object.keys(own)) {
          if (scope !== EVERY_INSTANCE && WIDE_ONLY.has(key))
            context.addIssue({
              code: "custom",
              path: [scope, key],
              message:
                "the fill, the color role and the primary fill are defaults of the whole atom: set them under *",
            });
        }
      }
    })
    .optional();
}

/** The `components` of `theme.json`: the settings of each atom of the closed list, per scope. */
export const componentsSchema = z.strictObject({
  button: atomSchema("button"),
  badge: atomSchema("badge"),
  input: atomSchema("input"),
  card: atomSchema("card"),
  label: atomSchema("label"),
  sidebar: atomSchema("sidebar"),
  nav: atomSchema("nav"),
  iconWell: atomSchema("iconWell"),
  surface: atomSchema("surface"),
  chart: atomSchema("chart"),
  canvas: atomSchema("canvas"),
});
