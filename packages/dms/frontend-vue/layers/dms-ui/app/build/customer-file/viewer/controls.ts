import { h } from "vue";
import {
  comboKeys,
  type KeyCombo,
} from "../../../components/flow-canvas/canvasKeys";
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
  /** What it shows in place of its label, which stays its name: a zoom level that resets the zoom. */
  value?: string;
  /** Draws the tip of an icon alone as the Studio's toolbar does, with the key that does the same when there is one. */
  tip?: { keys?: KeyCombo };
  isDisabled?: boolean;
  /** Whether what it toggles is on; none for a button that toggles nothing. */
  isPressed?: boolean;
  /** A count beside the label, in words, such as the replies its list holds. */
  badge?: string;
  class?: string;
}

/** The keys of `combo` as a key badge prints them: a letter in capitals. */
const keyNames = (combo: KeyCombo) =>
  comboKeys(combo).map((key) => (key.length === 1 ? key.toUpperCase() : key));

/** A tip over its button, with the keys that do the same. */
function tipOf(label: string, keys: KeyCombo | undefined) {
  return h("span", { class: "cf-tip", "aria-hidden": "true" }, [
    label,
    keys && keyNames(keys).map((key) => h("kbd", { key }, key)),
  ]);
}

/**
 * The controls of the file. It opens on a customer's machine with none of the
 * dashboard's scripts, so it draws them itself, from the design tokens the
 * Studio's own are drawn from.
 */
export function button(options: ButtonOptions) {
  const { label, look = "quiet", isIconOnly = false, tip, value } = options;
  const isNamed = isIconOnly || value !== undefined;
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
      "aria-label": isNamed ? label : undefined,
      "aria-keyshortcuts": tip?.keys && keyNames(tip.keys).join("+"),
      title: isNamed && !tip ? label : undefined,
      "aria-pressed": options.isPressed,
      onClick: options.onClick,
      onMousedown: options.keepsFocus
        ? (event: MouseEvent) => event.preventDefault()
        : undefined,
    },
    [
      options.icon && icon(options.icon),
      !isIconOnly && h("span", value ?? label),
      options.badge !== undefined &&
        h("span", { class: "cf-tone", "data-tone": "info" }, options.badge),
      tip && tipOf(label, tip.keys),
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
