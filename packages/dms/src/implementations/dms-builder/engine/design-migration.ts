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
import { FONT_DIRECTORY } from "./design-system-files";
import {
  isEmptyAppConfig,
  keptConfigKeys,
  migrateColors,
  type RolePalettes,
  rolePalettes,
} from "./design-migration-config";
import {
  type DesignLogo,
  isFileInside,
  type StagedWrite,
} from "./design-logos";
import {
  LEGACY_FONT_DIRECTORY,
  type LegacyFontFile,
  readLegacyFontFiles,
} from "./design-migration-fonts";
import {
  logoPatch,
  type LogoMoves,
  migrateLogos,
  NO_LOGOS,
} from "./design-migration-logos";
import { cssImports } from "./design-migration-css";
import {
  migrateStylesheets,
  type Stylesheet,
} from "./design-migration-stylesheets";
import { paletteOf, type VariableBase } from "./design-migration-variables";
import { ENTRY_FILE } from "./layer-entry";
import { resolveProjectLayer } from "./project-layer";

const APP_CONFIG_FILE = "app/app.config.ts";

const PUBLIC_DIRECTORY = "public";

const LAYERS_DIRECTORY = "layers";

const PUBLIC_ICON = /^(?:favicon|apple-touch-icon)/u;

export interface LayerEdit {
  readonly filePath: string;
  readonly before: string;
  readonly after: string | null;
}

export interface CopiedFile {
  readonly from: string;
  readonly to: string;
  readonly bytes: Buffer;
}

export interface ThemeMigrationPlan {
  readonly theme: DesignJsonObject;
  readonly tokens: Readonly<Record<DesignTokenFile, DesignJsonObject>>;
  readonly edits: readonly LayerEdit[];
  readonly copies: readonly CopiedFile[];
  readonly writes: readonly StagedWrite[];
  readonly removals: readonly string[];
  readonly warnings: readonly OpWarning[];
  readonly report: ThemeLayerMigration;
}

function isDirectory(directory: string): boolean {
  return (
    fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory() ?? false
  );
}

function lastFolderByName(directory: string): string | undefined {
  const last = fs
    .readdirSync(directory)
    .filter((name) => isDirectory(path.join(directory, name)))
    .sort()
    .at(-1);
  return last === undefined ? undefined : path.join(directory, last);
}

function folderTheLoaderReads(layerPath: string): string | undefined {
  const layers = path.join(layerPath, LAYERS_DIRECTORY);
  return fs.existsSync(layers) ? lastFolderByName(layers) : layerPath;
}

export function readText(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return undefined;
  }
}

function readLayerText(
  layer: FrontendLayer,
  filePath: string,
): string | undefined {
  return isFileInside(
    layer.sourcePath,
    path.relative(layer.sourcePath, filePath),
  )
    ? readText(filePath)
    : undefined;
}

function inMemory(filePath: string, text: string): SourceFile {
  return new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { noLib: true },
  }).createSourceFile(filePath, text);
}

const RELATIVE_STYLESHEET = /^\.\.?\/.*\.css$/u;

function importedStylesheets(entry: SourceFile): string[] {
  return entry
    .getImportDeclarations()
    .map((declaration) => declaration.getModuleSpecifierValue())
    .filter((specifier) => RELATIVE_STYLESHEET.test(specifier));
}

function variableOf(tokenPath: string): string {
  return `--${tokenPath.replaceAll(".", "-")}`;
}

interface MigrationBase extends VariableBase {
  readonly palettes: ReadonlySet<string>;
  /** The variables a design holds in both modes: dark reads a light token nothing else sets there. */
  readonly held: ReadonlySet<string>;
  readonly fontFamilies: ReadonlySet<string>;
}

function sourceTokens(
  source: DesignSource,
): Array<{ token: SourceToken; dark: boolean; light: boolean }> {
  return source.layers.flatMap((layer) => {
    const appliesIn = (mode: "light" | "dark") =>
      layer.when === undefined ||
      (layer.when.axis === "theme" && layer.when.context === mode);
    const dark = appliesIn("dark");
    const light = appliesIn("light");
    return layer.tokens.map((token) => ({ token, dark, light }));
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
  const held = new Set<string>();
  for (const { token, dark, light } of [
    ...dms.sources,
    ...(project === undefined ? [] : [project]),
  ].flatMap(sourceTokens)) {
    const variable = variableOf(token.path);
    tokens.set(variable, { path: token.path, type: token.value.type });
    const palette = paletteOf(variable);
    if (palette !== undefined) palettes.add(palette);
    if (dark) darkTokens.add(variable);
    if (light) held.add(variable);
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
  return {
    dms,
    tokens,
    darkTokens,
    inputRoles,
    palettes,
    held,
    fontFamilies,
  };
}

function relativeTo(layerPath: string, filePath: string): string {
  return path.relative(layerPath, filePath).split(path.sep).join("/");
}

function listing(directory: string): string[] {
  return isDirectory(directory) ? fs.readdirSync(directory) : [];
}

export async function planThemeMigration(
  designDirectory: string,
  project: DesignSource | undefined,
): Promise<ThemeMigrationPlan | undefined> {
  const layer = await resolveProjectLayer();
  return layer === undefined
    ? undefined
    : planLayerMigration(layer, designDirectory, project);
}

interface LayerTheme {
  readonly layer: FrontendLayer;
  readonly entryPath: string;
  readonly entryText: string;
  readonly entry: SourceFile;
  readonly sheets: readonly Stylesheet[];
  readonly keptImports: readonly KeptThemeValue[];
  readonly publicDirectory: string;
  readonly appConfigPath: string;
  readonly appConfigText: string | undefined;
  readonly appConfig: SourceFile | undefined;
}

function readLayerTheme(layer: FrontendLayer): LayerTheme | undefined {
  const root = folderTheLoaderReads(layer.sourcePath);
  const entryPath = path.join(layer.sourcePath, ENTRY_FILE);
  const entryText = readLayerText(layer, entryPath);
  if (root === undefined || entryText === undefined) return undefined;
  const entry = inMemory(entryPath, entryText);
  const sheets: Stylesheet[] = [];
  const keptImports: KeptThemeValue[] = [];
  for (const specifier of importedStylesheets(entry)) {
    const filePath = path.resolve(layer.sourcePath, specifier);
    const text = readLayerText(layer, filePath);
    if (text === undefined) {
      keptImports.push({
        from: ENTRY_FILE,
        what: `import "${specifier}"`,
        reason: fs.existsSync(filePath)
          ? "the stylesheet it imports is outside the layer by its real path, and the migration writes only inside the layer"
          : "the stylesheet it imports does not exist",
      });
    } else sheets.push({ path: relativeTo(layer.sourcePath, filePath), text });
  }
  const appConfigPath = path.join(root, APP_CONFIG_FILE);
  const appConfigText = readLayerText(layer, appConfigPath);
  return {
    layer,
    entryPath,
    entryText,
    entry,
    sheets,
    keptImports,
    publicDirectory: path.join(root, PUBLIC_DIRECTORY),
    appConfigPath,
    appConfigText,
    appConfig:
      appConfigText === undefined
        ? undefined
        : inMemory(appConfigPath, appConfigText),
  };
}

/** The stylesheets that must stay once emptied: another stylesheet imports them, or the entry reads what they export. */
function sheetsInUse(theme: LayerTheme): Set<string> {
  const { sourcePath } = theme.layer;
  const byEntry = theme.entry
    .getImportDeclarations()
    .filter((declaration) => declaration.getImportClause() !== undefined)
    .map((declaration) =>
      path.resolve(sourcePath, declaration.getModuleSpecifierValue()),
    );
  const bySheets = theme.sheets.flatMap((sheet) =>
    cssImports(sheet.text).map((name) =>
      path.resolve(sourcePath, path.dirname(sheet.path), name),
    ),
  );
  return new Set(
    [...byEntry, ...bySheets].map((file) => relativeTo(sourcePath, file)),
  );
}

function stylesheetEdits(
  theme: LayerTheme,
  migrated: ReadonlyMap<string, string | null>,
): LayerEdit[] {
  const { layer, entry } = theme;
  const inUse = sheetsInUse(theme);
  const texts = new Map(
    [...migrated].map(([file, text]): [string, string | null] => [
      file,
      text === null && inUse.has(file) ? "" : text,
    ]),
  );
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

function legacyFontPath(theme: LayerTheme, name: string): string {
  return path.join(theme.publicDirectory, LEGACY_FONT_DIRECTORY, name);
}

function refusedFontFiles(
  theme: LayerTheme,
  names: readonly string[],
  files: ReadonlyMap<string, LegacyFontFile>,
): KeptThemeValue[] {
  return names.flatMap((name) => {
    const file = files.get(name);
    return file !== undefined && "problem" in file
      ? [
          {
            from: relativeTo(
              theme.layer.sourcePath,
              legacyFontPath(theme, name),
            ),
            what: "font file",
            reason: `not copied to design/${FONT_DIRECTORY}: it ${file.problem}`,
          },
        ]
      : [];
  });
}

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

function migrateAppConfig(
  theme: LayerTheme,
  palettes: RolePalettes,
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

function themePatch(
  config: ConfigMoves,
  inputRoles: ReadonlyMap<string, Role>,
): DesignJsonObject {
  const patch: DesignJsonObject = {};
  if (Object.keys(config.roles).length > 0) patch.roles = { ...config.roles };
  if (inputRoles.size > 0) patch.inputRoles = Object.fromEntries(inputRoles);
  const { logo, moved } = config.logos;
  if (logo !== undefined && moved.length > 0)
    patch.brand = { logo: logoPatch(logo) };
  return patch;
}

export function planLayerMigration(
  layer: FrontendLayer,
  designDirectory: string,
  project: DesignSource | undefined,
): ThemeMigrationPlan | undefined {
  const theme = readLayerTheme(layer);
  if (theme === undefined) return undefined;
  const base = migrationBase(project);
  const fontFiles = readLegacyFontFiles(theme.publicDirectory);
  const stylesheets = migrateStylesheets(theme.sheets, base, {
    files: fontFiles,
    designFamilies: base.fontFamilies,
  });
  const config = migrateAppConfig(
    theme,
    rolePalettes(
      new Set([...base.palettes, ...stylesheets.palettes]),
      new Set([...base.held, ...stylesheets.held]),
    ),
    designDirectory,
    project?.envelope.brand?.logo,
  );
  const copies = stylesheets.fontFiles.flatMap((name) => {
    const file = fontFiles.get(name);
    return file === undefined || "problem" in file
      ? []
      : [
          {
            from: legacyFontPath(theme, name),
            to: path.join(designDirectory, FONT_DIRECTORY, name),
            bytes: file.bytes,
          },
        ];
  });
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
        ...theme.keptImports,
        ...stylesheets.kept,
        ...config.kept,
        ...keptPublicFiles(theme, copies),
        ...refusedFontFiles(theme, stylesheets.fontFiles, fontFiles),
      ],
    },
  };
}
