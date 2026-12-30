import { z } from "zod";
import { headerActionTargetSchema } from "./header-action";
import type { Issue } from "./page-rules";
import { pageIdSchema } from "./slug";
import {
  CHROME_SKETCH_MAX_HEIGHT,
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

const sketchHeightSchema = z
  .number()
  .int()
  .min(SKETCH_MIN_HEIGHT)
  .max(CHROME_SKETCH_MAX_HEIGHT);

/** A small sketch a click opens, drawn in a popover: a sketch's `html`, `css` and `height`. */
const popoverSchema = z
  .object({
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: sketchHeightSchema.optional(),
  })
  .strict();

export type MockupPopover = z.infer<typeof popoverSchema>;

/**
 * A button the top bar draws in every page of the mockup, as a header action
 * a module registers: it opens a page of the mockup (`target`) or a sketch
 * under the button (`popover`), one of the two.
 */
const topBarActionSchema = z
  .object({
    id: pageIdSchema,
    icon: z.string().min(1),
    label: z.string().min(1),
    badge: z.union([z.literal("dot"), z.number().int().min(1)]).optional(),
    target: headerActionTargetSchema.optional(),
    popover: popoverSchema.optional(),
  })
  .strict();

export type MockupTopBarAction = z.infer<typeof topBarActionSchema>;

/** What a mockup adds to the top bar, beside the dashboard's own header actions. */
export const topBarSchema = z
  .object({
    actions: z.array(topBarActionSchema).max(MAX_TOP_BAR_ACTIONS),
  })
  .strict();

export type MockupTopBar = z.infer<typeof topBarSchema>;

/**
 * A chip the dock draws in every page of the mockup, as an app widget a
 * module registers: a card of `html` and `css` unfolds on hover, and an
 * optional `popover` sketch opens on click.
 */
const dockWidgetSchema = z
  .object({
    id: pageIdSchema,
    icon: z.string().min(1),
    label: z.string().min(1),
    badge: z.literal("dot").optional(),
    html: z.string().max(SKETCH_MAX_SOURCE),
    css: z.string().max(SKETCH_MAX_SOURCE).optional(),
    height: sketchHeightSchema.optional(),
    popover: popoverSchema.optional(),
  })
  .strict();

export type MockupDockWidget = z.infer<typeof dockWidgetSchema>;

/** What a mockup adds to the dock, beside the app widgets of the installed modules. */
export const dockSchema = z
  .object({
    widgets: z.array(dockWidgetSchema).max(MAX_DOCK_WIDGETS),
  })
  .strict();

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
