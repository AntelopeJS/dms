import { computed, type ComputedRef } from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type { AgendaContext } from "./agendaModel";
import { optionObject } from "./agendaOptions";

/**
 * The words the block gives to creating an event: `create.buttonLabel` when
 * set, "New event" otherwise. The toolbar's button and the title of the new
 * event's drawer, modal and popover all read it.
 */
export function useAgendaCreateLabel(ctx: AgendaContext): ComputedRef<string> {
  const { t } = useI18n();
  const { processText } = useComposedText();
  return computed(() => {
    const label = optionObject(ctx.options.value.raw.create)?.buttonLabel;
    return label ? processText(label) : t("dms.agenda.toolbar.new");
  });
}
