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
> = (props, { emit }) =>
  h("textarea", {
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
UInput.props = ["modelValue"];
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

type SelectItem = { label: string; value: unknown };
const USelect: FunctionalComponent<
  { modelValue?: unknown; items?: SelectItem[] },
  ["update:modelValue"]
> = (props, { emit, attrs }) =>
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
      h("option", { value: String(item.value) }, item.label),
    ),
  );
USelect.props = ["modelValue", "items"];
USelect.emits = ["update:modelValue"];

const UModal: FunctionalComponent<{ open?: boolean; title?: string }> = (
  props,
  { slots },
) =>
  props.open
    ? h("div", { role: "dialog", "aria-label": props.title }, [
        slots.body?.(),
        slots.footer?.(),
      ])
    : null;
UModal.props = ["open", "title"];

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

/**
 * Stands in for Nuxt UI's dropdown menu: it draws its trigger and each item as
 * a button. An item picked runs its action, then closes the menu as Reka does:
 * the content's `onCloseAutoFocus` may keep the focus where it is, else the
 * trigger takes it back.
 */
export const UDropdownMenu: FunctionalComponent<{
  items?: Array<{ label?: string; onSelect?: () => void }>;
  content?: { onCloseAutoFocus?: (event: Event) => void };
}> = (props, { slots }) =>
  h("div", [
    slots.default?.(),
    ...(props.items ?? []).map((item) =>
      h(
        "button",
        {
          type: "button",
          "data-menu-item": item.label,
          onClick: async (event: Event) => {
            const trigger =
              event.currentTarget instanceof Element
                ? event.currentTarget.parentElement?.firstElementChild
                : undefined;
            item.onSelect?.();
            await nextTick();
            const close = new Event("closeAutoFocus", { cancelable: true });
            props.content?.onCloseAutoFocus?.(close);
            if (!close.defaultPrevented && trigger instanceof HTMLElement) {
              trigger.focus();
            }
          },
        },
        item.label,
      ),
    ),
  ]);
UDropdownMenu.props = ["items", "content"];

/** Stands in for Nuxt UI's popover: it draws its trigger and its content, always open. */
const UPopover: FunctionalComponent = (_props, { slots }) =>
  h("div", [slots.default?.(), slots.content?.()]);

/** Stands in for Nuxt UI's key badge. */
const UKbd: FunctionalComponent<{ value?: string }> = (props) =>
  h("kbd", props.value);
UKbd.props = ["value"];

export const UIcon: FunctionalComponent = (_props, { attrs }) =>
  h("span", attrs);

/** The Nuxt UI components the viewer draws, by the name it registers them under. */
export const MOCKUP_UI_STUBS = {
  UButton,
  UBadge,
  UAlert,
  UTextarea,
  UInput,
  USwitch,
  USelect,
  UModal,
  UIcon,
  UTooltip,
  UKbd,
  UDropdownMenu,
  UPopover,
} satisfies Record<string, Component>;
