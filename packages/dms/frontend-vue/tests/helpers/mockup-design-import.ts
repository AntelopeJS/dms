import { z } from "zod";
import type { DesignDocument } from "../../layers/dms-ui/app/entries/utils/designSystem";
import { fakeValues, mergeGroup, rolesOf } from "./mockup-design-values";

export const importBody = z.object({
  format: z.string(),
  files: z.array(z.object({ name: z.string(), text: z.string() })),
  mapping: z.array(z.object({ row: z.string(), choice: z.string() })),
});

/** One import the editor asked the design routes to read, its body as parsed. */
export type ImportRead = z.infer<typeof importBody>;
const IMPORTED_ROWS = [
  { id: "--primary", value: "#8e51ff", confidence: 0 },
  { id: "--background", value: "#ffffff", path: "ui.bg", confidence: 1 },
  { id: "--card", value: "#fafafa", path: "ui.bg-elevated", confidence: 0.7 },
  { id: "--chart-1", value: "#f54900", confidence: 0 },
];

/**
 * What the import route answers for any source here: a primary colour
 * that makes the primary role (violet), a background and a card surface,
 * a chart colour with no place, a red palette and a leftover. A row mapped
 * to `none` drops the primary role.
 */
export function importAnswer(current: DesignDocument, read: ImportRead) {
  const mapped = new Map(read.mapping.map(({ row, choice }) => [row, choice]));
  const hasPrimary =
    (mapped.get("--primary") ?? "role:primary") === "role:primary";
  const literal = (css: string) => ({ kind: "literal", css });
  const rows = [
    ...IMPORTED_ROWS.map(({ id, value, path, confidence }) => {
      const choice = mapped.get(id);
      const target = choice?.startsWith("token:")
        ? choice.slice(6)
        : choice === undefined
          ? path
          : undefined;
      return {
        id,
        type: "color",
        values: { light: literal(value), dark: literal(value) },
        target: target ? { kind: "token", path: target } : undefined,
        confidence: choice === undefined ? confidence : 1,
      };
    }),
    {
      id: "--color-red-500",
      type: "color",
      values: { base: literal("#fb2c36") },
      target: { kind: "palette", palette: "red", step: "500" },
      confidence: 1,
    },
  ];
  const theme = mergeGroup(
    mergeGroup(current.theme, { roles: null }),
    hasPrimary ? { roles: { primary: "violet" } } : {},
  );
  const imported: DesignDocument = {
    theme,
    tokens: { base: {}, light: {}, dark: {} },
  };
  return {
    ok: true,
    data: {
      proposal: {
        format: read.format,
        vocabulary: "shadcn",
        rows,
        roles: hasPrimary
          ? { primary: { kind: "color", row: "--primary", confidence: 1 } }
          : {},
        leftovers: [
          {
            source: "--font-weight",
            kind: "type",
            reason: "the type fontWeight: not one the DMS reads here",
          },
        ],
      },
      warnings: hasPrimary ? [{ kind: "no-dark" }] : [{ kind: "no-primary" }],
      document: imported,
      unwritten: ["ui.text"],
      compiled: {
        colors: Object.fromEntries(rolesOf(imported)),
        values: fakeValues(imported),
      },
      targets: { color: ["ui.bg", "ui.bg-elevated", "ui.text"] },
    },
  };
}
