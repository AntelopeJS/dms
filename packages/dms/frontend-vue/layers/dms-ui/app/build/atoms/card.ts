import { tv } from "tailwind-variants";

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
