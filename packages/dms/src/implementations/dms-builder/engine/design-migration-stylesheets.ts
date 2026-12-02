import type { Role } from "@antelopejs/dms-design";
import type {
  DesignJson,
  DesignJsonObject,
  DesignTokenFile,
  KeptThemeValue,
  MovedThemeValue,
} from "@antelopejs/interface-dms-builder";
import {
  type CssBlock,
  type CssStatement,
  isEmptyStylesheet,
  parseStylesheet,
  type SourceRange,
} from "./design-migration-css";
import { isJsonObject } from "./design-layout";
import {
  fontFilesOf,
  type HostedFace,
  hostedFace,
} from "./design-migration-fonts";
import { removeRanges, statementRange } from "./design-migration-text";
import {
  inputRoleDecisions,
  paletteOf,
  type PlacedToken,
  type RootDeclaration,
  rootContext,
  type VariableBase,
  type VariableOutcome,
  variableOutcome,
} from "./design-migration-variables";
import { isString } from "./scalar-guards";

/** A stylesheet of the layer: its path relative to the layer, and its text. */
export interface Stylesheet {
  readonly path: string;
  readonly text: string;
}

/** What the stylesheets give the design, and what they become. */
export interface StylesheetMigration {
  readonly tokens: Readonly<Record<DesignTokenFile, DesignJsonObject>>;
  readonly inputRoles: ReadonlyMap<string, Role>;
  /** The new text of each stylesheet the migration changes, `null` when nothing is left of it. */
  readonly texts: ReadonlyMap<string, string | null>;
  /** The palettes the stylesheets declare shades of, moved or kept. */
  readonly palettes: ReadonlySet<string>;
  /** The files of the fonts whose faces left the stylesheets, to copy from `public/branding/fonts` to `design/fonts`. */
  readonly fontFiles: readonly string[];
  readonly moved: readonly MovedThemeValue[];
  readonly kept: readonly KeptThemeValue[];
}

/** The hosted fonts a migration can move: the files the layer holds, and the fonts the design names first already. */
export interface FontContext {
  /** The files of the layer's `public/branding/fonts`. */
  readonly files: ReadonlySet<string>;
  /** The families the design's own font tokens start with, in lower case. */
  readonly designFamilies: ReadonlySet<string>;
}

const TOKEN_FILE_PATHS: Readonly<Record<DesignTokenFile, string>> = {
  base: "tokens/base.tokens.json",
  light: "tokens/light.tokens.json",
  dark: "tokens/dark.tokens.json",
};

function describe(statement: CssStatement): string {
  const text =
    statement.atRule === undefined
      ? statement.prelude
      : `@${statement.atRule} ${statement.prelude}`.trim();
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}

/** Every custom property declared in a block, at any depth, with where it is. */
function customProperties(
  block: CssBlock | undefined,
  where: string,
): Array<[string, string]> {
  if (block === undefined) return [];
  return [
    ...block.declarations
      .filter((declaration) => declaration.property.startsWith("--"))
      .map((declaration): [string, string] => [declaration.property, where]),
    ...block.statements.flatMap((statement) =>
      customProperties(statement.block, `${where} ${describe(statement)}`),
    ),
  ];
}

/** What the stylesheets hold, read in cascade order. */
interface Reading {
  readonly declarations: Map<string, RootDeclaration[]>;
  /** Variables also declared outside a top-level root rule, with where. */
  readonly elsewhere: Map<string, string>;
  readonly kept: KeptThemeValue[];
  /** Each statement by stylesheet, to remove the rules the migration empties. */
  readonly rules: Array<{
    file: string;
    statement: CssStatement;
    declarations: RootDeclaration[];
  }>;
  /** The faces of the fonts the earlier builder hosted. */
  readonly faces: Array<{
    file: string;
    statement: CssStatement;
    face: HostedFace;
  }>;
  readonly palettes: Set<string>;
}

function keepReason(statement: CssStatement): string {
  if (statement.atRule === "layer" && statement.block === undefined) {
    return "orders the cascade layers of the rules that stay in the layer";
  }
  if (statement.atRule === "import") {
    return "imports a stylesheet the migration does not read";
  }
  return "CSS of the application, outside the design system: it stays in the layer";
}

function readStylesheets(sheets: readonly Stylesheet[]): Reading {
  const reading: Reading = {
    declarations: new Map(),
    elsewhere: new Map(),
    kept: [],
    rules: [],
    faces: [],
    palettes: new Set(),
  };
  let order = 0;
  for (const sheet of sheets) {
    for (const statement of parseStylesheet(sheet.text)) {
      for (const [variable] of customProperties(statement.block, "")) {
        const palette = paletteOf(variable);
        if (palette !== undefined) reading.palettes.add(palette);
      }
      const face =
        statement.atRule === "font-face" && statement.block !== undefined
          ? hostedFace(statement.block.declarations)
          : undefined;
      if (face !== undefined) {
        reading.faces.push({ file: sheet.path, statement, face });
        continue;
      }
      const context =
        statement.atRule === undefined
          ? rootContext(statement.prelude)
          : undefined;
      if (context === undefined || statement.block === undefined) {
        reading.kept.push({
          from: sheet.path,
          what: describe(statement),
          reason: keepReason(statement),
        });
        for (const [variable, where] of customProperties(
          statement.block,
          describe(statement),
        )) {
          reading.elsewhere.set(variable, where.trim());
        }
        continue;
      }
      const declarations: RootDeclaration[] = [];
      for (const declaration of statement.block.declarations) {
        if (!declaration.property.startsWith("--")) {
          reading.kept.push({
            from: sheet.path,
            what: `${statement.prelude} { ${declaration.property} }`,
            reason:
              "a CSS property of the root, not a design value: it stays in the layer",
          });
          continue;
        }
        order += 1;
        const root: RootDeclaration = {
          variable: declaration.property,
          value: declaration.value,
          important: declaration.important,
          context,
          order,
          file: sheet.path,
          selector: statement.prelude,
          range: declaration,
        };
        declarations.push(root);
        reading.declarations.set(root.variable, [
          ...(reading.declarations.get(root.variable) ?? []),
          root,
        ]);
      }
      for (const nested of statement.block.statements) {
        reading.kept.push({
          from: sheet.path,
          what: `${statement.prelude} ${describe(nested)}`,
          reason: "a rule nested in a root rule: it stays in the layer",
        });
        for (const [variable, where] of customProperties(
          nested.block,
          `${statement.prelude} ${describe(nested)}`,
        )) {
          reading.elsewhere.set(variable, where);
        }
      }
      reading.rules.push({ file: sheet.path, statement, declarations });
    }
  }
  return reading;
}

function isToken(node: DesignJson | undefined): boolean {
  return isJsonObject(node) && Object.hasOwn(node, "$value");
}

/**
 * Whether the tree can hold a token at the path: the path runs through no
 * token and does not end on a group, since a name is a token or a group,
 * never both.
 */
function hasRoomFor(tree: DesignJsonObject, path: string): boolean {
  const names = path.split(".");
  const last = names.pop() ?? "";
  let node: DesignJson = tree;
  for (const name of names) {
    if (!isJsonObject(node) || isToken(node)) return false;
    node = Object.hasOwn(node, name) ? node[name] : {};
  }
  if (!isJsonObject(node) || isToken(node)) return false;
  return !Object.hasOwn(node, last) || isToken(node[last]);
}

/** Puts the token at its path of the tree, creating the groups on the way; {@link hasRoomFor} said it fits. */
function setToken(tree: DesignJsonObject, token: PlacedToken): void {
  const names = token.path.split(".");
  const last = names.pop() ?? "";
  let group = tree;
  for (const name of names) {
    const next = Object.hasOwn(group, name) ? group[name] : undefined;
    const child = isJsonObject(next) ? next : {};
    group[name] = child;
    group = child;
  }
  group[last] = { $type: token.type, $value: token.value };
}

/** The outcome of each variable, and the role each input role follows once its copies leave. */
interface Decisions {
  readonly outcomes: VariableOutcome[];
  readonly inputRoles: Map<string, Role>;
  /** The input roles whose formulas the layer copied in full: the design points them. */
  readonly pinned: Set<string>;
}

/** The outcome of every variable, the copies of an input role that cannot move kept with the rest of it. */
function decide(reading: Reading, base: VariableBase): Decisions {
  const outcomes = [...reading.declarations].map(
    ([variable, declarations]): VariableOutcome => {
      const where = reading.elsewhere.get(variable);
      return where === undefined
        ? variableOutcome(variable, declarations, base)
        : {
            kind: "stays",
            variable,
            reason: `also declared under ${where}: moving the root's declaration would change which one wins`,
            declarations,
          };
    },
  );
  const inputRoles = new Map<string, Role>();
  const pinned = new Set<string>();
  const refused = new Map<string, string>();
  for (const decision of inputRoleDecisions(outcomes, base)) {
    if (decision.kind === "stays")
      refused.set(decision.inputRole, decision.reason);
    else {
      inputRoles.set(decision.inputRole, decision.role);
      if (decision.pin) pinned.add(decision.inputRole);
    }
  }
  return {
    outcomes: outcomes.map((outcome) => {
      if (outcome.kind !== "moved") return outcome;
      const reason = [...outcome.copies.values()]
        .map((copy) =>
          copy.inputRole === undefined
            ? undefined
            : refused.get(copy.inputRole),
        )
        .find((found) => found !== undefined);
      return reason === undefined
        ? outcome
        : { ...outcome, kind: "stays", reason };
    }),
    inputRoles,
    pinned,
  };
}

/** Where a moved declaration went: its token, the input role its copy points, or why nothing holds it. */
function destination(
  outcome: Extract<VariableOutcome, { kind: "moved" }>,
  declaration: RootDeclaration,
  decisions: Decisions,
): string {
  const token = outcome.tokens.find((placed) => placed.from === declaration);
  if (token !== undefined) {
    return `${TOKEN_FILE_PATHS[token.file]} ${token.path}`;
  }
  const copy = [...outcome.copies.values()].find(
    (found) => found.from === declaration,
  );
  if (copy === undefined) {
    return "dropped: another declaration of the variable wins in every mode";
  }
  if (copy.inputRole === undefined) {
    return "dropped: the DMS formula computes the same value";
  }
  const role = decisions.inputRoles.get(copy.inputRole) ?? "";
  return decisions.pinned.has(copy.inputRole)
    ? `theme.json inputRoles.${copy.inputRole} = ${role}`
    : `dropped: the DMS formula reads ${role} for ${copy.inputRole} already`;
}

/**
 * Moves the design values of the stylesheets a theme layer imports: each
 * custom property of a top-level root rule (`:root`, `:root:not(.dark)`,
 * `.dark` and their `html` forms) becomes a token in the file of the modes it
 * wins in, a copy of a DMS formula leaves the layer (pointing the input role
 * it reads, D38), and the rest stays where it is, each with its reason. A rule
 * the migration empties goes, with the comment just above it, and a
 * stylesheet left with no rule at all goes too.
 */
export function migrateStylesheets(
  sheets: readonly Stylesheet[],
  base: VariableBase,
  fonts: FontContext,
): StylesheetMigration {
  const reading = readStylesheets(sheets);
  const decisions = decide(reading, base);
  const { outcomes, inputRoles, pinned } = decisions;
  const tokens: Record<DesignTokenFile, DesignJsonObject> = {
    base: {},
    light: {},
    dark: {},
  };
  const moved: MovedThemeValue[] = [];
  const kept: KeptThemeValue[] = [...reading.kept];
  const removed = new Set<RootDeclaration>();
  for (const outcome of outcomes) {
    if (
      outcome.kind === "moved" &&
      !outcome.tokens.every((token) =>
        hasRoomFor(tokens[token.file], token.path),
      )
    ) {
      kept.push(
        ...outcome.declarations.map((declaration) => ({
          from: declaration.file,
          what: `${declaration.selector} { ${declaration.variable} }`,
          reason:
            "its token path is taken by a group or a token of another variable",
        })),
      );
      continue;
    }
    for (const declaration of outcome.declarations) {
      const what = `${declaration.selector} { ${declaration.variable} }`;
      if (outcome.kind === "stays") {
        kept.push({ from: declaration.file, what, reason: outcome.reason });
        continue;
      }
      removed.add(declaration);
      moved.push({
        from: declaration.file,
        what,
        to: destination(outcome, declaration, decisions),
      });
    }
    if (outcome.kind === "moved") {
      for (const token of outcome.tokens) setToken(tokens[token.file], token);
    }
  }
  const faces = movedFaces(reading, outcomes, fonts);
  return {
    tokens,
    inputRoles: new Map(
      [...inputRoles].filter(([inputRole]) => pinned.has(inputRole)),
    ),
    texts: editedTexts(sheets, reading, removed, faces.statements),
    palettes: reading.palettes,
    fontFiles: faces.files,
    moved: [...moved, ...faces.moved],
    kept: [...kept, ...faces.kept],
  };
}

/** The families the moved font tokens start with, in lower case. */
function movedFamilies(outcomes: readonly VariableOutcome[]): string[] {
  return outcomes.flatMap((outcome) =>
    outcome.kind === "moved"
      ? outcome.tokens.flatMap((token) => {
          const [first] =
            token.type === "fontFamily" && Array.isArray(token.value)
              ? token.value
              : [];
          return isString(first) ? [first.toLowerCase()] : [];
        })
      : [],
  );
}

/** The faces that leave the stylesheets, the files of their fonts, and the report of each face. */
interface FaceMoves {
  readonly statements: Set<CssStatement>;
  readonly files: string[];
  readonly moved: MovedThemeValue[];
  readonly kept: KeptThemeValue[];
}

/**
 * The faces of hosted fonts that leave the stylesheets: those of a font the
 * design names first in a font token, as the builder hosts fonts, whose file
 * the layer holds. The design then serves the font from `design/fonts`.
 */
function movedFaces(
  reading: Reading,
  outcomes: readonly VariableOutcome[],
  fonts: FontContext,
): FaceMoves {
  const families = new Set([
    ...fonts.designFamilies,
    ...movedFamilies(outcomes),
  ]);
  const statements = new Set<CssStatement>();
  const hosted = new Set<HostedFace["font"]>();
  const moved: MovedThemeValue[] = [];
  const kept: KeptThemeValue[] = [];
  for (const { file, statement, face } of reading.faces) {
    const what = `@font-face ${face.font.family} (${face.fontFile})`;
    if (!families.has(face.font.family.toLowerCase())) {
      kept.push({
        from: file,
        what,
        reason: `no font token of the design starts with ${face.font.family}, so the design would not host it`,
      });
    } else if (!fonts.files.has(face.fontFile)) {
      kept.push({
        from: file,
        what,
        reason: `its file public/branding/fonts/${face.fontFile} is missing`,
      });
    } else {
      statements.add(statement);
      hosted.add(face.font);
      moved.push({ from: file, what, to: `fonts/${face.fontFile}` });
    }
  }
  return {
    statements,
    files: [...hosted].flatMap((font) => fontFilesOf(font, fonts.files)),
    moved,
    kept,
  };
}

function editedTexts(
  sheets: readonly Stylesheet[],
  reading: Reading,
  removed: ReadonlySet<RootDeclaration>,
  faces: ReadonlySet<CssStatement>,
): Map<string, string | null> {
  const texts = new Map<string, string | null>();
  for (const sheet of sheets) {
    const ranges: SourceRange[] = reading.faces
      .filter(
        ({ file, statement }) => file === sheet.path && faces.has(statement),
      )
      .map(({ statement }) => statementRange(sheet.text, statement));
    for (const { file, statement, declarations } of reading.rules) {
      if (file !== sheet.path) continue;
      const gone = declarations.filter((declaration) =>
        removed.has(declaration),
      );
      if (gone.length === 0) continue;
      const emptied =
        statement.block !== undefined &&
        statement.block.statements.length === 0 &&
        statement.block.declarations.every((declaration) =>
          gone.some((root) => root.range === declaration),
        );
      if (emptied) ranges.push(statementRange(sheet.text, statement));
      else ranges.push(...gone.map((declaration) => declaration.range));
    }
    if (ranges.length === 0) continue;
    const text = removeRanges(sheet.text, ranges);
    texts.set(sheet.path, isEmptyStylesheet(text) ? null : text);
  }
  return texts;
}
