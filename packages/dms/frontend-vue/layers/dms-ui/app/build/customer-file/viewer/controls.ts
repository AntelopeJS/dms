import { h } from "vue";
import { icon, type IconName } from "./icons";

type ButtonLook = "main" | "outline" | "quiet";

interface ButtonOptions {
  /** What it does, in words: its text, or its name when it only shows an icon. */
  label: string;
  onClick: (event: MouseEvent) => void;
  look?: ButtonLook;
  icon?: IconName;
  /** Leaves the focus where it is when the button is pressed with a pointer: leaving a field can move the button before the press ends. */
  keepsFocus?: boolean;
  /** Shows the icon alone, the label as its name and its tip. */
  isIconOnly?: boolean;
  isDisabled?: boolean;
  /** Whether what it toggles is on; none for a button that toggles nothing. */
  isPressed?: boolean;
  /** A count beside the label, in words, such as the replies its list holds. */
  badge?: string;
  class?: string;
}

/**
 * The controls of the file. It opens on a customer's machine with none of the
 * dashboard's scripts, so it draws them itself, from the design tokens the
 * Studio's own are drawn from.
 */
export function button(options: ButtonOptions) {
  const { label, look = "quiet", isIconOnly = false } = options;
  return h(
    "button",
    {
      type: "button",
      class: [
        "cf-button",
        `cf-button-${look}`,
        isIconOnly && "cf-button-icon",
        options.class,
      ],
      disabled: options.isDisabled,
      "aria-label": isIconOnly ? label : undefined,
      title: isIconOnly ? label : undefined,
      "aria-pressed": options.isPressed,
      onClick: options.onClick,
      onMousedown: options.keepsFocus
        ? (event: MouseEvent) => event.preventDefault()
        : undefined,
    },
    [
      options.icon && icon(options.icon),
      !isIconOnly && h("span", label),
      options.badge !== undefined &&
        h("span", { class: "cf-tone", "data-tone": "info" }, options.badge),
    ],
  );
}

/** A link that looks as a button does: one that opens the mail client. */
export function buttonLink(options: {
  label: string;
  href: string;
  look: ButtonLook;
  icon: IconName;
}) {
  return h(
    "a",
    { class: ["cf-button", `cf-button-${options.look}`], href: options.href },
    [icon(options.icon), h("span", options.label)],
  );
}

interface ZoomOptions {
  zoom: number;
  texts: Readonly<Record<"zoom_in" | "zoom_out" | "fit", string>>;
  step: (direction: 1 | -1) => void;
  fit: () => void;
}

/** The zoom of the diagram, or of a page: less, how much, more, and the whole of it. */
export function zoomControls({ zoom, texts, step, fit }: ZoomOptions) {
  return h("div", { class: "cf-zoom" }, [
    button({
      label: texts.zoom_out,
      icon: "minus",
      isIconOnly: true,
      onClick: () => step(-1),
    }),
    h("output", { class: "cf-zoom-value" }, `${Math.round(zoom * 100)}%`),
    button({
      label: texts.zoom_in,
      icon: "plus",
      isIconOnly: true,
      onClick: () => step(1),
    }),
    button({ label: texts.fit, icon: "fit", isIconOnly: true, onClick: fit }),
  ]);
}

/** One tab of a segmented control: pressed while it is the one shown. */
export function tabButton(label: string, isOn: boolean, onClick: () => void) {
  return h(
    "button",
    {
      type: "button",
      role: "tab",
      class: "cf-tab",
      "aria-selected": isOn ? "true" : "false",
      onClick,
    },
    label,
  );
}
