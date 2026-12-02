import type {
  DesignJsonObject,
  DesignUpdate,
  LogoSlot,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { isJsonObject } from "./design-layout";
import {
  type DesignLogo,
  stageDesignLogos,
  type StagedDesignLogos,
} from "./design-logos";
import { jsonObjectSchema } from "./design-update";

const slotFiles = z.strictObject({
  light: z.string(),
  dark: z.string().optional(),
});

const wantedSlotFiles = z.strictObject({
  light: z.string().optional(),
  dark: z.string().optional(),
});

function logoSchema<Files extends z.ZodType>(files: Files) {
  return z.strictObject({
    alt: z.string().optional(),
    default: files.optional(),
    collapsed: files.optional(),
    favicon: files.optional(),
    email: files.optional(),
  } satisfies Record<LogoSlot | "alt", z.ZodType>);
}

const currentLogo = logoSchema(slotFiles);
const wantedLogo = logoSchema(wantedSlotFiles);

/** Where `brand.logo` sits in a {@link DesignUpdate}. */
const LOGO_POINTER = "/theme/brand/logo";

function brandOf(theme: DesignJsonObject): DesignJsonObject {
  return isJsonObject(theme.brand) ? theme.brand : {};
}

/** Whether an update changes the logos: it sends a file, or its `theme` reaches `brand.logo`. */
export function updatesLogos(update: DesignUpdate): boolean {
  const brand = update.theme?.brand;
  return (
    (update.uploads ?? []).length > 0 ||
    brand === null ||
    (isJsonObject(brand) && Object.hasOwn(brand, "logo"))
  );
}

/** What the logos of a theme become, or why they cannot. */
export type StagedBrand =
  | { kind: "staged"; theme: DesignJsonObject; logos: StagedDesignLogos }
  | { kind: "refused"; issues: ValidationIssue[] };

/**
 * Hands the logos `theme` asks for and the files `update` sends to the logo
 * writer, which checks, names and stages them, and returns `theme` with the
 * `brand.logo` it settled on. `before` is the theme as `theme.json` holds it.
 */
export function stageBrand(
  designDirectory: string,
  before: DesignJsonObject,
  theme: DesignJsonObject,
  update: DesignUpdate,
): StagedBrand {
  const wanted = wantedLogo.safeParse(brandOf(theme).logo ?? {});
  if (!wanted.success) {
    return {
      kind: "refused",
      issues: wanted.error.issues.map((issue) => ({
        pointer: [LOGO_POINTER, ...issue.path.map(String)].join("/"),
        message: issue.message,
      })),
    };
  }
  const { alt, ...logos } = wanted.data;
  const logosStaged = stageDesignLogos({
    designDirectory,
    current: currentLogo.safeParse(brandOf(before).logo).data,
    logos,
    uploads: update.uploads ?? [],
    alt,
  });
  if (logosStaged.issues.length > 0) {
    return {
      kind: "refused",
      issues: logosStaged.issues.map(({ pointer, message }) => ({
        pointer: pointer.replace(/^\/logos(?=\/)/u, LOGO_POINTER),
        message,
      })),
    };
  }
  return {
    kind: "staged",
    theme: withLogo(theme, logosStaged.logo),
    logos: logosStaged,
  };
}

function withLogo(
  theme: DesignJsonObject,
  logo: DesignLogo | undefined,
): DesignJsonObject {
  const { logo: _replaced, ...brand } = brandOf(theme);
  const { brand: _brand, ...rest } = theme;
  if (logo !== undefined) brand.logo = jsonObjectSchema.parse(logo);
  return Object.keys(brand).length === 0 ? rest : { ...rest, brand };
}
