import fs from "node:fs";
import path from "node:path";
import {
  type DesignSource,
  dmsDefaultDesign,
  type Role,
  type SourceToken,
  type TokenType,
} from "@antelopejs/dms-design";
import type {
  DesignJsonObject,
  DesignTokenFile,
  FrontendLayer,
  KeptThemeValue,
  MovedThemeValue,
  OpWarning,
  ThemeLayerMigration,
} from "@antelopejs/interface-dms-builder";
import { Project, type SourceFile } from "ts-morph";
import { FONT_DIRECTORY } from "./design-fonts";
import {
  isEmptyAppConfig,
  keptConfigKeys,
  migrateColors,
} from "./design-migration-config";
import type { DesignLogo, StagedWrite } from "./design-logos";
import { LEGACY_FONT_DIRECTORY } from "./design-migration-fonts";
import {
  type LogoMoves,
  migrateLogos,
  NO_LOGOS,
} from "./design-migration-logos";
import {
  migrateStylesheets,
  type Stylesheet,
} from "./design-migration-stylesheets";
import type { VariableBase } from "./design-migration-variables";
import { ENTRY_FILE } from "./layer-entry";
import { resolveProjectLayer } from "./project-layer";

/** Where the frontend loader reads a layer's app config from, relative to its theme root. */
const APP_CONFIG_FILE = "app/app.config.ts";

const PUBLIC_DIRECTORY = "public";

/** A module that keeps its layers in this folder is read from the last of them alone. */
const LAYERS_DIRECTORY = "layers";

/** Icons a layer's `public/` serves at fixed paths, outside `branding.logo`. */
const PUBLIC_ICON = /^(?:favicon|apple-touch-icon)/u;

/** A file of the layer the migration rewrites, with the text it read, to refuse a write over a change made since. */
export interface LayerEdit {
  readonly filePath: string;
  readonly before: string;
  /** Its new text, or `null` when the migration deletes it. */
  readonly after: string | null;
}

/** A file the migration copies, absolute paths. */
export interface CopiedFile {
  readonly from: string;
  readonly to: string;
}

/**
 * The move of a theme layer into `design/`, planned with nothing written:
 * `theme` and `tokens` are merge patches over the design's document, as a
 * {@link DesignUpdate}'s, and the files change as `edits` and `copies` say.
 */
export interface ThemeMigrationPlan {
  readonly theme: DesignJsonObject;
  readonly tokens: Readonly<Record<DesignTokenFile, DesignJsonObject>>;
  readonly edits: readonly LayerEdit[];
  /** Files copied into the design, left in the layer as well. */
  readonly copies: readonly CopiedFile[];
  /** Logo files the design gains, absolute. */
  readonly writes: readonly StagedWrite[];
  /** Files of the design the moved logos replace, absolute. */
  readonly removals: readonly string[];
  /** What the logo writer changed in a file it copied. */
  readonly warnings: readonly OpWarning[];
  readonly report: ThemeLayerMigration;
}

function isDirectory(directory: string): boolean {
  return (
    fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory() ?? false
  );
}

/**
 * The folder of the layer the frontend loader reads the app config and
 * `public/` from: the layer itself, or the last folder of its `layers/`.
 */
function themeRoot(layerPath: string): string | undefined {
  const layers = path.join(layerPath, LAYERS_DIRECTORY);
  if (!fs.existsSync(layers)) return layerPath;
  const last = fs
    .readdirSync(layers)
    .sort()
    .filter((name) => isDirectory(path.join(layers, name)))
    .pop();
  return last === undefined ? undefined : path.join(layers, last);
}

function readText(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return undefined;
  }
}

function inMemory(filePath: string, text: string): SourceFile {
  return new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { noLib: true },
  }).createSourceFile(filePath, text);
}

const RELATIVE_STYLESHEET = /^\.\.?\/.*\.css$/u;

/** The stylesheets the entry imports by a relative path, in import order. */
function importedStylesheets(entry: SourceFile): string[] {
  return entry
    .getImportDeclarations()
    .map((declaration) => declaration.getModuleSpecifierValue())
    .filter((specifier) => RELATIVE_STYLESHEET.test(specifier));
}

function variableOf(tokenPath: string): string {
  return `--${tokenPath.replaceAll(".", "-")}`;
}

const PALETTE_SHADE =
  /^--color-([a-z][\da-z]*(?:-[a-z][\da-z]*)*)-(?:50|[1-9]00|950)$/u;

/** What the DMS default and the project's design declare, for the migration to lay the layer's values over. */
interface MigrationBase extends VariableBase {
  /** The palettes the DMS default or the design declare shades of. */
  readonly palettes: ReadonlySet<string>;
  /** The families the design's own font tokens start with, in lower case. */
  readonly fontFamilies: ReadonlySet<string>;
}

/** A token of a design source, with whether it applies in dark mode: in a set, or in the dark context. */
function sourceTokens(
  source: DesignSource,
): Array<{ token: SourceToken; dark: boolean }> {
  return source.layers.flatMap((layer) => {
    const dark =
      layer.when === undefined ||
      (layer.when.axis === "theme" && layer.when.context === "dark");
    return layer.tokens.map((token) => ({ token, dark }));
  });
}

function firstFamily(token: SourceToken): string | undefined {
  return token.value.kind === "literal" && token.value.type === "fontFamily"
    ? token.value.literal[0]?.toLowerCase()
    : undefined;
}

function migrationBase(project: DesignSource | undefined): MigrationBase {
  const dms = dmsDefaultDesign();
  const tokens = new Map<
    string,
    { path: string; type: TokenType | undefined }
  >();
  const darkTokens = new Set<string>();
  const palettes = new Set<string>();
  for (const { token, dark } of [
    ...dms.sources,
    ...(project === undefined ? [] : [project]),
  ].flatMap(sourceTokens)) {
    const variable = variableOf(token.path);
    tokens.set(variable, { path: token.path, type: token.value.type });
    const shade = PALETTE_SHADE.exec(variable)?.[1];
    if (shade !== undefined) palettes.add(shade);
    if (dark) darkTokens.add(variable);
  }
  const fontFamilies = new Set(
    (project === undefined ? [] : sourceTokens(project))
      .map(({ token }) => firstFamily(token))
      .filter((family) => family !== undefined),
  );
  const inputRoles = new Map<string, Role>([
    ...Object.entries(dms.inputRoles),
    ...Object.entries(project?.envelope.inputRoles ?? {}),
  ]);
  return { dms, tokens, darkTokens, inputRoles, palettes, fontFamilies };
}

function relativeTo(layerPath: string, filePath: string): string {
  return path.relative(layerPath, filePath).split(path.sep).join("/");
}

function listing(directory: string): string[] {
  return isDirectory(directory) ? fs.readdirSync(directory) : [];
}

/**
 * Plans the move of the theme the project's frontend layer holds into
 * `design/`, writing nothing: the custom properties of the stylesheets its
 * entry imports become tokens, the palettes of `ui.colors` the design's
 * roles, the fonts the layer hosts move with their files, and what moves
 * leaves the layer. Everything else stays, listed with its reason.
 * Undefined when the project has no layer of its own.
 */
export async function planThemeMigration(
  designDirectory: string,
  project: DesignSource | undefined,
): Promise<ThemeMigrationPlan | undefined> {
  const layer = await resolveProjectLayer();
  return layer === undefined
    ? undefined
    : planLayerMigration(layer, designDirectory, project);
}

/** The theme files of a layer, as read from disk. */
interface LayerTheme {
  readonly layer: FrontendLayer;
  readonly entryPath: string;
  readonly entryText: string;
  /** The entry, edited in memory. */
  readonly entry: SourceFile;
  readonly sheets: readonly Stylesheet[];
  /** The imports of stylesheets that do not exist. */
  readonly missing: readonly KeptThemeValue[];
  readonly publicDirectory: string;
  readonly appConfigPath: string;
  readonly appConfigText: string | undefined;
  /** The app config, edited in memory. */
  readonly appConfig: SourceFile | undefined;
}

function readLayerTheme(layer: FrontendLayer): LayerTheme | undefined {
  const root = themeRoot(layer.sourcePath);
  const entryPath = path.join(layer.sourcePath, ENTRY_FILE);
  const entryText = readText(entryPath);
  if (root === undefined || entryText === undefined) return undefined;
  const entry = inMemory(entryPath, entryText);
  const sheets: Stylesheet[] = [];
  const missing: KeptThemeValue[] = [];
  for (const specifier of importedStylesheets(entry)) {
    const filePath = path.resolve(layer.sourcePath, specifier);
    const text = readText(filePath);
    if (text === undefined) {
      missing.push({
        from: ENTRY_FILE,
        what: `import "${specifier}"`,
        reason: "the stylesheet it imports does not exist",
      });
    } else sheets.push({ path: relativeTo(layer.sourcePath, filePath), text });
  }
  const appConfigPath = path.join(root, APP_CONFIG_FILE);
  const appConfigText = readText(appConfigPath);
  return {
    layer,
    entryPath,
    entryText,
    entry,
    sheets,
    missing,
    publicDirectory: path.join(root, PUBLIC_DIRECTORY),
    appConfigPath,
    appConfigText,
    appConfig:
      appConfigText === undefined
        ? undefined
        : inMemory(appConfigPath, appConfigText),
  };
}

/** The stylesheets the migration changes, and the entry without the imports of those it deletes. */
function stylesheetEdits(
  theme: LayerTheme,
  texts: ReadonlyMap<string, string | null>,
): LayerEdit[] {
  const { layer, entry } = theme;
  const edits: LayerEdit[] = [];
  for (const sheet of theme.sheets) {
    const after = texts.get(sheet.path);
    if (after !== undefined) {
      edits.push({
        filePath: path.join(layer.sourcePath, sheet.path),
        before: sheet.text,
        after,
      });
    }
  }
  const deleted = new Set(
    importedStylesheets(entry).filter(
      (specifier) =>
        texts.get(
          relativeTo(
            layer.sourcePath,
            path.resolve(layer.sourcePath, specifier),
          ),
        ) === null,
    ),
  );
  for (const declaration of entry.getImportDeclarations()) {
    if (deleted.has(declaration.getModuleSpecifierValue()))
      declaration.remove();
  }
  if (deleted.size > 0) {
    edits.push({
      filePath: theme.entryPath,
      before: theme.entryText,
      after: entry.getFullText(),
    });
  }
  return edits;
}

/** The app config as the migration left it in memory, when it changed: deleted once it sets nothing. */
function appConfigEdit(theme: LayerTheme): LayerEdit | undefined {
  const { appConfig, appConfigText } = theme;
  if (
    appConfig === undefined ||
    appConfigText === undefined ||
    appConfig.getFullText() === appConfigText
  ) {
    return undefined;
  }
  return {
    filePath: theme.appConfigPath,
    before: appConfigText,
    after: isEmptyAppConfig(appConfig) ? null : appConfig.getFullText(),
  };
}

/** The files of the layer's `public/` the migration leaves: the fonts it copied, and the icons served at their own paths. */
function keptPublicFiles(
  theme: LayerTheme,
  copies: readonly CopiedFile[],
): KeptThemeValue[] {
  const { layer, publicDirectory } = theme;
  return [
    ...copies.map((copy) => ({
      from: relativeTo(layer.sourcePath, copy.from),
      what: "font file",
      reason: `copied to design/${FONT_DIRECTORY}/${path.basename(copy.to)}: it stays in public/, which something the migration does not read may still serve`,
    })),
    ...listing(publicDirectory)
      .filter((name) => PUBLIC_ICON.test(name))
      .map((name) => ({
        from: relativeTo(layer.sourcePath, path.join(publicDirectory, name)),
        what: "icon file",
        reason:
          "an icon the layer serves at its own path, outside branding.logo: it stays in public/",
      })),
  ];
}

/** What the layer's app config gives the design, and the edit it gets. */
interface ConfigMoves {
  readonly roles: Readonly<Partial<Record<Role, string>>>;
  readonly logos: LogoMoves;
  readonly edit: LayerEdit | undefined;
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

const NO_CONFIG: ConfigMoves = {
  roles: {},
  logos: NO_LOGOS,
  edit: undefined,
  moved: [],
  kept: [],
};

/** Moves the role palettes and the logos out of the layer's app config, in memory. */
function migrateAppConfig(
  theme: LayerTheme,
  palettes: ReadonlySet<string>,
  designDirectory: string,
  current: DesignLogo | undefined,
): ConfigMoves {
  const { appConfig, layer, publicDirectory } = theme;
  if (appConfig === undefined) return NO_CONFIG;
  const file = relativeTo(layer.sourcePath, theme.appConfigPath);
  const colors = migrateColors(appConfig, file, palettes);
  const logos = migrateLogos(
    {
      appConfig,
      file,
      publicDirectory,
      fromLayer: (publicPath) =>
        relativeTo(layer.sourcePath, path.join(publicDirectory, publicPath)),
    },
    designDirectory,
    current,
  );
  return {
    roles: colors.roles,
    logos,
    edit: appConfigEdit(theme),
    moved: [...colors.moved, ...logos.moved],
    kept: [...colors.kept, ...logos.kept, ...keptConfigKeys(appConfig, file)],
  };
}

/** The merge patch of `theme.json`: the roles, the input roles and the logos that moved. */
function themePatch(
  config: ConfigMoves,
  inputRoles: ReadonlyMap<string, Role>,
): DesignJsonObject {
  const patch: DesignJsonObject = {};
  if (Object.keys(config.roles).length > 0) patch.roles = { ...config.roles };
  if (inputRoles.size > 0) patch.inputRoles = Object.fromEntries(inputRoles);
  const { logo, moved } = config.logos;
  if (logo !== undefined && moved.length > 0)
    patch.brand = { logo: { ...logo } };
  return patch;
}

/** {@link planThemeMigration} for a given layer. */
export function planLayerMigration(
  layer: FrontendLayer,
  designDirectory: string,
  project: DesignSource | undefined,
): ThemeMigrationPlan | undefined {
  const theme = readLayerTheme(layer);
  if (theme === undefined) return undefined;
  const base = migrationBase(project);
  const legacyFonts = path.join(theme.publicDirectory, LEGACY_FONT_DIRECTORY);
  const stylesheets = migrateStylesheets(theme.sheets, base, {
    files: new Set(listing(legacyFonts)),
    designFamilies: base.fontFamilies,
  });
  const config = migrateAppConfig(
    theme,
    new Set([...base.palettes, ...stylesheets.palettes]),
    designDirectory,
    project?.envelope.brand?.logo,
  );
  const copies = stylesheets.fontFiles.map((name) => ({
    from: path.join(legacyFonts, name),
    to: path.join(designDirectory, FONT_DIRECTORY, name),
  }));
  const configEdits = config.edit === undefined ? [] : [config.edit];
  return {
    theme: themePatch(config, stylesheets.inputRoles),
    tokens: stylesheets.tokens,
    edits: [...stylesheetEdits(theme, stylesheets.texts), ...configEdits],
    copies,
    writes: config.logos.writes,
    removals: config.logos.removals,
    warnings: config.logos.warnings,
    report: {
      layer: layer.sourcePath,
      moved: [...stylesheets.moved, ...config.moved],
      kept: [
        ...theme.missing,
        ...stylesheets.kept,
        ...config.kept,
        ...keptPublicFiles(theme, copies),
      ],
    },
  };
}
