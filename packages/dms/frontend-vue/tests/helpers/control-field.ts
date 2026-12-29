import { computed, type App } from "vue";
import { formFieldInjectionKey } from "@nuxt/ui/composables/useFormField";
import { FORM_CONTROL_ERRORS_KEY } from "../../layers/dms-ui/app/entries/composables/form/formControlErrors";

/**
 * Provides the form field injection and control-error sink on `app`,
 * recording each reported field error into `reported`.
 */
export function provideControlField(
  app: App,
  name: string,
  reported: Map<string, string | undefined>,
  ariaId = name,
): void {
  app.provide(
    formFieldInjectionKey,
    computed(() => ({ name, ariaId })),
  );
  app.provide(FORM_CONTROL_ERRORS_KEY, {
    report: (fieldId: string, message: string | undefined) =>
      reported.set(fieldId, message),
  });
}
