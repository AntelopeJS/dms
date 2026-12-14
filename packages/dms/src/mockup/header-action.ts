import { ButtonVariant } from "@antelopejs/interface-dms/base/types/button";
import { TONES } from "@antelopejs/interface-dms/base/types/tone";
import { z } from "zod";

/** The prefix of a string that links to a page of the mockup: `page:<id>`. */
export const PAGE_LINK_PREFIX = "page:";

/**
 * Where a header button of a mockup goes: a page of the mockup, as the
 * `{ type: "page" }` target of a `PageHeaderButton` names it, its `url` a
 * `page:<id>` link.
 */
export const headerActionTargetSchema = z
  .object({
    type: z.literal("page"),
    url: z.string().startsWith(PAGE_LINK_PREFIX),
  })
  .strict();

/** One dependent a confirmed action affects, as a `ConfirmDialogImpact` lists it. */
const confirmImpactSchema = z
  .object({
    icon: z.string(),
    label: z.string(),
    count: z.union([z.number(), z.string()]).optional(),
  })
  .strict();

/**
 * The dialog a header button of a mockup asks in before it goes: the texts,
 * the color and the impact of a fixed `ConfirmDialog`. A dialog the server
 * words (`{ from }`), its fields and its component are code.
 */
const headerActionConfirmSchema = z
  .object({
    title: z.string(),
    description: z.string().optional(),
    params: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    icon: z.string().optional(),
    color: z.enum(TONES).optional(),
    confirmLabel: z.string().optional(),
    cancelLabel: z.string().optional(),
    impact: z.array(confirmImpactSchema).optional(),
    blocked: z.boolean().optional(),
    confirmText: z.string().optional(),
    confirmTextCaseInsensitive: z.boolean().optional(),
  })
  .strict();

/**
 * A button right of a page's title, as a `PageHeaderButton` of
 * `DefaultLayout({ headerActions })` writes it: its look, the page of the
 * mockup it opens and the dialog it asks in first.
 */
export const headerActionSchema = z
  .object({
    label: z.string(),
    icon: z.string().optional(),
    color: z.enum(TONES).optional(),
    variant: z.nativeEnum(ButtonVariant).optional(),
    target: headerActionTargetSchema.optional(),
    confirm: headerActionConfirmSchema.optional(),
  })
  .strict();

export type MockupHeaderAction = z.infer<typeof headerActionSchema>;
