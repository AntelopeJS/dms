import { z } from "zod";
import type {
  PreviewAtoms,
  PreviewSystemAssets,
} from "./blockPreviewVariables";
import { logoTiles } from "./designLogos";
import { previewLogos } from "./previewLogos";
import {
  answerParser,
  type CompiledValues,
  DESIGN_API,
  type DesignDocument,
  type DesignRole,
  type DesignScheme,
  designDocumentSchema,
  designPreviewSchema,
  type DesignSystemRef,
} from "./designSystem";
import type { DesignLogoSlot } from "./designSystemEdits";
import { ownLogo } from "./designSystemView";
import type { MockupVersionSummary } from "./mockupVersions";

/** The path of a design system's history, `suffix` included (`/3`, `/3/restore`). */
export function designHistoryEndpoint(system: string, suffix = ""): string {
  return `${DESIGN_API}/systems/${encodeURIComponent(system)}/history${suffix}`;
}

const summarySchema = z.object({
  seq: z.number(),
  at: z.string(),
  by: z.enum(["ai", "you", "disk"]),
  summary: z.string(),
  phrases: z
    .array(
      z.object({
        kind: z.string(),
        values: z
          .record(z.string(), z.union([z.string(), z.number()]))
          .optional(),
      }),
    )
    .optional(),
  parent: z.number().optional(),
});
const listSchema = z.object({
  system: z.object({ name: z.string(), platform: z.boolean() }),
  versions: z.array(summarySchema),
});
const versionSchema = z.object({
  ok: z.literal(true),
  data: summarySchema.extend({
    current: z.number(),
    preview: designPreviewSchema,
    document: designDocumentSchema.optional(),
    logos: z.record(z.string(), z.string()),
  }),
});
const restoredSchema = z.object({
  ok: z.literal(true),
  data: z.object({ seq: z.number() }),
});

/** A design system's versions, newest first, and the system they belong to. */
export interface DesignVersionList {
  system: DesignSystemRef;
  versions: MockupVersionSummary[];
}

/** The answer of `GET .../history`, or undefined when it is not one. */
export function parseDesignVersionList(
  answer: unknown,
): DesignVersionList | undefined {
  const parsed = listSchema.safeParse(answer);
  return parsed.success ? parsed.data : undefined;
}

/** A version of a design system with what it compiles to: what the canvas draws while it is previewed. */
export type DesignVersion = z.infer<typeof versionSchema>["data"];

/** The answer of `GET .../history/:seq`, or undefined when it is not one. */
export const parseDesignVersion = answerParser(versionSchema);

/** The answer of `POST .../restore`, or undefined when it is not one. */
export const parseDesignRestore = answerParser(restoredSchema);

/**
 * A past version of a design system, as the canvas draws it in place of the
 * written design: its values at both contrasts, the rules of its atom
 * settings, its colour roles, its document (what the board reads its brand
 * name, vision, radius and density from) and the files of its logos by the
 * path its document names, each as a data URL. Fonts are drawn by family
 * name only.
 */
export interface PreviewedDesign {
  values: CompiledValues;
  componentsCss: string;
  ui: PreviewAtoms["ui"];
  colors: Partial<Record<DesignRole, string>>;
  document: DesignDocument | undefined;
  logos: ReadonlyMap<string, string>;
}

/** What `version` draws as a preview. */
export function previewedDesign(version: DesignVersion): PreviewedDesign {
  const {
    values,
    increasedContrast = values,
    componentsCss,
    ui,
  } = version.preview;
  return {
    values: { ...values, increasedContrast },
    componentsCss,
    ui,
    colors: version.preview.colors ?? {},
    document: version.document,
    logos: new Map(Object.entries(version.logos)),
  };
}

/** Where the logo of `slot` in `scheme` is drawn in `previewed`: the data URL of the file its document names, none when it names none. */
export function previewedLogoUrl(
  previewed: PreviewedDesign,
  slot: DesignLogoSlot,
  scheme: DesignScheme,
): string | undefined {
  const file = ownLogo(previewed.document, slot, scheme);
  return file === undefined ? undefined : previewed.logos.get(file);
}

/** The logos the page previews draw while `previewed` shows, the sidebar's two in both schemes, or none when it has no logo. */
export function previewedAssets(
  previewed: PreviewedDesign,
): PreviewSystemAssets | undefined {
  const logo = previewLogos(
    logoTiles(
      (slot, scheme) => ownLogo(previewed.document, slot, scheme) !== undefined,
      (slot, scheme) => previewedLogoUrl(previewed, slot, scheme),
    ),
  );
  return logo && { logo };
}
