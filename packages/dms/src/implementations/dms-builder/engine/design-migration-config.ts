import { PALETTE_STEPS, ROLES, type Role } from "@antelopejs/dms-design";
import {
  Node,
  type ObjectLiteralExpression,
  type PropertyAssignment,
  type SourceFile,
} from "ts-morph";
import type {
  KeptThemeValue,
  MovedThemeValue,
} from "@antelopejs/interface-dms-builder";
import { literalString, propertyKey } from "./constant-value";
import { exportedObject } from "./design-legacy-logos";

const TAILWIND_PALETTES = new Set(
  "slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink rose taupe mauve mist olive".split(
    " ",
  ),
);

/** The palettes a role may name: `declared` by a stylesheet or a design, and `complete`, with every step in the design once migrated. */
export interface RolePalettes {
  readonly declared: ReadonlySet<string>;
  readonly complete: ReadonlySet<string>;
}

/** The palettes of `declared` with those whose every step `held`, the variables the design holds, has. */
export function rolePalettes(
  declared: ReadonlySet<string>,
  held: ReadonlySet<string>,
): RolePalettes {
  const complete = [...declared].filter((palette) =>
    PALETTE_STEPS.every((step) => held.has(`--color-${palette}-${step}`)),
  );
  return { declared, complete: new Set(complete) };
}

export interface ColorMigration {
  readonly roles: Readonly<Partial<Record<Role, string>>>;
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

function nameOf(property: Node): string | undefined {
  if (
    !Node.isPropertyAssignment(property) &&
    !Node.isShorthandPropertyAssignment(property) &&
    !Node.isMethodDeclaration(property)
  ) {
    return undefined;
  }
  return propertyKey(property.getNameNode());
}

function assignment(
  object: ObjectLiteralExpression,
  key: string,
): PropertyAssignment | undefined {
  return object
    .getProperties()
    .find(
      (property): property is PropertyAssignment =>
        Node.isPropertyAssignment(property) && nameOf(property) === key,
    );
}

function hasSpread(object: ObjectLiteralExpression): boolean {
  return object
    .getProperties()
    .some((property) => Node.isSpreadAssignment(property));
}

function removeIfEmpty(parent: ObjectLiteralExpression, key: string): void {
  const property = assignment(parent, key);
  const value = property?.getInitializer();
  if (
    Node.isObjectLiteralExpression(value) &&
    value.getProperties().length === 0
  )
    property?.remove();
}

function colorKeepReason(
  key: string,
  palette: string | undefined,
  spread: boolean,
  { declared, complete }: RolePalettes,
): string | undefined {
  if (spread)
    return "its object spreads another one, whose keys moving it could let through";
  if (palette === undefined)
    return "set with code the migration does not evaluate";
  if (!ROLES.some((role) => role === key)) {
    return `${key} is not one of the seven roles (D28): Nuxt UI reads it from the app config`;
  }
  if (complete.has(palette) || TAILWIND_PALETTES.has(palette)) return undefined;
  return declared.has(palette)
    ? `the design system would not hold every step of the palette ${palette}, which a role needs`
    : `no stylesheet, design or Tailwind palette is named ${palette}`;
}

export function migrateColors(
  appConfig: SourceFile,
  file: string,
  palettes: RolePalettes,
): ColorMigration {
  const config = exportedObject(appConfig);
  if (config === undefined) {
    return {
      roles: {},
      moved: [],
      kept: [
        {
          from: file,
          what: "export default",
          reason:
            "the app config does not default-export an object literal: read it by hand",
        },
      ],
    };
  }
  const ui = assignment(config, "ui")?.getInitializer();
  const colors = Node.isObjectLiteralExpression(ui)
    ? assignment(ui, "colors")?.getInitializer()
    : undefined;
  if (!Node.isObjectLiteralExpression(colors)) {
    return {
      roles: {},
      moved: [],
      kept:
        colors === undefined
          ? []
          : [
              {
                from: file,
                what: "ui.colors",
                reason: "set with code the migration does not evaluate",
              },
            ],
    };
  }
  const roles: Partial<Record<Role, string>> = {};
  const moved: MovedThemeValue[] = [];
  const kept: KeptThemeValue[] = [];
  const spread =
    hasSpread(colors) ||
    (Node.isObjectLiteralExpression(ui) && hasSpread(ui)) ||
    hasSpread(config);
  for (const property of colors.getProperties()) {
    const key = nameOf(property) ?? property.getText();
    const palette = Node.isPropertyAssignment(property)
      ? literalString(property.getInitializer())
      : undefined;
    const what = `ui.colors.${key}${palette === undefined ? "" : ` = ${palette}`}`;
    const reason = colorKeepReason(key, palette, spread, palettes);
    const role = ROLES.find((candidate) => candidate === key);
    if (reason !== undefined || role === undefined || palette === undefined) {
      kept.push({
        from: file,
        what,
        reason: reason ?? "set with code the migration does not evaluate",
      });
      continue;
    }
    roles[role] = palette;
    moved.push({ from: file, what, to: `theme.json roles.${role}` });
    property.remove();
  }
  if (Node.isObjectLiteralExpression(ui)) {
    removeIfEmpty(ui, "colors");
    removeIfEmpty(config, "ui");
  }
  return { roles, moved, kept };
}

export function keptConfigKeys(
  appConfig: SourceFile,
  file: string,
): KeptThemeValue[] {
  const config = exportedObject(appConfig);
  if (config === undefined) return [];
  const kept: KeptThemeValue[] = [];
  for (const property of config.getProperties()) {
    const key = nameOf(property) ?? property.getText();
    const value = Node.isPropertyAssignment(property)
      ? property.getInitializer()
      : undefined;
    if (
      (key === "ui" || key === "branding") &&
      Node.isObjectLiteralExpression(value)
    ) {
      for (const inner of value.getProperties()) {
        const name = nameOf(inner) ?? inner.getText();
        if (
          (key === "ui" && name === "colors") ||
          (key === "branding" && name === "logo")
        ) {
          continue;
        }
        kept.push({
          from: file,
          what: `${key}.${name}`,
          reason:
            key === "ui"
              ? "Nuxt UI settings stay in the app config: design/ holds no component settings yet (D14)"
              : "branding outside the logos stays in the app config",
        });
      }
      continue;
    }
    kept.push({
      from: file,
      what: key,
      reason: "app config outside the design system",
    });
  }
  return kept;
}

export function isEmptyAppConfig(appConfig: SourceFile): boolean {
  return (
    appConfig.getStatements().length === 1 &&
    exportedObject(appConfig)?.getProperties().length === 0
  );
}
