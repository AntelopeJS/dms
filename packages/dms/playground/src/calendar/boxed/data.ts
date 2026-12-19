import type {
  CalendarCategory,
  CalendarEvent,
  CalendarFieldOption,
} from "@antelopejs/interface-dms/base/calendar-types";
import { addDays, currentWeek, zonedInstant } from "../time";

/** The sales team's categories. */
export const BOXED_CATEGORIES: CalendarCategory[] = [
  {
    id: "meeting",
    label: "Client meetings",
    color: "primary",
    icon: "i-ph-handshake",
  },
  { id: "demo", label: "Product demos", color: "info", icon: "i-ph-desktop" },
  {
    id: "site",
    label: "Site visits",
    color: "success",
    icon: "i-ph-map-pin",
  },
  { id: "training", label: "Training", color: "warning" },
  { id: "internal", label: "Internal", color: "neutral", icon: "i-ph-house" },
];

/** The places a meeting takes place in, the location facet's choices. */
export const BOXED_LOCATIONS: CalendarFieldOption[] = [
  { value: "Liège", label: "Liège" },
  { value: "Namur", label: "Namur" },
  { value: "Brussels", label: "Brussels" },
  { value: "Video call", label: "Video call", icon: "i-ph-video-camera" },
];

/** A meeting: the day is an offset in days from this week's Monday. */
type SeedMeeting = [
  categoryId: string,
  title: string,
  client: string,
  dayOffset: number,
  start: string,
  end: string,
  location: string,
];

const MEETINGS: SeedMeeting[] = [
  ["internal", "Monday sales sync", "", 0, "09:00", "09:45", "Liège"],
  [
    "meeting",
    "ERP needs discovery",
    "Lefèbvre Brewery",
    0,
    "10:30",
    "12:00",
    "Namur",
  ],
  [
    "demo",
    "Stock module demo",
    "Collard Joinery",
    0,
    "14:00",
    "15:00",
    "Video call",
  ],
  ["site", "Warehouse visit", "Bodson Transport", 1, "09:00", "11:00", "Liège"],
  ["meeting", "Offer review", "Bodson Transport", 1, "10:00", "11:00", "Liège"],
  [
    "demo",
    "CRM demo",
    "Delvaux Real Estate",
    1,
    "10:30",
    "11:30",
    "Video call",
  ],
  [
    "meeting",
    "Contract signing",
    "Saint-Luc Clinic",
    1,
    "15:00",
    "16:00",
    "Brussels",
  ],
  [
    "training",
    "User training",
    "Lefèbvre Brewery",
    2,
    "09:00",
    "12:30",
    "Namur",
  ],
  ["internal", "Team lunch", "", 2, "12:30", "13:30", "Liège"],
  [
    "meeting",
    "Requirements workshop",
    "City of Seraing",
    3,
    "09:30",
    "11:30",
    "Liège",
  ],
  [
    "demo",
    "Customer portal demo",
    "City of Seraing",
    3,
    "10:00",
    "11:00",
    "Liège",
  ],
  ["site", "Workshop audit", "Collard Joinery", 3, "14:00", "16:30", "Namur"],
  ["internal", "Pipeline review", "", 4, "11:00", "12:00", "Video call"],
  [
    "meeting",
    "Proposal follow-up",
    "Delvaux Real Estate",
    4,
    "14:30",
    "15:15",
    "Video call",
  ],
  [
    "meeting",
    "Project kickoff",
    "Saint-Luc Clinic",
    7,
    "10:00",
    "12:00",
    "Brussels",
  ],
  [
    "training",
    "Administrator training",
    "Bodson Transport",
    8,
    "13:30",
    "17:00",
    "Liège",
  ],
  ["demo", "Planning demo", "Hennen Garage", 9, "10:00", "11:00", "Video call"],
  ["site", "Needs survey", "Hennen Garage", 10, "09:00", "10:30", "Namur"],
  ["internal", "Monthly sales committee", "", 11, "16:00", "17:30", "Liège"],
];

const DONE: SeedMeeting[] = [
  [
    "meeting",
    "First contact",
    "Hennen Garage",
    -4,
    "11:00",
    "11:45",
    "Video call",
  ],
  ["demo", "Invoicing demo", "Lefèbvre Brewery", -3, "14:00", "15:00", "Namur"],
];

function seedMeeting(
  monday: string,
  [categoryId, title, client, dayOffset, start, end, location]: SeedMeeting,
  id: string,
): CalendarEvent {
  const day = addDays(monday, dayOffset);
  return {
    id,
    title,
    subtitle: client || undefined,
    categoryId,
    start: zonedInstant(day, start),
    end: zonedInstant(day, end),
    location,
    data: { client, done: false },
  };
}

/** A meeting marked as done: dimmed, with a badge. */
export function markedDone(event: CalendarEvent): CalendarEvent {
  return {
    ...event,
    muted: true,
    badges: [{ label: "Done", tone: "success", icon: "i-ph-check" }],
    data: { ...event.data, done: true },
  };
}

function fair(monday: string): CalendarEvent {
  return {
    id: "boxed-fair",
    title: "Entreprendre trade fair, booth B12",
    categoryId: "internal",
    allDay: true,
    start: addDays(monday, 9),
    end: addDays(monday, 10),
    location: "Brussels",
    data: { client: "", done: false },
  };
}

/** The sales calendar, its dates computed from the current week. */
export function seedBoxed(): CalendarEvent[] {
  const monday = currentWeek();
  return [
    ...MEETINGS.map((seed, index) =>
      seedMeeting(monday, seed, `boxed-${index + 1}`),
    ),
    ...DONE.map((seed, index) =>
      markedDone(seedMeeting(monday, seed, `boxed-done-${index + 1}`)),
    ),
    fair(monday),
  ];
}
