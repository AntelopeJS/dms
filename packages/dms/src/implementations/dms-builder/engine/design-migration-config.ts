import { ROLES, type Role } from "@antelopejs/dms-design";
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

/** The palettes Tailwind ships, which every DMS dashboard loads. */
const TAILWIND_PALETTES = new Set(
  "slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo violet purple fuchsia pink rose taupe mauve mist olive".split(
    " ",
  ),
);

/** What the colors of the app config give the design. */
export interface ColorMigration {
  readonly roles: Readonly<Partial<Record<Role, string>>>;
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

function objectOf(node: Node | undefined): ObjectLiteralExpression | undefined {
  if (Node.isObjectLiteralExpression(node)) return node;
  if (Node.isCallExpression(node)) {
    const [config, ...rest] = node.getArguments();
    return rest.length === 0 ? objectOf(config) : undefined;
  }
  if (
    Node.isAsExpression(node) ||
    Node.isSatisfiesExpression(node) ||
    Node.isParenthesizedExpression(node)
  ) {
    return objectOf(node.getExpression());
  }
  if (Node.isIdentifier(node)) {
    return objectOf(
      node
        .getSourceFile()
        .getVariableDeclaration(node.getText())
        ?.getInitializer(),
    );
  }
  return undefined;
}

/** The object the app config default-exports: a literal, `defineDmsAppConfig({…})`, a cast or a local const of one. */
export function appConfigObject(
  sourceFile: SourceFile,
): ObjectLiteralExpression | undefined {
  return objectOf(
    sourceFile
      .getExportAssignment((node) => !node.isExportEquals())
      ?.getExpression(),
  );
}

function nameOf(property: Node): string | undefined {
  if (
    !Node.isPropertyAssignment(property) &&
    !Node.isShorthandPropertyAssignment(property) &&
    !Node.isMethodDeclaration(property)
  ) {
    return undefined;
  }
  const name = property.getNameNode();
  return Node.isStringLiteral(name) ? name.getLiteralValue() : name.getText();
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

function literalText(node: Node | undefined): string | undefined {
  return Node.isStringLiteral(node) ||
    Node.isNoSubstitutionTemplateLiteral(node)
    ? node.getLiteralValue()
    : undefined;
}

/** Whether a spread of the object may set keys the migration cannot see, so removing one could let the spread's show. */
function hasSpread(object: ObjectLiteralExpression): boolean {
  return object
    .getProperties()
    .some((property) => Node.isSpreadAssignment(property));
}

/** Removes `key` from `parent` when it holds an empty object literal. */
function removeIfEmpty(parent: ObjectLiteralExpression, key: string): void {
  const property = assignment(parent, key);
  const value = property?.getInitializer();
  if (
    Node.isObjectLiteralExpression(value) &&
    value.getProperties().length === 0
  )
    property?.remove();
}

/** Why a key of `ui.colors` stays in the app config, or undefined when it moves. */
function colorKeepReason(
  key: string,
  palette: string | undefined,
  spread: boolean,
  palettes: ReadonlySet<string>,
): string | undefined {
  if (spread)
    return "its object spreads another one, whose keys moving it could let through";
  if (palette === undefined)
    return "set with code the migration does not evaluate";
  if (!ROLES.some((role) => role === key)) {
    return `${key} is not one of the seven roles (D28): Nuxt UI reads it from the app config`;
  }
  return palettes.has(palette) || TAILWIND_PALETTES.has(palette)
    ? undefined
    : `no stylesheet, design or Tailwind palette is named ${palette}`;
}

/**
 * Moves the palette of each of the seven roles out of `ui.colors`, in memory:
 * the key leaves the app config when its value is a palette name written as
 * a string and Tailwind, the DMS, the project's design or its stylesheets
 * declare that palette. A key held in code, behind a spread, outside the
 * seven roles or naming an unknown palette stays, with its reason.
 */
export function migrateColors(
  appConfig: SourceFile,
  file: string,
  palettes: ReadonlySet<string>,
): ColorMigration {
  const config = appConfigObject(appConfig);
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
      ? literalText(property.getInitializer())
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

/** The keys the app config sets that the migration leaves, each with why: the rest of the app config is the layer's. */
export function keptConfigKeys(
  appConfig: SourceFile,
  file: string,
): KeptThemeValue[] {
  const config = appConfigObject(appConfig);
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
        if (key === "ui" && name === "colors") continue;
        kept.push({
          from: file,
          what: `${key}.${name}`,
          reason:
            key === "ui"
              ? "Nuxt UI settings stay in the app config: design/ holds no component settings yet (D14)"
              : name === "logo"
                ? "logos the app config sets with code stay there"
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

/** Whether the app config sets nothing any more: its default export is an empty object and it holds no other statement. */
export function isEmptyAppConfig(appConfig: SourceFile): boolean {
  return (
    appConfig.getStatements().length === 1 &&
    appConfigObject(appConfig)?.getProperties().length === 0
  );
}
