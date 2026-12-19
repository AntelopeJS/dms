import { Category } from "@antelopejs/interface-dms/page";
import { componentsSection } from "../sections";

/** After the table view (30), before the Form (40): editing in place, by time. */
export const calendarCategory = Category("calendar", {
  displayName: "Calendar",
  icon: "i-ph-calendar-dots",
  order: 36,
  category: componentsSection,
});

/** The root of the demos' API routes. */
export const CALENDAR_API = "/api/playground/calendar";
