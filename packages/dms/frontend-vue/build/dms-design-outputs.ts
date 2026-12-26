import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { extname } from "node:path";
import {
  COMPONENT_ATOMS,
  compileDesign,
  type CompiledDesign,
  type DesignEnvelope,
  DESIGN_PRESETS,
  DesignError,
  type DesignIssue,
  dmsDefaultDesign,
  type DmsDefaultDesign,
  readDesign,
  SETTING_CHOICES,
  SETTING_STEPS,
  SKETCH_ALIASES,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { fontFaces } from "./dms-design-faces.ts";
import { servedFile, stylesheetUrl } from "./dms-design-serving.ts";
import { studioStylesheet } from "./dms-design-studio.ts";
import { platformFolder } from "./dms-design-systems.ts";

const LOGO_SLOTS = ["default", "collapsed", "favicon", "email"] as const;
const DESIGN_MODULE = "virtual:dms-design";
const RESOLVED_MODULE = "virtual:dms-design/resolved";
const PUBLIC_MODULE = "virtual:dms-design/public";
export const SETTINGS_MODULE = "virtual:dms-design/settings";
const EMITTED_FILE_URL = "?url&no-inline";
const INLINE_LOGO_LIMIT = 512 * 1024;
const IMAGE_TYPES = new Map([
  [".avif", "image/avif"],
  [".gif", "image/gif"],
  [".jpeg", "image/jpeg"],
  [".jpg", "image/jpeg"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".webp", "image/webp"],
]);

type LogoSlot = (typeof LOGO_SLOTS)[number];
type Logo = NonNullable<NonNullable<DesignEnvelope["brand"]>["logo"]>;

interface LogoFiles {
  readonly light: string;
  readonly dark?: string;
}

interface Outputs {
  readonly stylesheet: string;
  readonly design: string;
  readonly resolved: string;
  readonly public: string;
}

export type Output = keyof Outputs;

type ModuleOutput = Exclude<Output, "stylesheet">;

export const MODULES: Readonly<Record<ModuleOutput, string>> = {
  design: DESIGN_MODULE,
  resolved: RESOLVED_MODULE,
  public: PUBLIC_MODULE,
};

const MODULE_OUTPUTS: readonly ModuleOutput[] = [
  "design",
  "resolved",
  "public",
];

const OUTPUTS: readonly Output[] = ["stylesheet", ...MODULE_OUTPUTS];

export const OUTPUT_OF: ReadonlyMap<string, ModuleOutput> = new Map(
  MODULE_OUTPUTS.map((output) => [`\0${MODULES[output]}`, output]),
);

export const SETTINGS_CODE = `export default ${JSON.stringify({
  atoms: Object.fromEntries(COMPONENT_ATOMS),
  settingSteps: SETTING_STEPS,
  settingChoices: SETTING_CHOICES,
  presets: DESIGN_PRESETS,
})};\n`;

type Compiled = Outputs | Error;

/** How a build uses the design: whether it is a preview, and whether it inlines the logos. */
export interface Mode {
  readonly preview: boolean;
  readonly inline: boolean;
}

function servedLogos(
  root: string,
  logo: Logo,
  issues: DesignIssue[],
): Partial<Record<LogoSlot, LogoFiles>> {
  const logos: Partial<Record<LogoSlot, LogoFiles>> = {};
  for (const slot of LOGO_SLOTS) {
    const paths = logo[slot];
    if (paths === undefined) continue;
    const file = (scheme: keyof LogoFiles): string | undefined => {
      const path = paths[scheme];
      if (path === undefined) return undefined;
      const served = servedFile(root, path);
      if ("file" in served) return served.file;
      issues.push({
        file: THEME_FILE,
        path: `brand.logo.${slot}.${scheme}`,
        message: served.problem,
      });
      return undefined;
    };
    const light = file("light");
    const dark = file("dark");
    if (light !== undefined) {
      logos[slot] = dark === undefined ? { light } : { light, dark };
    }
  }
  return logos;
}

function objectCode(
  fields: readonly (readonly [string, string | undefined])[],
): string {
  const entries = fields.flatMap(([key, code]) =>
    code === undefined ? [] : [`${JSON.stringify(key)}: ${code}`],
  );
  return `{ ${entries.join(", ")} }`;
}

function textCode(text: string | undefined): string | undefined {
  return text === undefined ? undefined : JSON.stringify(text);
}

function inlined(file: string): string | undefined {
  const type = IMAGE_TYPES.get(extname(file).toLowerCase());
  if (type === undefined) return undefined;
  const { size } = statSync(file);
  if (size > INLINE_LOGO_LIMIT) {
    console.warn(
      `[dms-design] ${file} is ${Math.ceil(size / 1024)} KB, over the ${INLINE_LOGO_LIMIT / 1024} KB a development e-mail inlines: the e-mail leaves it out`,
    );
    return JSON.stringify("");
  }
  return JSON.stringify(
    `data:${type};base64,${readFileSync(file).toString("base64")}`,
  );
}

function designModule(
  compiled: CompiledDesign,
  brand: DesignEnvelope["brand"],
  logos: Partial<Record<LogoSlot, LogoFiles>>,
  mode: Mode,
): string {
  const imports = new Map<string, string>();
  const url = (file: string): string => {
    const inline = mode.inline ? inlined(file) : undefined;
    if (inline !== undefined) return inline;
    const known = imports.get(file);
    if (known !== undefined) return known;
    const name = `logo${imports.size}`;
    imports.set(file, name);
    return name;
  };
  const logoCode = (files: LogoFiles | undefined): string | undefined =>
    files === undefined
      ? undefined
      : objectCode([
          ["light", url(files.light)],
          ["dark", files.dark === undefined ? undefined : url(files.dark)],
        ]);
  const logo = brand?.logo;
  const brandCode = objectCode([
    ["name", textCode(brand?.name)],
    [
      "logo",
      logo === undefined
        ? undefined
        : objectCode([
            ["alt", textCode(logo.alt)],
            ...LOGO_SLOTS.map((slot) => [slot, logoCode(logos[slot])] as const),
          ]),
    ],
  ]);
  const design = objectCode([
    ["uiColors", JSON.stringify(compiled.uiColors)],
    ["colorModes", JSON.stringify(compiled.colorModes)],
    ["inputRoles", JSON.stringify(compiled.inputRoles)],
    ["ui", JSON.stringify(compiled.ui)],
    ["brand", brandCode],
    ["preview", JSON.stringify(mode.preview)],
  ]);
  const lines = [...imports].map(
    ([file, name]) =>
      `import ${name} from ${JSON.stringify(`${file}${EMITTED_FILE_URL}`)};`,
  );
  return [...lines, `export default ${design};`, ""].join("\n");
}

function htmlSafeCss(css: string): string {
  return css.replaceAll("<", "\\3c ");
}

function compileOutputs(
  directory: string,
  dms: DmsDefaultDesign,
  studio: string,
  mode: Mode,
): Outputs {
  const project = readDesign(directory);
  const compiled = compileDesign(
    project === undefined ? dms.sources : [...dms.sources, project],
    dms,
  );
  const root = existsSync(directory) ? realpathSync(directory) : undefined;
  const issues: DesignIssue[] = [];
  const logo = project?.envelope.brand?.logo;
  const logos =
    root === undefined || logo === undefined
      ? {}
      : servedLogos(root, logo, issues);
  const faces =
    root === undefined
      ? ""
      : fontFaces(root, project, issues, (name) =>
          stylesheetUrl(servedFile(root, `fonts/${name}`)),
        );
  if (issues.length > 0) throw new DesignError(issues);
  return {
    stylesheet: `${faces}${htmlSafeCss(`${compiled.tailwindTheme}\n${studio}\n${compiled.css}`)}`,
    design: designModule(compiled, project?.envelope.brand, logos, mode),
    resolved: `export default ${JSON.stringify(compiled.resolved)};\n`,
    public: `export default ${JSON.stringify({
      variables: compiled.publicVariables.map(({ name }) => name),
      aliases: Object.fromEntries(SKETCH_ALIASES),
    })};\n`,
  };
}

function compiledCode(compiled: Compiled | undefined, output: Output) {
  return compiled instanceof Error
    ? `error: ${compiled.message}`
    : compiled?.[output];
}

/** The outputs of the project's platform system, compiled on demand and again on request. */
interface OutputsCompiler {
  /** Forgets the compiled outputs, for a build that uses the design as `mode` says. */
  readonly reset: (mode: Mode) => void;
  /** Forgets the compiled outputs, for the next read to compile again. */
  readonly forget: () => void;
  /** The code of `output`; throws the problems of a design system the DMS cannot read. */
  readonly code: (output: Output) => string;
  /** The folder the outputs were last compiled from. */
  readonly from: () => string;
  /** Compiles again, once for each `timestamp`, and answers the outputs whose code changed. */
  readonly refresh: (timestamp: number) => readonly Output[];
}

/** The compiler of the outputs of the platform system of the project at `projectRoot`, over the DMS default. */
export function outputsCompiler(projectRoot: string): OutputsCompiler {
  const dms = dmsDefaultDesign();
  let studio: string | undefined;
  let mode: Mode = { preview: true, inline: false };
  let compiled: Compiled | undefined;
  let compiledFrom = platformFolder(projectRoot).directory;
  let compiledAt: number | undefined;
  let changed: readonly Output[] = [];
  const compile = (): Compiled => {
    compiledFrom = platformFolder(projectRoot).directory;
    try {
      studio ??= studioStylesheet(dms);
      return compileOutputs(compiledFrom, dms, studio, mode);
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  };
  return {
    reset(next) {
      mode = next;
      compiled = undefined;
      compiledAt = undefined;
    },
    forget() {
      compiled = undefined;
    },
    code(output) {
      compiled ??= compile();
      if (compiled instanceof Error) {
        throw new Error(
          `${compiledFrom} holds a design system the DMS cannot read:\n${compiled.message}`,
          { cause: compiled },
        );
      }
      return compiled[output];
    },
    from: () => compiledFrom,
    refresh(timestamp) {
      if (compiledAt !== timestamp) {
        const before = compiled;
        compiled = compile();
        compiledAt = timestamp;
        changed = OUTPUTS.filter(
          (output) =>
            compiledCode(before, output) !== compiledCode(compiled, output),
        );
      }
      return changed;
    },
  };
}
