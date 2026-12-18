/** A design-system rule, enabled as `dms/<rule>`. */
export type DesignSystemRule =
  | "no-raw-control"
  | "no-undo-class"
  | "no-hard-colour"
  | "no-off-scale-text"
  | "no-off-scale-typography"
  | "no-off-scale-radius"
  | "no-raw-shadow"
  | "no-off-scale-spacing"
  | "no-arbitrary-layer"
  | "no-raw-effect"
  | "no-unknown-variable"
  | "no-raw-border-width"
  | "no-full-radius"
  | "no-mono-outside-code"
  | "no-raw-nav-style"
  | "no-fixed-surface-shadow"
  | "no-fixed-card-frame";

/**
 * One flat config object of `configs.recommended`: every design-system rule
 * as an error. The first reads a frontend layer's `.vue` and script files; the
 * second reads its `.css` files with the `dms/css` language and leaves out
 * `no-raw-control` and `no-undo-class`, which read templates. Tests, stories, fixtures and declarations are left out.
 */
export interface DesignSystemConfig {
  name: string;
  files: string[];
  ignores: string[];
  plugins: { dms: DesignSystemPlugin };
  language?: "dms/css";
  rules: Partial<Record<`dms/${DesignSystemRule}`, "error">>;
}

/**
 * The shared settings the rules read, under `settings.dms`.
 */
export interface DesignSystemSettings {
  /**
   * Names of CSS variables a file may read besides those of the design:
   * a project's tokens, a layer's own stylesheet, a library's. A trailing `*`
   * matches a prefix, as in `--vf-*`.
   */
  variables?: string[];
  /**
   * Marks the file as one that renders an e-mail, where a mail client drops
   * CSS variables: declarations take the concrete value of a step and every
   * CSS variable is reported. `false` turns the mode off. Without it, a file
   * under an `emails` folder of the working directory, one that imports
   * `vue-email` or `@vue-email/…`, or a `.vue` that renders a vue-email
   * component is an e-mail.
   */
  email?: boolean;
}

/** A file ESLint hands to a language. */
export interface DesignSystemFile {
  path: string;
  physicalPath: string;
  bom: boolean;
  body: string | Uint8Array;
}

/** The root of a parsed stylesheet. */
export interface DesignSystemStylesheet {
  type: "Stylesheet";
  range: [number, number];
}

/** What the `dms/css` language parses a stylesheet into. */
export interface DesignSystemParsedStylesheet {
  ok: true;
  ast: DesignSystemStylesheet;
}

/** The source of a stylesheet, which the rules read through ESLint. */
export interface DesignSystemSourceCode {
  text: string;
  lines: string[];
  ast: DesignSystemStylesheet;
}

/** The options of the `dms/css` language, which has none. */
export type DesignSystemLanguageOptions = Record<string, never>;

/**
 * The `dms/css` language: a stylesheet read for its declarations and its
 * `@apply` lines, with no dependency.
 */
export interface DesignSystemLanguage {
  fileType: "text";
  lineStart: 0 | 1;
  columnStart: 0 | 1;
  nodeTypeKey: string;
  validateLanguageOptions(options: DesignSystemLanguageOptions): void;
  parse(file: DesignSystemFile): DesignSystemParsedStylesheet;
  createSourceCode(
    file: DesignSystemFile,
    parsed: DesignSystemParsedStylesheet,
  ): DesignSystemSourceCode;
}

/**
 * The DMS design system's ESLint plugin. Its rules report, in `.vue`
 * templates, scripts and `<style>` blocks, in script files and in `.css`
 * files, a raw HTML control, a class that undoes a size the component never
 * forces, a hard colour, and a text size, weight, line
 * height, letter spacing, radius, shadow or spacing off the design system's
 * scales, and each message names the atom, token or class to use. Append
 * `configs.recommended`, an array of two config objects, to the layer's flat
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
  languages: { css: DesignSystemLanguage };
  configs: { recommended: [DesignSystemConfig, DesignSystemConfig] };
}

/**
 * The custom properties the sources under `folder` declare, sorted: `--x:` in
 * a stylesheet, a `<style>` block, a style or a `[--x:…]` class, a `:style`
 * key, or a string that names one alone. Pass them in
 * `settings.dms.variables`, so a variable one file of a layer declares and
 * another reads is known to both. `node_modules`, `.nuxt`, `.output` and
 * `dist` are skipped.
 */
export declare function variablesDeclaredIn(folder: string): string[];

declare const plugin: DesignSystemPlugin;
export default plugin;
