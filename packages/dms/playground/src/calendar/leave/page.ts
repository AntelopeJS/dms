import { Banner } from "@antelopejs/interface-dms/base";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { PageController, RegisterPage } from "@antelopejs/interface-dms/page";
import { CALENDAR_API, calendarCategory } from "../category";
import { DEMO_TIME_ZONE } from "../time";
import { LEAVE_CATEGORIES, LEAVE_PEOPLE_OPTIONS } from "./data";

export const CALENDAR_LEAVE_SLUG = "calendar-leave";
export const CALENDAR_LEAVE_API = `${CALENDAR_API}/leave`;

@RegisterPage()
export class PageCalendarLeave extends PageController(
  CALENDAR_LEAVE_SLUG,
  {
    displayName: "Leave planner",
    icon: "i-ph-umbrella-simple",
    category: calendarCategory,
    order: 60,
    description:
      "The leave of a team of six over the current year, a row per month and a cell per day. Paid leave, sick leave and training have their own colour. Changes wait in a save bar, and a review lists each one before it is saved. The route refuses a leave that ends before it starts or overlaps another leave of the same person.",
  },
  DefaultLayout({
    fullWidth: true,
    headerActions: [
      {
        label: "Reset the planner",
        permission: "calendar.edit",
        icon: "i-ph-arrow-counter-clockwise",
        target: {
          type: "api",
          url: `${CALENDAR_LEAVE_API}/reset`,
          method: "POST",
          successMessage: "The planner is back as it started",
        },
      },
    ],
  }),
) {
  static guide = Banner({
    tone: "info",
    size: "sm",
    title: "What to try",
    description:
      "Drag a leave to other days. It is marked as not saved yet, and the save bar counts it. Drag across empty days to draft a new leave. Press Save, or Ctrl+S, to see the review. Move a leave onto another leave of the same person and the route refuses it. Switch to Month or List to see the same leave there.",
    dismissible: true,
  });

  static calendar = Calendar({
    title: "Team leave",
    fetchUrl: `${CALENDAR_LEAVE_API}/events`,
    saveUrl: `${CALENDAR_LEAVE_API}/save`,
    saveMode: "staged",
    review: true,
    categories: LEAVE_CATEGORIES,
    views: ["year", "month", "list"],
    weekStartsOn: 1,
    timeZone: DEMO_TIME_ZONE,
    create: { trigger: "drag", buttonLabel: "New leave" },
    details: { container: "drawer", size: "md" },
    fields: [
      {
        id: "title",
        label: "Person",
        kind: "select",
        options: LEAVE_PEOPLE_OPTIONS,
        required: true,
      },
      { id: "categoryId", label: "Kind of leave" },
      { id: "start", label: "First day" },
      { id: "end", label: "Last day" },
      { id: "description", label: "Note", kind: "longText" },
    ],
    sidebar: {
      position: "left",
      sections: ["categories", "tip"],
      tip: "Drag across days to draft a leave. Drag a leave to move it.",
    },
    legend: { title: "Kinds of leave", toggles: true, counts: true },
    toolbar: { datePicker: true, refresh: true },
  });
}
