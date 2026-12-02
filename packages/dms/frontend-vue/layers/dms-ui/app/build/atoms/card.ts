import { tv } from "tailwind-variants";
import { EYEBROW_CLASS } from "../utils/eyebrow";

/**
 * The DMS's own `ui.card`, extending Nuxt UI's `UCard` default: the card
 * head, body and muted footer, and the outline card drawn as `.dms-card`
 * draws itself. The card atom's own rendering, `.dms-card`, keeps its look
 * and takes only what the app's layers set on top of it.
 *
 * Every class stays a literal string so Tailwind finds it when scanning.
 */
export const CARD_UI = {
  slots: {
    header:
      "flex items-center gap-2.5 min-h-12 py-2 ps-[18px] pe-4 sm:ps-[18px] sm:pe-4",
    title: `${EYEBROW_CLASS} text-muted`,
    description: "mt-0.5 text-[13px]",
    body: "p-[18px] sm:p-5",
    footer: "flex items-center gap-2 px-4 py-2.5 sm:px-4 bg-(--dms-bg-muted)",
  },
  variants: {
    variant: {
      outline: {
        root: "rounded-(--dms-radius-card) bg-(--dms-surface-card) ring ring-default shadow-(--dms-shadow-card)",
      },
    },
  },
};

const CARD_FRAME = {
  slots: { root: "dms-card", header: "", body: "", footer: "" },
  variants: {
    variant: { outline: "" },
    elevated: { true: { root: "dms-card--elevated" } },
    interactive: { true: { root: "dms-card--interactive" } },
    selected: { true: { root: "dms-card--selected" } },
  },
  defaultVariants: { variant: "outline" },
} as const;

/**
 * The card the DMS draws: the stylesheet's `.dms-card` frame (the card
 * surface, a hairline border, the card radius and shadow), raised, clickable
 * or picked. It is the outline card, the variant it passes.
 */
export const DMS_CARD = tv(CARD_FRAME);

const CARD_BODY_PADDING = "p-[18px] sm:p-5";

/** `DmsCardPanel`: the card with its head, its body and a muted foot. */
export const CARD_PANEL = tv({
  ...CARD_FRAME,
  slots: {
    ...CARD_FRAME.slots,
    header:
      "border-default @container flex min-h-12 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b py-2 ps-[18px] pe-4",
    body: "min-w-0 flex-1",
    footer:
      "border-default flex items-center gap-2 border-t bg-(--dms-bg-muted) px-4 py-2.5",
  },
  variants: {
    ...CARD_FRAME.variants,
    sectioned: { true: { root: "flex flex-col overflow-clip" } },
    padded: { true: "" },
  },
  compoundVariants: [
    { sectioned: false, padded: true, class: { root: CARD_BODY_PADDING } },
    { sectioned: true, padded: true, class: { body: CARD_BODY_PADDING } },
  ],
});
