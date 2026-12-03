import { h, type App, type FunctionalComponent } from "vue";

const UIcon: FunctionalComponent<{ name?: string }> = (props) =>
  h("i", { "data-icon": props.name });
UIcon.props = ["name"];
const UButton: FunctionalComponent<{
  loading?: boolean;
  disabled?: boolean;
}> = (props, { slots, attrs }) =>
  h(
    "button",
    { type: "button", disabled: props.disabled, ...attrs },
    slots.default?.(),
  );
UButton.props = ["loading", "disabled", "color", "size", "icon", "variant"];
/** A modal that draws its body and footer while open, and nothing otherwise. */
const UModal: FunctionalComponent<{ open?: boolean; title?: string }> = (
  props,
  { slots },
) =>
  props.open
    ? h("div", { "data-modal": props.title }, [
        slots.body?.(),
        slots.footer?.(),
      ])
    : null;
UModal.props = ["open", "title"];
const DmsIconWell: FunctionalComponent<{ icon?: string }> = (props) =>
  h("span", { "data-well": props.icon });
DmsIconWell.props = ["icon"];
const DmsStatusPill: FunctionalComponent<{ label?: string }> = (props) =>
  h("span", { "data-pill": "" }, props.label);
DmsStatusPill.props = ["label"];

/** Registers the Nuxt UI and DMS components the module store card draws, as plain markup, on `app`. */
export function registerStoreComponents(app: App): void {
  app.component("UIcon", UIcon);
  app.component("UButton", UButton);
  app.component("UModal", UModal);
  app.component("DmsIconWell", DmsIconWell);
  app.component("DmsStatusPill", DmsStatusPill);
}
