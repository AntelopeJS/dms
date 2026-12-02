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
