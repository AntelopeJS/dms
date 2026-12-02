import { tv } from "tailwind-variants";

/**
 * `DmsStatusPill`: a tone's label in a soft or outline pill, led by a dot or
 * an icon, or the coloured label alone (`text`). The tone's colours are
 * the caller's.
 */
export const STATUS_PILL = tv({
  slots: {
    base: "inline-flex items-center font-semibold whitespace-nowrap",
    dot: "relative shrink-0 rounded-full bg-current",
    halo: "absolute inset-0 rounded-full bg-current opacity-60 motion-safe:animate-ping",
    leadingIcon: "shrink-0",
    label: "",
  },
  variants: {
    variant: {
      soft: { base: "max-w-full rounded-full", label: "min-w-0 truncate" },
      outline: {
        base: "max-w-full rounded-full border bg-transparent",
        label: "min-w-0 truncate",
      },

      text: { base: "whitespace-normal" },
    },
    size: {
      sm: {
        base: "gap-1.5 text-[10px]",
        dot: "size-[5px]",
        leadingIcon: "size-3",
      },
      md: {
        base: "gap-1.5 text-[11px]",
        dot: "size-1.5",
        leadingIcon: "size-3.5",
      },
    },
    mono: {
      true: { base: "font-mono tracking-[0.02em]" },
      false: { base: "font-sans" },
    },
    uppercase: {
      true: { base: "tracking-[0.1em] uppercase" },
    },
    live: {
      true: { dot: "shadow-[0_0_8px_currentColor]" },
    },
  },
  compoundVariants: [
    { variant: ["soft", "outline"], size: "sm", class: { base: "h-5 px-2" } },
    {
      variant: ["soft", "outline"],
      size: "md",
      class: { base: "h-[22px] px-[9px]" },
    },
    { variant: "text", size: "md", class: { base: "text-[11.5px]" } },
    {
      variant: "text",
      mono: true,
      uppercase: false,
      class: { base: "font-medium tracking-normal" },
    },
    { variant: "soft", mono: false, size: "md", class: { base: "text-xs" } },
  ],
});

/**
 * The pills a table cell draws without `DmsStatusPill`: a related row or a
 * role in the outline pill, the owner's pill filled with the accent
 * (`solid`).
 */
export const CELL_PILL = tv({
  slots: {
    base: "inline-flex h-[22px] items-center gap-[5px] rounded-full border px-[9px] font-mono text-[11px] whitespace-nowrap",
    label: "truncate",
    leadingIcon: "size-3",
  },
  variants: {
    variant: {
      outline: { base: "border-accented text-toned font-[550] min-w-12" },
      solid: {
        base: "shrink-0 border-(--dms-accent-fill) bg-(--dms-accent-fill) font-[650] text-(--dms-accent-on-fill)",
      },
    },
  },
});

/** A tag of a `tags` cell: a 5px-radius chip on the raised surface. */
export const TAG_CHIP = tv({
  slots: {
    base: "inline-flex h-5 items-center rounded-[5px] border border-default bg-elevated px-1.5 text-[11.5px]",
  },
});

const SAVED_TONE = "border-success/40 bg-success/10 text-success";

/** `DmsInstantSaveBadge`: an instant-save page's save state, in its header. */
export const INSTANT_SAVE_BADGE = tv({
  slots: {
    base: "inline-flex h-7 items-center gap-[7px] rounded-full border px-[11px] text-xs font-[550] whitespace-nowrap transition-shadow duration-300",
    leadingIcon: "size-3.5 shrink-0",
  },
  variants: {
    state: {
      idle: { base: SAVED_TONE },
      saving: { base: SAVED_TONE, leadingIcon: "animate-spin" },
      saved: { base: `${SAVED_TONE} ring-success/25 ring-2` },
      error: { base: "border-error/40 bg-error/10 text-error" },
    },
  },
});

/**
 * A badge in mono, read through `ui.badge` like the others: a count or a
 * code in a small chip (`chip`: tab and group counts, an IP, an endpoint),
 * a small uppercase tag (`tag`: a module's tag on its card, a
 * notification's source), or an outlined pill (`pill`: the owner's badge in
 * the modules page head). Colours and, for a chip, size and weight are the
 * caller's.
 */
export const MONO_BADGE = tv({
  slots: { base: "font-mono" },
  variants: {
    variant: {
      chip: { base: "rounded-[4px] px-[5px] py-px" },
      tag: {
        base: "rounded-[4px] px-1.5 text-[9.5px] font-semibold tracking-[0.08em] uppercase",
      },
      pill: {
        base: "inline-flex h-7 items-center gap-1.5 rounded-full border px-[11px] text-[11px] font-semibold",
      },
    },
  },
});
