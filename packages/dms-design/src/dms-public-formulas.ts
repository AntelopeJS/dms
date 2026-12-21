import { SIDEBAR_DESCRIPTIONS } from "./dms-sidebar-nav";

/** What each formula of the agents' and sketches' contract is for: the `publicFormulas` of `dmsDefaultDesign()`. */
export const DMS_PUBLIC_FORMULAS = {
  "--font-heading":
    "The font of page titles and headings, h1 to h3: the body font until a font.heading token sets one.",
  "--font-data":
    "The font of KPI values and amounts, and of the chart's axes and data labels when the chart atom's labelFont is data, as font-data: the body font until a font.data token sets one.",
  "--font-label":
    "The font of small labels, IDs, counts and the uppercase eyebrow, as font-label: the code font until a font.label token sets one.",
  "--border-width-thick":
    "The width of an emphasised border or divider, as border-thick, border-b-thick and divide-y-thick: twice border-width.thin until a token pins it.",
  "--radius-pill":
    "The rounding of pills, chips, status dots and every full rounding but avatars, as rounded-pill: fully round until a radius.pill token sets it.",
  "--ui-primary":
    "Text, icons and rings in the primary color on the default surfaces.",
  "--ui-secondary":
    "Text and icons in the secondary color on the default surfaces.",
  "--ui-success": "Text and icons that say success.",
  "--ui-warning": "Text and icons that warn.",
  "--ui-error": "Text and icons that say error.",
  "--ui-info": "Text and icons that inform.",
  "--ui-radius":
    "The radius unit: --radius-xs to --radius-xl, as rounded-xs to rounded-xl, are 0.5, 1, 1.5, 2 and 3 times it.",
  "--radius-xs": "Half the radius unit: badges, chips, small marks.",
  "--radius-sm": "The radius unit: small controls.",
  "--radius-md": "1.5 times the radius unit: buttons, fields, menus.",
  "--radius-lg": "2 times the radius unit: panels and popovers.",
  "--radius-xl": "3 times the radius unit: large panels and modals.",
  "--dms-accent":
    "The accent, the primary role's 500 in light and 400 in dark.",
  "--dms-accent-fill":
    "The fill of primary solid buttons and checked controls.",
  "--dms-accent-fill-hover": "The accent fill under the pointer.",
  "--dms-accent-gradient":
    "The stops of the gradient the primary solid button draws over its fill when the button atom's primaryFill is gradient or glow, a stop list with no shape. CSS you write can wrap the stops: linear-gradient(135deg, var(--dms-accent-gradient)). The accent fill to the secondary 400 until a gradient token dms.accent-gradient sets it.",
  "--dms-accent-on-fill": "Text and icons on the accent fill.",
  "--ui-on-primary":
    "Text and icons on a primary solid fill, the accent fill: --dms-accent-on-fill.",
  "--ui-on-secondary": "Text and icons on a secondary solid fill.",
  "--ui-on-success": "Text and icons on a success solid fill.",
  "--ui-on-info": "Text and icons on an info solid fill.",
  "--ui-on-warning": "Text and icons on a warning solid fill.",
  "--ui-on-error": "Text and icons on an error solid fill.",
  "--dms-accent-tint":
    "A translucent accent wash: selected rows, active items, hovered drop zones.",
  "--dms-accent-tint-strong": "A stronger accent wash.",
  "--dms-accent-line": "A translucent accent border.",
  "--dms-success-tint": "The fill of success badges and callouts.",
  "--dms-success-line": "The border of success badges and callouts.",
  "--dms-warning-tint": "The fill of warning badges and callouts.",
  "--dms-warning-line": "The border of warning badges and callouts.",
  "--dms-error-tint": "The fill of error badges and callouts.",
  "--dms-error-line": "The border of error badges and callouts.",
  "--dms-info-tint": "The fill of info badges and callouts.",
  "--dms-info-line": "The border of info badges and callouts.",
  "--dms-surface-card": "The surface of cards.",
  "--dms-halo-accent":
    "A soft accent halo around a large target: a drop zone, a highlighted panel, the command palette.",
  "--dms-halo-accent-sm":
    "A small accent halo around a small selected or active element: a row marker, a tab, an open trigger.",
  "--dms-halo-error-sm": "A small error halo around an invalid control.",
  "--shadow-halo-sm":
    "A halo of 3 px around a small element, such as a status dot, in its current color: shadow-halo-sm with a text color.",
  "--shadow-halo":
    "A halo of 4 px around an element, such as a status badge or an active step, in its current color: shadow-halo with a text color.",
  "--shadow-halo-lg":
    "A halo of 6 px around a large target, such as a drop zone, in its current color: shadow-halo-lg with a text color.",
  "--shadow-halo-xl":
    "A halo of 8 px around a prominent element, such as a completed state, in its current color: shadow-halo-xl with a text color.",
  "--shadow-glow":
    "A soft glow of 6 px around a status dot, in its current color: shadow-glow with a text color.",
  ...SIDEBAR_DESCRIPTIONS,
} as const satisfies Readonly<Record<string, string>>;
