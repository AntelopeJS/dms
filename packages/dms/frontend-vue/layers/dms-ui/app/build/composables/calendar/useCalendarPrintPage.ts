import { onMounted, watch } from "vue";
import { useStyleTag } from "@vueuse/core";

/** The sheet a calendar with a Print button prints on. */
export const CALENDAR_PRINT_PAGE = "@page { size: A4 landscape }";

/**
 * Sets the printed sheet to A4 landscape while a calendar with `toolbar.print`
 * is mounted. An `@page` rule cannot be tied to an element, so the rule is a
 * style the calendar adds once mounted and removes when it unmounts or when
 * print turns off: any other page printed keeps its own sheet.
 */
export function useCalendarPrintPage(isPrintable: () => boolean): void {
  const sheet = useStyleTag(CALENDAR_PRINT_PAGE, {
    id: "dms-calendar-print-page",
    immediate: false,
  });
  onMounted(() => {
    watch(
      isPrintable,
      (printable) => {
        if (printable) sheet.load();
        else sheet.unload();
      },
      { immediate: true },
    );
  });
}
