import { ref } from "vue";
import type { FormEntryContext } from "../../layers/dms-ui/app/entries/composables/form/formEntryContext";
import { FORM_LAYOUT_CLASSES } from "../../layers/dms-ui/app/entries/composables/form/formLayout";

/** Builds a neutral `FormEntryContext` fixture, overriding any fields needed by a test. */
export function formEntryContext(
  overrides: Partial<FormEntryContext> = {},
): FormEntryContext {
  return {
    state: ref({}),
    initialValues: ref({}),
    loading: ref(false),
    componentId: "form",
    pageId: "page",
    layoutClasses: () => FORM_LAYOUT_CLASSES.vertical,
    isFieldHidden: () => false,
    isFieldDisabled: () => false,
    isFieldRequired: () => false,
    isReadOnly: ref(false),
    showsChanges: true,
    isFieldChanged: () => false,
    baselineValue: () => undefined,
    fieldSaveState: () => "idle",
    retrySave: () => {},
    ...overrides,
  };
}
