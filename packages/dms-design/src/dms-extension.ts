import { z } from "zod";

export const DMS_EXTENSION = "com.antelopejs.dms";

const STYLESHEET_PACKAGES = ["tailwindcss", "@nuxt/ui"] as const;

/** A package whose own stylesheet declares variables that the DMS default also holds as tokens. */
export type StylesheetPackage = (typeof STYLESHEET_PACKAGES)[number];

export const dmsExtensionSchema = z.strictObject({
  public: z.boolean().optional(),
  declaredBy: z.enum(STYLESHEET_PACKAGES).optional(),
});

export interface DmsMetadata {
  readonly public: boolean;
  readonly declaredBy: StylesheetPackage | undefined;
}
