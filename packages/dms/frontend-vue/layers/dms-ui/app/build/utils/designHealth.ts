import {
  canvasTexts,
  floatingSurfaceTexts,
  surfaceTextsOverCanvas,
} from "@antelopejs/dms-design/css-image";
import {
  type CompiledValues,
  DESIGN_SCHEMES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
} from "./designSystem";
import { contrastRatio, onFill } from "./designSystemView";
import type { MockupIssue, MockupWarning } from "./mockup";

/** An error reads badly or not at all; a warning reads worse than it should. Neither blocks anything. */
export type HealthSeverity = "error" | "warning";

/** WCAG 2 AA for body text. */
export const AA_CONTRAST = 4.5;
const ERROR_CONTRAST = 3;

/**
 * The text a contrast finding measures: a role's solid label on its fill, a
 * role's text on the background, the muted or dimmed text on it, or the text
 * of the sidebar (its items, its muted headings, its dimmed hints, its active
 * item) on the sidebar's own background. A translucent card, header or sidebar
 * is measured on its worst case over the canvas, a translucent menu or popover
 * on its worst case over content of any colour, the finding's surface being
 * the colour that gives the worst ratio.
 */
export type ContrastPair =
  | "on-fill"
  | "role-text"
  | "muted-text"
  | "dimmed-text"
  | "sidebar-text"
  | "sidebar-muted-text"
  | "sidebar-dimmed-text"
  | "sidebar-surface-text"
  | "sidebar-field-text"
  | "sidebar-active-text";

/** The atoms whose own colours the Health panel measures, and whose card its "Go to" opens. */
export type HealthAtom = "sidebar" | "nav";

/** The contrast setting a finding is measured at: the default, or the increased contrast Settings › Appearance turns on. */
export type HealthContrast = "normal" | "increased";

export interface ContrastFinding {
  kind: "contrast";
  severity: HealthSeverity;
  pair: ContrastPair;
  /** The role card the finding marks; the neutral for the muted and dimmed text and for the sidebar's. */
  role: DesignRole;
  /** The atom whose colours the finding measures, for the sidebar's text and the active item: it marks no role card. */
  atom?: HealthAtom;
  scheme: DesignScheme;
  contrast: HealthContrast;
  ratio: number;
  text: string;
  surface: string;
  /** For a label on a fill: the project sets the label's colour itself. */
  ownInk: boolean;
  /** For a label the project sets: the contrast of the label the compiler would choose. */
  computedRatio?: number;
}

export interface SpecFinding {
  kind: "spec-issue" | "spec-warning";
  severity: HealthSeverity;
  path: string;
  message: string;
  /** For a warning: the change to the spec that clears it. */
  fix?: string;
  /** For a warning: the pointer of the block it concerns, when `path` is elsewhere, such as the fixture the block reads. */
  block?: string;
}

export interface DesignFinding {
  kind: "design-problem";
  severity: "error";
  message: string;
}

/** One finding of the Health panel: what reads badly or is wrong, where, and the values that show it. */
export type HealthFinding = ContrastFinding | SpecFinding | DesignFinding;

/** Where a finding's "Go to" leads: a role card of the board in a scheme, the sidebar or nav card of the Components canvas, a block or page of the spec, or the Design system. */
export type HealthPlace =
  | {
      mode: "design";
      role?: DesignRole;
      scheme?: DesignScheme;
      /** The variant of an atom card the canvas selects. */
      card?: { atom: HealthAtom; variant: string };
    }
  | { mode: "pages"; page: number; pointer?: string };

export interface HealthInput {
  /** The design's compiled values, which the solid labels are chosen on. */
  values: CompiledValues | undefined;
  /** Every variable the board draws in each scheme, the stylesheets' declarations under the compiled values. */
  canvasValues: DesignValues | undefined;
  /** The `--ui-on-<role>` variables the project sets itself. */
  ownInks: ReadonlySet<string>;
  /** The compiled values with the project's own inks taken out: what the compiler would choose. */
  computedInks: CompiledValues | undefined;
  issues: readonly MockupIssue[];
  warnings: readonly MockupWarning[];
  /** Why the design system did not load, when it did not. */
  designProblem: string | undefined;
}

const FILL_ROLES = [
  "primary",
  "secondary",
  "success",
  "info",
  "warning",
  "error",
] as const satisfies readonly DesignRole[];

const VARIABLE = /^var\(\s*(--[\w-]+)\s*(?:,[^()]*)?\)$/;
const HEX = /^#[\da-f]{6}$/i;
const MAX_ALIASES = 8;

/** The `#rrggbb` colour `name` resolves to through plain `var()` aliases, or undefined for anything else. */
export function resolvedColour(
  variables: Readonly<Record<string, string>>,
  name: string,
  aliases = 0,
): string | undefined {
  const value = Object.hasOwn(variables, name) ? variables[name] : undefined;
  if (value === undefined || aliases > MAX_ALIASES) return undefined;
  if (HEX.test(value)) return value.toLowerCase();
  const alias = VARIABLE.exec(value.trim())?.[1];
  return alias === undefined
    ? undefined
    : resolvedColour(variables, alias, aliases + 1);
}

function severityOf(ratio: number): HealthSeverity | undefined {
  if (ratio < ERROR_CONTRAST) return "error";
  return ratio < AA_CONTRAST ? "warning" : undefined;
}

interface TextProbe {
  pair: Exclude<ContrastPair, "on-fill">;
  role: DesignRole;
  text: string;
}

const TEXT_PROBES: readonly TextProbe[] = [
  ...FILL_ROLES.map((role): TextProbe => ({
    pair: "role-text",
    role,
    text: `--ui-${role}`,
  })),
  { pair: "muted-text", role: "neutral", text: "--ui-text-muted" },
  { pair: "dimmed-text", role: "neutral", text: "--ui-text-dimmed" },
];

const CARD_SURFACE = "--dms-surface-card";
const HEADER_SURFACE = "--dms-surface-header";
const POPOVER_SURFACE = "--dms-surface-popover";
const SIDEBAR_SURFACE = "--dms-surface-sidebar";

/** A header that draws no fill: its text sits on the canvas, which every text is measured on already. */
const NO_FILL = /^(?:transparent|rgba\(\s*0,\s*0,\s*0,\s*0\s*\))$/i;

/**
 * The colours the page's text is measured on: the page, the canvas itself, in
 * every colour its layer shows, where the page titles and a header with no
 * fill sit, the card over every colour the canvas can show, and the header
 * over them when the design gives it a fill.
 */
function textSurfaces(variables: Readonly<Record<string, string>>): string[] {
  const page = resolvedColour(variables, "--ui-bg");
  if (page === undefined) return [];
  const header = variables[HEADER_SURFACE]?.trim();
  return [
    ...new Set([
      page,
      ...(canvasTexts(variables) ?? []),
      ...(surfaceTextsOverCanvas(variables, CARD_SURFACE) ?? []),
      ...(header === undefined || NO_FILL.test(header)
        ? []
        : (surfaceTextsOverCanvas(variables, HEADER_SURFACE) ?? [])),
    ]),
  ];
}

/**
 * What a menu or a popover shows behind `text` over content of any colour,
 * which depends on the text: a text between the surface over black and over
 * white can meet a backdrop that matches it.
 */
function floatingSurfaces(
  variables: Readonly<Record<string, string>>,
  text: string,
): readonly string[] {
  return floatingSurfaceTexts(variables, POPOVER_SURFACE, text) ?? [];
}

/** The ratio of `text` on the surface it reads worst on, and that surface, or undefined for a text or a surface that is not `#rrggbb`. */
function worstOn(
  text: string,
  surfaces: readonly string[],
): { ratio: number; surface: string } | undefined {
  let worst: { ratio: number; surface: string } | undefined;
  for (const surface of surfaces) {
    const ratio = contrastRatio(text, surface);
    if (ratio === undefined) return undefined;
    if (worst === undefined || ratio < worst.ratio) worst = { ratio, surface };
  }
  return worst;
}

function textFindings(
  canvasValues: DesignValues,
  scheme: DesignScheme,
): ContrastFinding[] {
  const variables = canvasValues[scheme];
  const surfaces = textSurfaces(variables);
  return TEXT_PROBES.flatMap((probe): ContrastFinding[] => {
    const text = resolvedColour(variables, probe.text);
    const worst =
      text === undefined
        ? undefined
        : worstOn(text, [
            ...surfaces,
            ...floatingSurfaces(variables, probe.text),
          ]);
    const severity = worst === undefined ? undefined : severityOf(worst.ratio);
    if (text === undefined || worst === undefined || !severity) return [];
    return [
      {
        kind: "contrast",
        severity,
        pair: probe.pair,
        role: probe.role,
        scheme,
        contrast: "normal",
        ratio: worst.ratio,
        text,
        surface: worst.surface,
        ownInk: false,
      },
    ];
  });
}

interface SidebarProbe {
  pair: Extract<ContrastPair, `sidebar-${string}`>;
  atom: HealthAtom;
  text: string;
  onFirstOpaque: readonly string[];
}

const SIDEBAR_BG = "--dms-sidebar-bg";

const SIDEBAR_PROBES: readonly SidebarProbe[] = [
  {
    pair: "sidebar-text",
    atom: "sidebar",
    text: "--dms-sidebar-text",
    onFirstOpaque: [SIDEBAR_BG],
  },
  {
    pair: "sidebar-muted-text",
    atom: "sidebar",
    text: "--dms-sidebar-text-muted",
    onFirstOpaque: [SIDEBAR_BG],
  },
  {
    pair: "sidebar-dimmed-text",
    atom: "sidebar",
    text: "--dms-sidebar-text-dimmed",
    onFirstOpaque: [SIDEBAR_BG],
  },
  {
    pair: "sidebar-surface-text",
    atom: "sidebar",
    text: "--dms-sidebar-text-muted",
    onFirstOpaque: ["--dms-sidebar-surface"],
  },
  {
    pair: "sidebar-field-text",
    atom: "sidebar",
    text: "--dms-sidebar-text-dimmed",
    onFirstOpaque: ["--dms-sidebar-field"],
  },
  {
    pair: "sidebar-active-text",
    atom: "nav",
    text: "--dms-sidebar-nav-active-text",
    onFirstOpaque: ["--dms-sidebar-nav-active-bg", SIDEBAR_BG],
  },
];

/** What the sidebar's own background reads as: its surface over every colour the canvas can show, else its colour. */
function sidebarColours(variables: Readonly<Record<string, string>>): string[] {
  const shown = surfaceTextsOverCanvas(variables, SIDEBAR_SURFACE);
  if (shown !== undefined) return [...new Set(shown)];
  const own = resolvedColour(variables, SIDEBAR_BG);
  return own === undefined ? [] : [own];
}

function sidebarFindings(
  canvasValues: DesignValues,
  scheme: DesignScheme,
): ContrastFinding[] {
  const variables = canvasValues[scheme];
  return SIDEBAR_PROBES.flatMap((probe): ContrastFinding[] => {
    const surfaces = probe.onFirstOpaque
      .map((name) => {
        if (name === SIDEBAR_BG) return sidebarColours(variables);
        const colour = resolvedColour(variables, name);
        return colour === undefined ? [] : [colour];
      })
      .find((colours) => colours.length > 0);
    if (surfaces === undefined) return [];
    const text = resolvedColour(variables, probe.text);
    const worst = text === undefined ? undefined : worstOn(text, surfaces);
    const severity = worst === undefined ? undefined : severityOf(worst.ratio);
    if (text === undefined || worst === undefined || !severity) return [];
    return [
      {
        kind: "contrast",
        severity,
        pair: probe.pair,
        role: "neutral",
        atom: probe.atom,
        scheme,
        contrast: "normal",
        ratio: worst.ratio,
        text,
        surface: worst.surface,
        ownInk: false,
      },
    ];
  });
}

function atContrast(
  values: CompiledValues,
  contrast: HealthContrast,
): DesignValues {
  return contrast === "normal" ? values : values.increasedContrast;
}

function inkFindings(
  input: HealthInput,
  values: CompiledValues,
  scheme: DesignScheme,
  contrast: HealthContrast,
): ContrastFinding[] {
  return FILL_ROLES.flatMap((role): ContrastFinding[] => {
    const label = onFill(atContrast(values, contrast), role, scheme);
    const severity = label && severityOf(label.ratio);
    if (!label || !severity) return [];
    const ownInk = input.ownInks.has(`--ui-on-${role}`);
    const computedRatio =
      ownInk && input.computedInks
        ? onFill(atContrast(input.computedInks, contrast), role, scheme)?.ratio
        : undefined;
    const finding: ContrastFinding = {
      kind: "contrast",
      severity,
      pair: "on-fill",
      role,
      scheme,
      contrast,
      ratio: label.ratio,
      text: label.ink,
      surface: label.fill,
      ownInk,
    };
    if (computedRatio !== undefined) finding.computedRatio = computedRatio;
    return [finding];
  });
}

const CONTRASTS: readonly HealthContrast[] = ["normal", "increased"];

const SEVERITY_ORDER: Record<HealthSeverity, number> = { error: 0, warning: 1 };

/**
 * What the Health panel lists (D42), errors first: the contrast below AA
 * of the text the design draws in light and dark (each role's solid label
 * on its fill, as compiled at normal and at increased contrast, a label the
 * project sets itself included; each role's text, the muted and the dimmed
 * text on the background, on the canvas in every colour its layer shows, on
 * the card and the header and on a menu or popover over any content; the sidebar's text, muted
 * text, dimmed text and active item on the sidebar's background), why the design system
 * does not load, and the spec's issues and warnings, which carry the
 * sketches' vocabulary findings.
 */
export function designHealth(input: HealthInput): HealthFinding[] {
  const { values, canvasValues } = input;
  const contrast = DESIGN_SCHEMES.flatMap((scheme) => [
    ...(values
      ? CONTRASTS.flatMap((level) => inkFindings(input, values, scheme, level))
      : []),
    ...(canvasValues ? textFindings(canvasValues, scheme) : []),
    ...(canvasValues ? sidebarFindings(canvasValues, scheme) : []),
  ]);
  const findings: HealthFinding[] = [
    ...(input.designProblem === undefined
      ? []
      : [
          {
            kind: "design-problem",
            severity: "error",
            message: input.designProblem,
          } satisfies DesignFinding,
        ]),
    ...input.issues.map((issue): SpecFinding => ({
      kind: "spec-issue",
      severity: "error",
      ...issue,
    })),
    ...contrast,
    ...input.warnings.map((warning): SpecFinding => ({
      kind: "spec-warning",
      severity: "warning",
      ...warning,
    })),
  ];
  return findings.sort(
    (left, right) =>
      SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity],
  );
}

const SPEC_PAGE = /^\/pages\/(\d+)(\/tree\/\d+(?:\/children\/\d+)*)?/;

const CARD_OF_ATOM = {
  sidebar: { atom: "sidebar", variant: "default" },
  nav: { atom: "nav", variant: "list" },
} as const satisfies Record<HealthAtom, { atom: HealthAtom; variant: string }>;

/** Where "Go to" leads for `finding`, or undefined when it names no place, as an issue of the whole spec. */
export function healthPlace(finding: HealthFinding): HealthPlace | undefined {
  if (finding.kind === "contrast" && finding.atom !== undefined) {
    return {
      mode: "design",
      scheme: finding.scheme,
      card: CARD_OF_ATOM[finding.atom],
    };
  }
  if (finding.kind === "contrast") {
    return { mode: "design", role: finding.role, scheme: finding.scheme };
  }
  if (finding.kind === "design-problem") return { mode: "design" };
  const [matched, page, node] =
    SPEC_PAGE.exec(finding.block ?? finding.path) ?? [];
  if (matched === undefined) return undefined;
  const index = Number(page);
  return node === undefined
    ? { mode: "pages", page: index }
    : { mode: "pages", page: index, pointer: `/pages/${index}${node}` };
}

/** How many things to fix `findings` hold: a contrast check of a role counts once, whatever the schemes and contrasts it fails in. */
export function healthCount(findings: readonly HealthFinding[]): number {
  return new Set(
    findings.map((finding, index) =>
      finding.kind === "contrast"
        ? `contrast:${finding.pair}:${finding.role}`
        : index,
    ),
  ).size;
}

/** A key unique to `finding` among the others. */
export function healthKey(finding: HealthFinding, index: number): string {
  return finding.kind === "contrast"
    ? `contrast:${finding.pair}:${finding.role}:${finding.scheme}:${finding.contrast}`
    : `${finding.kind}:${index}`;
}

/** The contrast findings that mark the card of `role` on a board canvasValues in `scheme`: the sidebar's belong to its own card. */
export function roleFindings(
  findings: readonly HealthFinding[],
  role: DesignRole,
  scheme: DesignScheme,
): ContrastFinding[] {
  return findings.filter(
    (finding): finding is ContrastFinding =>
      finding.kind === "contrast" &&
      finding.atom === undefined &&
      finding.role === role &&
      finding.scheme === scheme,
  );
}
