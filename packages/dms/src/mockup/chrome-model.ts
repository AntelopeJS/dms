import { z } from "zod";
import { headerActionTargetSchema } from "./header-action";
import type { Issue } from "./page-rules";
import { pageIdSchema } from "./slug";
import {
  CHROME_SKETCH_MAX_HEIGHT,
  SKETCH_HEIGHT_DESCRIPTION,
  SKETCH_MAX_SOURCE,
  SKETCH_MIN_HEIGHT,
} from "./sketch-limits";
import { userText } from "./warning-text";

/** How many actions a mockup adds to the top bar at most. */
export const MAX_TOP_BAR_ACTIONS = 6;

/** How many widgets a mockup adds to the dock at most. */
export const MAX_DOCK_WIDGETS = 6;

/** The frame height of a popover that names none. */
export const POPOVER_DEFAULT_HEIGHT = 240;

/** The frame height of a dock card that names none. */
export const DOCK_CARD_DEFAULT_HEIGHT = 120;

const iconSchema = z
  .string()
  .min(1)
  .meta({ description: "An icon name, e.g. i-ph-tray." });

const sketchHeightSchema = (fallback: number) =>
  z
    .number()
    .int()
    .min(SKETCH_MIN_HEIGHT)
    .max(CHROME_SKETCH_MAX_HEIGHT)
    .optional()
    .meta({ default: fallback, description: SKETCH_HEIGHT_DESCRIPTION });

/** A small sketch a click opens, drawn in a popover: a sketch's `html`, `css` and `height`. */
const popoverSchema = z
  .object({
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: sketchHeightSchema(POPOVER_DEFAULT_HEIGHT),
  })
  .strict()
  .meta({
    description:
      "A small sketch a click opens in a popover. It follows the sketch rules: static HTML and CSS, drawn in a sandboxed frame.",
  });

export type MockupPopover = z.infer<typeof popoverSchema>;

/**
 * A button the top bar draws in every page of the mockup, as a header action
 * a module registers: it opens a page of the mockup (`target`) or a sketch
 * under the button (`popover`), one of the two.
 */
const topBarActionSchema = z
  .object({
    id: pageIdSchema.meta({
      description: "Unique among the top bar's actions.",
    }),
    icon: iconSchema,
    label: z.string().min(1).meta({
      description: "The tooltip and the accessible name of the button.",
    }),
    badge: z
      .union([z.literal("dot"), z.number().int().min(1)])
      .optional()
      .meta({
        description:
          'A dot, or a count of at least 1, drawn on the icon: "dot" or an integer.',
      }),
    target: headerActionTargetSchema.optional().meta({
      description:
        'The page of the mockup the click opens: { "type": "page", "url": "page:<id>" }. Not with `popover`.',
    }),
    popover: popoverSchema.optional().meta({
      description:
        "The sketch the click opens under the button. Not with `target`.",
    }),
  })
  .strict()
  .meta({ oneOf: [{ required: ["target"] }, { required: ["popover"] }] });

export type MockupTopBarAction = z.infer<typeof topBarActionSchema>;

/** What a mockup adds to the top bar, beside the dashboard's own header actions. */
export const topBarSchema = z
  .object({
    actions: z.array(topBarActionSchema).max(MAX_TOP_BAR_ACTIONS).meta({
      description:
        "Buttons of the top bar, as registerHeaderAction registers them, in order. Each opens a page of the mockup (target) or a sketch under the button (popover).",
    }),
  })
  .strict()
  .meta({
    description:
      "What the mockup adds to the dashboard's top bar, drawn in every page of the mockup after the header actions of the installed modules.",
  });

export type MockupTopBar = z.infer<typeof topBarSchema>;

/**
 * A chip the dock draws in every page of the mockup, as an app widget a
 * module registers: a card of `html` and `css` unfolds on hover, and an
 * optional `popover` sketch opens on click.
 */
const dockWidgetSchema = z
  .object({
    id: pageIdSchema.meta({ description: "Unique among the dock's widgets." }),
    icon: iconSchema,
    label: z.string().min(1).meta({
      description: "The tooltip and the accessible name of the chip.",
    }),
    badge: z
      .literal("dot")
      .optional()
      .meta({ description: 'A dot drawn on the chip: only "dot".' }),
    html: z
      .string()
      .max(SKETCH_MAX_SOURCE)
      .meta({ description: "The card the chip unfolds." }),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: sketchHeightSchema(DOCK_CARD_DEFAULT_HEIGHT),
    popover: popoverSchema.optional().meta({
      description:
        "A second sketch the click on the chip opens in a popover above the dock.",
    }),
  })
  .strict();

export type MockupDockWidget = z.infer<typeof dockWidgetSchema>;

/** What a mockup adds to the dock, beside the app widgets of the installed modules. */
export const dockSchema = z
  .object({
    widgets: z.array(dockWidgetSchema).max(MAX_DOCK_WIDGETS).meta({
      description:
        "Chips of the dock, as useAppWidgets().register registers them, in order. A chip unfolds its card (html, css, height) on hover or focus.",
    }),
  })
  .strict()
  .meta({
    description:
      "What the mockup adds to the dashboard's dock, drawn in every page of the mockup after the app widgets of the installed modules.",
  });

export type MockupDock = z.infer<typeof dockSchema>;

/** Reports each id given twice among `entries` at `[...base, index, "id"]`. */
export function duplicateIds(
  entries: readonly { id: string }[],
  base: (string | number)[],
  noun: string,
  issue: Issue,
  plural = `${noun}s`,
): void {
  const seen = new Set<string>();
  entries.forEach(({ id }, index) => {
    if (seen.has(id)) {
      issue(
        [...base, index, "id"],
        `another ${noun} already has the id "${id}"`,
        userText(
          `Two ${plural} share the id "${id}"`,
          "Give one of them another id",
        ),
      );
    }
    seen.add(id);
  });
}

/**
 * Reports what the schemas leave open in a spec's `topBar` and `dock`: an id
 * given twice, and an action that opens both a page and a popover or neither.
 */
export function chromeIssues(
  spec: { topBar?: MockupTopBar; dock?: MockupDock },
  issue: Issue,
): void {
  const actions = spec.topBar?.actions ?? [];
  duplicateIds(actions, ["topBar", "actions"], "top bar action", issue);
  actions.forEach((action, index) => {
    const both = action.target !== undefined && action.popover !== undefined;
    const neither = action.target === undefined && action.popover === undefined;
    if (!both && !neither) return;
    issue(
      ["topBar", "actions", index],
      both
        ? `top bar action "${action.id}" has both a target and a popover: a click does one`
        : `top bar action "${action.id}" has neither a target nor a popover: a click would do nothing`,
      userText(
        both
          ? `Action "${action.id}" has a target and a popover`
          : `Action "${action.id}" opens nothing`,
        both
          ? "Keep the target or the popover, not both"
          : "Add a target page or a popover",
      ),
    );
  });
  duplicateIds(
    spec.dock?.widgets ?? [],
    ["dock", "widgets"],
    "dock widget",
    issue,
  );
}
