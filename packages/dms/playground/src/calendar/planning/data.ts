import type {
  CalendarCategory,
  CalendarResource,
  CalendarResourceGroup,
  CalendarSlot,
} from "@antelopejs/interface-dms/base/calendar-types";

/** The four parts of the working day a task is planned in. */
export const PLANNING_SLOTS: CalendarSlot[] = [
  { id: "S1", label: "S1", start: "08:00", end: "10:00" },
  { id: "S2", label: "S2", start: "10:00", end: "12:00" },
  { id: "S3", label: "S3", start: "13:00", end: "15:00" },
  { id: "S4", label: "S4", start: "15:00", end: "17:00" },
];

/** The kinds of task, one category each. */
export const PLANNING_CATEGORIES: CalendarCategory[] = [
  { id: "drawing", label: "Drawings", color: "primary" },
  { id: "estimate", label: "Estimates", color: "success" },
  { id: "review", label: "Reviews", color: "warning" },
  { id: "filing", label: "Permit files", color: "info" },
];

/** The trades of the office, in the order drawn. */
export const PLANNING_GROUPS: CalendarResourceGroup[] = [
  { id: "architects", label: "Architects", description: "Permit files" },
  { id: "draughtsmen", label: "Draughtsmen", description: "Drawings" },
  { id: "estimators", label: "Estimators", description: "Estimates" },
  { id: "coordinators", label: "Coordinators", description: "Reviews" },
];

/** A person: id, name, group, home town. */
type Person = [id: string, name: string, group: string, town: string];

const PEOPLE: Person[] = [
  ["stone", "Muriel Stone", "architects", "Tournai"],
  ["laurent", "Gérald Laurent", "architects", "Namur"],
  ["verschuren", "Quentin Verschuren", "draughtsmen", "Liège"],
  ["carre", "Alice Carré", "draughtsmen", "Liège"],
  ["gobbe", "Jean Gobbe", "draughtsmen", "Spa"],
  ["roberts", "Frank Roberts", "estimators", "Namur"],
  ["villers", "Rita Villers", "estimators", "Liège"],
  ["torrekens", "Louise Torrekens", "coordinators", "Liège"],
];

/** The people tasks are planned on. */
export const PLANNING_RESOURCES: CalendarResource[] = PEOPLE.map(
  ([id, label, group, town]) => ({
    id,
    label,
    group,
    description: town,
  }),
);

const NAMES = new Map<string, string>(PEOPLE.map(([id, name]) => [id, name]));

/** The name of a person, or `undefined` for an id the office does not know. */
export function personName(id: string): string | undefined {
  return NAMES.get(id);
}
