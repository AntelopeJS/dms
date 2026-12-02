import type { LogoSlot } from "@antelopejs/interface-dms-builder";
import {
  Node,
  type ObjectLiteralExpression,
  type PropertyAssignment,
  type SourceFile,
  SyntaxKind,
} from "ts-morph";
import { LOGO_MODES, LOGO_SLOTS, type LogoMode } from "./design-logo-files";
import { isString } from "./scalar-guards";

/** The file of each slot by mode: paths, as an app config or a design names them. */
export type LogoPaths = Partial<
  Record<LogoSlot, Partial<Record<LogoMode, string>>>
>;

/** `branding.logo` of an app config, as the builder wrote it before `design/`: string literals only. */
export interface LegacyLogo {
  alt?: string;
  logos: LogoPaths;
}

const BRANDING_KEY = "branding";
const LOGO_KEY = "logo";
const ALT_KEY = "alt";
const WHITESPACE = /\s/g;
const EMPTY_OBJECT = "{}";

function objectOf(node: Node | undefined): ObjectLiteralExpression | undefined {
  if (Node.isObjectLiteralExpression(node)) {
    return node;
  }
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
    const declaration = node
      .getSourceFile()
      .getVariableDeclaration(node.getText());
    return objectOf(declaration?.getInitializer());
  }
  return undefined;
}

export function exportedObject(
  appConfig: SourceFile,
): ObjectLiteralExpression | undefined {
  const assignment = appConfig.getExportAssignment(
    (node) => !node.isExportEquals(),
  );
  return objectOf(assignment?.getExpression());
}

function propertyName(property: PropertyAssignment): string {
  const name = property.getNameNode();
  return Node.isStringLiteral(name) ? name.getLiteralValue() : name.getText();
}

function plainProperties(
  object: ObjectLiteralExpression,
): Map<string, PropertyAssignment> | undefined {
  const properties = new Map<string, PropertyAssignment>();
  for (const property of object.getProperties()) {
    if (!Node.isPropertyAssignment(property)) {
      return undefined;
    }
    properties.set(propertyName(property), property);
  }
  return properties;
}

type NamedProperty =
  | { kind: "absent" }
  | { kind: "plain"; property: PropertyAssignment }
  | { kind: "code" };

function namedProperty(
  object: ObjectLiteralExpression,
  key: string,
): NamedProperty {
  let found: NamedProperty = { kind: "absent" };
  for (const property of object.getProperties()) {
    if (Node.isSpreadAssignment(property)) {
      return { kind: "code" };
    }
    if (!Node.isPropertyAssignment(property)) {
      if (property.getName() === key) {
        return { kind: "code" };
      }
    } else if (propertyName(property) === key) {
      found = { kind: "plain", property };
    }
  }
  return found;
}

function literalText(property: PropertyAssignment): string | undefined {
  const initializer = property.getInitializer();
  return Node.isStringLiteral(initializer) ||
    Node.isNoSubstitutionTemplateLiteral(initializer)
    ? initializer.getLiteralValue()
    : undefined;
}

function objectValue(
  property: PropertyAssignment | undefined,
): ObjectLiteralExpression | undefined {
  const initializer = property?.getInitializer();
  return Node.isObjectLiteralExpression(initializer) ? initializer : undefined;
}

function brandingLogo(
  appConfig: SourceFile,
):
  | { branding: ObjectLiteralExpression; logo: PropertyAssignment }
  | string
  | undefined {
  const config = exportedObject(appConfig);
  if (!config) {
    return "the app config does not default-export an object literal";
  }
  const branding = namedProperty(config, BRANDING_KEY);
  if (branding.kind === "absent") {
    return undefined;
  }
  const brandingObject =
    branding.kind === "plain" ? objectValue(branding.property) : undefined;
  const logo = brandingObject && namedProperty(brandingObject, LOGO_KEY);
  if (!brandingObject || !logo || logo.kind === "code") {
    return "branding is set in code";
  }
  return logo.kind === "plain"
    ? { branding: brandingObject, logo: logo.property }
    : undefined;
}

function slotPaths(
  slot: LogoSlot,
  property: PropertyAssignment,
): Partial<Record<LogoMode, string>> | string {
  const object = objectValue(property);
  const properties = object && plainProperties(object);
  if (!properties) {
    return `branding.logo.${slot} is not an object literal of plain properties`;
  }
  const paths: Partial<Record<LogoMode, string>> = {};
  for (const [name, modeProperty] of properties) {
    const mode = LOGO_MODES.find((known) => known === name);
    const value = literalText(modeProperty);
    if (!mode || value === undefined) {
      return `branding.logo.${slot}.${name} is not a light or dark path written as a string`;
    }
    paths[mode] = value;
  }
  return paths;
}

/**
 * `branding.logo` of a layer's app config, read as the builder wrote it:
 * undefined when the app config sets none, and the reason when code the
 * builder does not rewrite sets it (an expression, a spread, a shorthand, a
 * method, an unknown key), which a migration leaves alone.
 */
export function readLegacyLogo(
  appConfig: SourceFile,
): LegacyLogo | string | undefined {
  const found = brandingLogo(appConfig);
  if (found === undefined || isString(found)) {
    return found;
  }
  const logoObject = objectValue(found.logo);
  const properties = logoObject && plainProperties(logoObject);
  if (!properties) {
    return "branding.logo is not an object literal of plain properties";
  }
  const legacy: LegacyLogo = { logos: {} };
  for (const [name, property] of properties) {
    const slot = LOGO_SLOTS.find((known) => known === name);
    if (name === ALT_KEY) {
      const alt = literalText(property);
      if (alt === undefined) {
        return "branding.logo.alt is not written as a string";
      }
      legacy.alt = alt;
    } else if (!slot) {
      return `branding.logo.${name} is not a logo slot`;
    } else {
      const paths = slotPaths(slot, property);
      if (isString(paths)) {
        return paths;
      }
      legacy.logos[slot] = paths;
    }
  }
  return legacy;
}

/**
 * Takes `branding.logo` out of the app config, in memory, and `branding` when
 * that leaves it empty. Does nothing when `readLegacyLogo` reads none.
 */
export function removeLegacyLogo(appConfig: SourceFile): void {
  const found = brandingLogo(appConfig);
  if (found === undefined || isString(found)) {
    return;
  }
  found.logo.remove();
  if (found.branding.getProperties().length > 0) {
    return;
  }
  const branding = found.branding.getParentIfKind(
    SyntaxKind.PropertyAssignment,
  );
  const config = branding?.getParentIfKind(SyntaxKind.ObjectLiteralExpression);
  branding?.remove();
  if (config && config.getText().replace(WHITESPACE, "") === EMPTY_OBJECT) {
    config.replaceWithText(EMPTY_OBJECT);
  }
}
