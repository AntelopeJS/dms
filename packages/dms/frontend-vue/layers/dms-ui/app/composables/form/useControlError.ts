import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import {
  FORM_CONTROL_ERRORS_KEY,
  FORM_CONTROL_NAME_KEY,
} from "../../build/composables/form/formControlErrors";

/**
 * Lets a control refuse what was typed into it (a duration or JSON it cannot
 * read): inside a form, the message becomes the field's error, which blocks
 * the submit and joins the form's summary like any other. `message` holds it
 * for a control used outside a form.
 *
 * Call it in the setup of a field's input component. `report(message)` sets
 * the error, `report(undefined)` clears it; the error follows the control when
 * its row moves, and is cleared when the component unmounts.
 */
export function useControlError() {
  const field = inject(formFieldInjectionKey, undefined);
  const cellName = inject(FORM_CONTROL_NAME_KEY, undefined);
  const name = computed(() => field?.value?.name ?? cellName?.value);
  const errors = inject(FORM_CONTROL_ERRORS_KEY, null);
  const message = ref<string>();

  function report(next: string | undefined): void {
    if (message.value === next) return;
    message.value = next;
    if (name.value) errors?.report(name.value, next);
  }

  watch(name, (_, previous) => {
    if (previous && message.value) errors?.report(previous, undefined);
  });
  watch(
    name,
    (current) => {
      if (current && message.value) errors?.report(current, message.value);
    },
    { flush: "post" },
  );

  onBeforeUnmount(() => report(undefined));

  return { message, report };
}
