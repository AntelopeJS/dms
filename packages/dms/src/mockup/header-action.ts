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
  .strict()
  .meta({
    description:
      'The page of the mockup the button opens: { "type": "page", "url": "page:<id>" }.',
  });

/**
 * A state of the page a header button of a mockup opens, by its name in the
 * page's `states`, such as the window an edit button opens.
 */
export const headerActionStateTargetSchema = z
  .object({
    type: z.literal("state"),
    state: z.string(),
  })
  .strict()
  .meta({
    description:
      'The state of the page the button opens, by its name in the page\'s states: { "type": "state", "state": "<name>" }, such as the window an edit button opens.',
  });

/** One dependent a confirmed action affects, as a `ConfirmDialogImpact` lists it. */
const confirmImpactSchema = z
  .object({
    icon: z.string(),
    label: z.string(),
    count: z.union([z.number(), z.string()]).optional(),
  })
  .strict()
  .meta({
    description: "One dependent the action affects, listed above the buttons.",
  });

/**
 * The dialog a header button of a mockup asks in before it goes: the texts,
 * the color and the impact of a fixed `ConfirmDialog`. A dialog the server
 * words (`{ from }`), its fields and its component are code.
 */
const headerActionConfirmSchema = z
  .object({
    title: z.string(),
    description: z.string().optional(),
    params: z
      .record(z.string(), z.union([z.string(), z.number()]))
      .optional()
      .meta({ description: "Values the texts are interpolated with: {name}." }),
    icon: z.string().optional(),
    color: z.enum(TONES).optional(),
    confirmLabel: z.string().optional(),
    cancelLabel: z.string().optional(),
    impact: z.array(confirmImpactSchema).optional(),
    blocked: z.boolean().optional().meta({
      description: "The action cannot run: the dialog only explains why.",
    }),
    confirmText: z.string().optional().meta({
      description: "Text the user types to confirm.",
    }),
    confirmTextCaseInsensitive: z.boolean().optional(),
  })
  .strict()
  .meta({
    description:
      "The dialog the button asks in before it goes, as a fixed ConfirmDialog writes it; confirming opens its target, cancelling stays. A dialog the server words ({ from }), its fields and its component are code.",
  });

/**
 * A button right of a page's title, as a `PageHeaderButton` of
 * `DefaultLayout({ headerActions })` writes it: its look, the page of the
 * mockup or the state of its own page it opens, and the dialog it asks in
 * first.
 */
export const headerActionSchema = z
  .object({
    label: z.string(),
    icon: z.string().optional().meta({
      description: "An icon name, e.g. i-ph-plus.",
    }),
    color: z.enum(TONES).optional(),
    variant: z.nativeEnum(ButtonVariant).optional(),
    target: z
      .union([headerActionTargetSchema, headerActionStateTargetSchema])
      .optional(),
    confirm: headerActionConfirmSchema.optional(),
  })
  .strict()
  .meta({
    description:
      "A button right of the page title, as a PageHeaderButton of DefaultLayout({ headerActions }) writes it: its look, the page of the mockup or the state of its own page it opens, and the dialog it asks in first.",
  });

export type MockupHeaderAction = z.infer<typeof headerActionSchema>;
