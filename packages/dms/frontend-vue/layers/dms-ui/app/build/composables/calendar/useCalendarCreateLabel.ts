import { computed, type ComputedRef } from "vue";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type { CalendarContext } from "./calendarModel";
import { optionObject } from "./calendarOptions";

/**
 * The words the block gives to creating an event: `create.buttonLabel` when
 * set, the locale's `dms.calendar.toolbar.new` otherwise.
 */
export function useCalendarCreateLabel(
  ctx: CalendarContext,
): ComputedRef<string> {
  const { t } = useI18n();
  const { processText } = useComposedText();
  return computed(() => {
    const label = optionObject(
      ctx.options.value.raw.editing?.create,
    )?.buttonLabel;
    return label ? processText(label) : t("dms.calendar.toolbar.new");
  });
}
