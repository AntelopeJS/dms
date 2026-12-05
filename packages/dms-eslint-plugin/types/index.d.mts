/** A design-system rule, enabled as `dms/<rule>`. */
export type DesignSystemRule =
  | "no-raw-control"
  | "no-hard-colour"
  | "no-off-scale-text"
  | "no-off-scale-typography"
  | "no-off-scale-radius"
  | "no-raw-shadow"
  | "no-off-scale-spacing";

/**
 * The flat config of `configs.recommended`: every design-system rule as an
 * error on a frontend layer's `.vue` and script files, its tests, stories,
 * fixtures and declarations left out.
 */
export interface DesignSystemConfig {
  name: string;
  files: string[];
  ignores: string[];
  plugins: { dms: DesignSystemPlugin };
  rules: Record<`dms/${DesignSystemRule}`, "error">;
}

/**
 * The DMS design system's ESLint plugin. Its rules report, in `.vue`
 * templates and scripts and in script files, a raw HTML control, a hard
 * colour, and a text size, weight, line height, letter spacing, radius, shadow
 * or spacing off the design system's scales, and each message names the atom,
 * token or class to use. Append `configs.recommended` to the layer's flat
 * config, after the config that parses `.vue` and TypeScript.
 */
export interface DesignSystemPlugin {
  meta: { name: string; version?: string; namespace: string };
  rules: Record<
    DesignSystemRule,
    {
      meta: object;
      create(
        context: never,
      ): Record<string, ((...nodes: unknown[]) => void) | undefined>;
    }
  >;
  configs: { recommended: DesignSystemConfig };
}

declare const plugin: DesignSystemPlugin;
export default plugin;
