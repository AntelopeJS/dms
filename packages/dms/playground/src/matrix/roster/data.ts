import { z } from "zod";
import { MATRIX_API } from "../category";
import {
  type CellColumn,
  cellColumn,
  type OptionStyle,
  readOnlyColumn,
  rowsStore,
} from "../columns";

export const ROSTER_API = `${MATRIX_API}/roster`;

const ShiftSchema = z.enum(
  ["morning", "evening", "night", "off"],
  "This shift does not exist.",
);

const SHIFT_STYLE = {
  morning: { label: "Morning", textColor: "info" },
  evening: { label: "Evening", textColor: "warning" },
  night: { label: "Night", textColor: "primary" },
  off: { label: "Off" },
} satisfies Record<z.infer<typeof ShiftSchema>, OptionStyle>;

export const SHIFTS = ShiftSchema.options.map((value) => ({
  value,
  ...SHIFT_STYLE[value],
}));

export const DAYS = [
  { id: "mon", name: "Monday" },
  { id: "tue", name: "Tuesday" },
  { id: "wed", name: "Wednesday" },
  { id: "thu", name: "Thursday" },
  { id: "fri", name: "Friday" },
  { id: "sat", name: "Saturday" },
  { id: "sun", name: "Sunday" },
];

const PEOPLE = ["Alice", "Bruno", "Chloe", "Dmitri", "Elena", "Farid"];
const PERSON_STEP = 2;
const DAY_STEP = 3;

/** A person and their shift of each day of the week. */
interface RosterRow {
  id: string;
  person: string;
  shifts: z.infer<typeof ShiftSchema>[];
}

/** The roster, in memory: a reload shows what was saved, a restart puts the seed back. */
const roster: RosterRow[] = PEOPLE.map((person, personIndex) => ({
  id: person.toLowerCase(),
  person,
  shifts: DAYS.map(
    (_, dayIndex) =>
      SHIFTS[(personIndex * PERSON_STEP + dayIndex * DAY_STEP) % SHIFTS.length]
        .value,
  ),
}));

/** A person as the grid lists them: their shift under the id of each day. */
export const listRoster = () =>
  roster.map((row) => ({
    id: row.id,
    person: row.person,
    ...Object.fromEntries(
      DAYS.map((day, index) => [day.id, row.shifts[index]]),
    ),
  }));

const dayColumns = DAYS.map((day, index): [string, CellColumn<RosterRow>] => [
  day.id,
  cellColumn(ShiftSchema, {
    get: (row: RosterRow) => row.shifts[index],
    set: (row, shift) => {
      row.shifts[index] = shift;
    },
  }),
]);

/** The cells of the roster, as the save route reads, checks and writes them. */
export const rosterStore = rowsStore(roster, {
  person: readOnlyColumn((row: RosterRow) => row.person),
  ...Object.fromEntries(dayColumns),
});
