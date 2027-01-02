import {
  h,
  nextTick,
  type Component,
  type FunctionalComponent,
  type VNode,
} from "vue";

export const UButton: FunctionalComponent = (_props, { slots, attrs }) =>
  h("button", { type: "button", ...attrs }, slots.default?.());

const UBadge: FunctionalComponent = (_props, { slots, attrs }) =>
  h("span", attrs, slots.default?.());

const UAlert: FunctionalComponent<{ title?: string }> = (props) =>
  h("div", { role: "alert" }, props.title);
UAlert.props = ["title"];

const UTextarea: FunctionalComponent<
  { modelValue?: string },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
  h("textarea", {
    ...attrs,
    value: props.modelValue,
    onInput: (event: Event) => {
      if (event.target instanceof HTMLTextAreaElement) {
        emit("update:modelValue", event.target.value);
      }
    },
  });
UTextarea.props = ["modelValue"];
UTextarea.emits = ["update:modelValue"];

/** Stands in for Nuxt UI's input: one with `autofocus` takes the focus once drawn, as the real one does. */
export const UInput: FunctionalComponent<
  { modelValue?: string },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
  h("input", {
    ...attrs,
    value: props.modelValue,
    onVnodeMounted: (vnode: VNode) => {
      if (attrs.autofocus !== undefined && vnode.el instanceof HTMLElement) {
        vnode.el.focus();
      }
    },
    onInput: (event: Event) => {
      if (event.target instanceof HTMLInputElement) {
        emit("update:modelValue", event.target.value);
      }
    },
  });
UInput.props = ["modelValue", "size"];
UInput.emits = ["update:modelValue"];

const USwitch: FunctionalComponent<
  { modelValue?: boolean },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
  h("button", {
    ...attrs,
    type: "button",
    role: "switch",
    "aria-checked": String(!!props.modelValue),
    onClick: () => emit("update:modelValue", !props.modelValue),
  });
USwitch.props = ["modelValue"];
USwitch.emits = ["update:modelValue"];

type SelectItem = { label: string; description?: string; value: unknown };
/** Stands in for Nuxt UI's select: a native `<select>` of the items, followed by what the `default` slot draws in the trigger. */
const USelect: FunctionalComponent<
  { modelValue?: unknown; items?: SelectItem[] },
  ["update:modelValue"]
> = (props, { emit, attrs, slots }) => [
  h(
    "select",
    {
      ...attrs,
      value: String(props.modelValue),
      onChange: (event: Event) => {
        if (!(event.target instanceof HTMLSelectElement)) return;
        const picked = (props.items ?? [])[event.target.selectedIndex];
        emit("update:modelValue", picked?.value);
      },
    },
    (props.items ?? []).map((item) =>
      h(
        "option",
        { value: String(item.value), "data-description": item.description },
        item.label,
      ),
    ),
  ),
  slots.default?.({ modelValue: props.modelValue, open: false }),
];
USelect.inheritAttrs = false;
USelect.props = ["modelValue", "items"];
USelect.emits = ["update:modelValue"];

/** Stands in for Nuxt UI's select menu: the select stand-in over its items, its groups flattened and their labels left out. Its listeners reach the select. */
const USelectMenu: FunctionalComponent<{
  modelValue?: unknown;
  items?: (SelectItem | { type: "label"; label: string })[][];
}> = (props, { attrs }) =>
  h(USelect, {
    ...attrs,
    modelValue: props.modelValue,
    items: (props.items ?? [])
      .flat()
      .flatMap((item) => ("value" in item ? [item] : [])),
  });
USelectMenu.inheritAttrs = false;
USelectMenu.props = ["modelValue", "items", "valueKey", "content"];

/** Stands in for Nuxt UI's input menu: the input stand-in, where a typed value is the model at once. Its listeners reach the input. */
const UInputMenu: FunctionalComponent<{ modelValue?: string }> = (
  props,
  { attrs },
) => h(UInput, { ...attrs, modelValue: props.modelValue });
UInputMenu.inheritAttrs = false;
UInputMenu.props = ["modelValue", "items", "mode", "content"];

/** Stands in for Nuxt UI's modal: its `content` props land on the dialog, as Nuxt UI binds them to the dialog's content element. */
const UModal: FunctionalComponent<{
  open?: boolean;
  title?: string;
  content?: Record<string, string>;
}> = (props, { slots }) =>
  props.open
    ? h(
        "div",
        { ...props.content, role: "dialog", "aria-label": props.title },
        [slots.body?.(), slots.footer?.()],
      )
    : null;
UModal.props = ["open", "title", "content"];

/** Stands in for Nuxt UI's slideover, whose root draws no element: only `content` and the `ui.content` classes reach the panel teleported to the body. */
const USlideover: FunctionalComponent<
  {
    open?: boolean;
    title?: string;
    content?: Record<string, string>;
    ui?: { content?: string };
  },
  ["update:open"]
> = (props, { slots }) =>
  props.open
    ? h(
        "div",
        {
          ...props.content,
          class: props.ui?.content,
          role: "dialog",
          "aria-label": props.title,
        },
        [slots.body?.()],
      )
    : null;
USlideover.props = ["open", "title", "content", "ui"];
USlideover.emits = ["update:open"];

/** Stands in for Nuxt UI's tooltip: it draws its trigger and records the text and the key badges it would show. */
const UTooltip: FunctionalComponent<{ text?: string; kbds?: string[] }> = (
  props,
  { slots },
) =>
  h(
    "span",
    {
      "data-tooltip": props.text ?? "",
      "data-tooltip-kbds": JSON.stringify(props.kbds ?? []),
    },
    slots.default?.(),
  );
UTooltip.props = ["text", "kbds"];

/** The `data-*` keys of an item, which Nuxt UI puts on the item it draws, as the viewer's menus set them. */
const PASSED_ATTRIBUTES = [
  "data-dms-mockup-history",
  "data-dms-mockup-health",
  "data-dms-mockup-own-agent-open",
  "data-dms-mockup-shortcuts-open",
  "data-dms-mockup-title-edit",
] as const;

/** One item of the dropdown menu as the stub reads it: the keys Nuxt UI passes through to the item, and the ones it acts on. */
interface MenuItem extends Partial<
  Record<(typeof PASSED_ATTRIBUTES)[number], string>
> {
  label?: string;
  icon?: string;
  badge?: string;
  slot?: string;
  ui?: { label?: string };
  description?: string;
  type?: string;
  checked?: boolean;
  disabled?: boolean;
  to?: string;
  kbds?: string[];
  onSelect?: () => void;
  onUpdateChecked?: (checked: boolean) => void;
}

function passedAttributes(item: MenuItem): Record<string, string | undefined> {
  return Object.fromEntries(PASSED_ATTRIBUTES.map((key) => [key, item[key]]));
}

/** A separator, which Nuxt UI draws between two groups of a menu. */
const SEPARATOR: MenuItem = { type: "separator" };

/** The groups of a menu's `items`: a flat list is one group. */
function groupsOf(items: (MenuItem | MenuItem[])[]): MenuItem[][] {
  const flat = items.filter(
    (entry): entry is MenuItem => !Array.isArray(entry),
  );
  return flat.length > 0
    ? [flat]
    : items.filter((entry) => Array.isArray(entry));
}

/**
 * Stands in for Nuxt UI's dropdown menu: it draws its trigger and each item,
 * of one group or of several, as a button, with a separator between two
 * groups; the items stay drawn whether the menu is open or not. An item
 * picked runs its action (a checkbox item reports its new state), then
 * closes the menu as Reka does: the content's `onCloseAutoFocus` may keep
 * the focus where it is, else the trigger takes it back. A disabled item
 * does nothing.
 */
export const UDropdownMenu: FunctionalComponent<{
  items?: MenuItem[] | MenuItem[][];
  content?: { onCloseAutoFocus?: (event: Event) => void };
}> = (props, { slots }) => {
  const items = groupsOf(props.items ?? []).flatMap((group, index) =>
    index === 0 ? group : [SEPARATOR, ...group],
  );
  return h("div", [
    slots.default?.(),
    ...items.map((item) =>
      item.type === "separator"
        ? h("hr", { "data-menu-separator": "" })
        : item.type === "label"
          ? h("div", [
              h(
                "div",
                {
                  "data-menu-label": item.label,
                  "data-menu-badge": item.badge,
                  "data-menu-label-class": item.ui?.label,
                },
                item.label,
              ),
              h(
                "div",
                { "data-menu-label-content": item.label },
                slots[`${item.slot}-label`]?.({ item }),
              ),
            ])
          : h(
              "button",
              {
                ...passedAttributes(item),
                type: "button",
                role:
                  item.type === "checkbox" ? "menuitemcheckbox" : "menuitem",
                "aria-checked":
                  item.type === "checkbox" ? !!item.checked : undefined,
                disabled: item.disabled,
                "data-to": item.to,
                "data-menu-item": item.label,
                "data-menu-icon": item.icon,
                "data-menu-description": item.description,
                "data-menu-kbds": JSON.stringify(item.kbds ?? []),
                onClick: async (event: Event) => {
                  const trigger =
                    event.currentTarget instanceof Element
                      ? event.currentTarget.parentElement?.firstElementChild
                      : undefined;
                  if (item.type === "checkbox")
                    item.onUpdateChecked?.(!item.checked);
                  item.onSelect?.();
                  await nextTick();
                  const close = new Event("closeAutoFocus", {
                    cancelable: true,
                  });
                  props.content?.onCloseAutoFocus?.(close);
                  if (
                    !close.defaultPrevented &&
                    trigger instanceof HTMLElement
                  ) {
                    trigger.focus();
                  }
                },
              },
              slots[`${item.slot ?? "item"}-label`]?.({ item }) ?? item.label,
            ),
    ),
  ]);
};
UDropdownMenu.props = ["items", "content"];

/** Stands in for Nuxt UI's chip: it draws what it wraps, and the colour and text of the badge it shows, none while `show` is off. */
const UChip: FunctionalComponent<{
  show?: boolean;
  color?: string;
  text?: string | number;
}> = (props, { slots, attrs }) =>
  h(
    "span",
    {
      ...attrs,
      "data-chip": props.show ? (props.color ?? "") : undefined,
      "data-chip-text": props.show ? props.text : undefined,
    },
    slots.default?.(),
  );
UChip.props = ["show", "color", "text"];

/** Stands in for Nuxt UI's popover: it draws its trigger and its content, always open, with the `data-*` keys of its `content` props on the content, as Nuxt UI binds them to the content element. */
const UPopover: FunctionalComponent<{
  content?: Record<string, string | number>;
}> = (props, { slots }) =>
  h("div", [
    slots.default?.(),
    h(
      "div",
      Object.fromEntries(
        Object.entries(props.content ?? {}).filter(([key]) =>
          key.startsWith("data-"),
        ),
      ),
      slots.content?.(),
    ),
  ]);
UPopover.props = ["content"];

/** Stands in for Nuxt UI's checkbox: a labelled checkbox that sets its model. */
const UCheckbox: FunctionalComponent<
  { modelValue?: boolean; label?: string },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
  h("label", [
    h("input", {
      ...attrs,
      type: "checkbox",
      checked: !!props.modelValue,
      onChange: (event: Event) => {
        if (event.target instanceof HTMLInputElement) {
          emit("update:modelValue", event.target.checked);
        }
      },
    }),
    props.label,
  ]);
UCheckbox.props = ["modelValue", "label"];
UCheckbox.emits = ["update:modelValue"];
UCheckbox.inheritAttrs = false;

/** Stands in for Nuxt UI's key badge. */
const UKbd: FunctionalComponent<{ value?: string }> = (props) =>
  h("kbd", props.value);
UKbd.props = ["value"];

export const UIcon: FunctionalComponent = (_props, { attrs }) =>
  h("span", attrs);

/** Stands in for a Nuxt UI component the viewer's panels draw around their content: its default slot in a `div`. */
const UContainer: FunctionalComponent = (_props, { slots, attrs }) =>
  h("div", attrs, slots.default?.());

interface SearchRow {
  label: string;
  onSelect?: (event: Event) => void;
}

interface SearchProps {
  open: boolean;
  searchTerm: string;
  groups: { items?: SearchRow[] }[];
  content: { onCloseAutoFocus?: (event: Event) => void };
}

let isSearchShown = false;
let searchReturnTo: Element | null = null;

/**
 * What the dashboard group's `dashboard:search:toggle` hook runs: the search
 * drawn last flips its own `open`. The search button calls it and nothing
 * else, so a button not wired to a search opens nothing.
 */
let toggleSearch: (() => void) | undefined;

/** Stands in for Nuxt UI's dashboard search button: a button that toggles the dashboard's search, with the label and key badges it would show, and, collapsed, its tooltip around it. */
const UDashboardSearchButton: FunctionalComponent<{
  label?: string;
  kbds?: string[];
  collapsed?: boolean;
  tooltip?: { text?: string; kbds?: string[] };
}> = (props, { attrs }) => {
  const button = h(
    "button",
    {
      type: "button",
      "data-search-collapsed": String(props.collapsed ?? false),
      "data-search-kbds": JSON.stringify(props.kbds ?? []),
      ...(props.collapsed && { "aria-label": props.label }),
      ...attrs,
      onClick: () => toggleSearch?.(),
    },
    props.collapsed ? undefined : props.label,
  );
  return props.collapsed && props.tooltip
    ? h(UTooltip, { ...props.tooltip }, () => button)
    : button;
};
UDashboardSearchButton.inheritAttrs = false;
UDashboardSearchButton.props = ["label", "kbds", "collapsed", "tooltip"];

/**
 * Stands in for Nuxt UI's dashboard search: while `open`, a field and the
 * rows of its groups whose label holds the term typed, as buttons. A press on
 * a row runs its `onSelect` and closes the search, then, as the dialog does,
 * offers the `content`'s `onCloseAutoFocus` the event before the focus goes
 * back to where it was when the search opened. Escape in the field closes it
 * with nothing picked.
 */
const UDashboardSearch: FunctionalComponent<
  SearchProps,
  ["update:open", "update:searchTerm"]
> = (props, { emit }) => {
  toggleSearch = () => emit("update:open", !props.open);
  if (props.open && !isSearchShown) searchReturnTo = document.activeElement;
  if (!props.open && isSearchShown) {
    const event = new Event("closeAutoFocus", { cancelable: true });
    props.content.onCloseAutoFocus?.(event);
    if (!event.defaultPrevented && searchReturnTo instanceof HTMLElement) {
      searchReturnTo.focus();
    }
  }
  isSearchShown = props.open;
  const term = props.searchTerm.trim().toLowerCase();
  return props.open
    ? h("div", { "data-dms-mockup-search-dialog": "" }, [
        h("input", {
          value: props.searchTerm,
          onInput: (event: Event) => {
            if (event.target instanceof HTMLInputElement) {
              emit("update:searchTerm", event.target.value);
            }
          },
          onKeydown: (event: KeyboardEvent) => {
            if (event.key === "Escape") emit("update:open", false);
          },
        }),
        ...props.groups
          .flatMap(({ items = [] }) => items)
          .filter(({ label }) => label.toLowerCase().includes(term))
          .map((row) =>
            h(
              "button",
              {
                type: "button",
                "data-dms-mockup-search-row": row.label,
                onClick: () => {
                  row.onSelect?.(new Event("select"));
                  emit("update:open", false);
                },
              },
              row.label,
            ),
          ),
      ])
    : null;
};
UDashboardSearch.props = ["open", "searchTerm", "groups", "content"];
UDashboardSearch.emits = ["update:open", "update:searchTerm"];

/** The Nuxt UI components the viewer draws, by the name it registers them under. */
export const MOCKUP_UI_STUBS = {
  UButton,
  UBadge,
  UAlert,
  UCheckbox,
  UTextarea,
  UInput,
  USwitch,
  USelect,
  USelectMenu,
  UInputMenu,
  UModal,
  UDashboardSearch,
  UDashboardSearchButton,
  USlideover,
  UIcon,
  UTooltip,
  UChip,
  UKbd,
  UDropdownMenu,
  UPopover,
  UFormField: UContainer,
  UFieldGroup: UContainer,
  UCollapsible: UContainer,
  UTabs: UContainer,
  UTable: UContainer,
  DmsDisplayValue: UContainer,
  DmsChartBlock: UContainer,
  DmsKpiCard: UContainer,
  UColorPicker: UContainer,
  USlider: UContainer,
  USkeleton: UContainer,
  USeparator: UContainer,
} satisfies Record<string, Component>;
