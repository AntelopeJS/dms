import { Controller } from "@antelopejs/interface-api";
import { DataController } from "@antelopejs/interface-data-api";
import {
  Access,
  AccessMode,
  Listable,
  ModelReference,
} from "@antelopejs/interface-data-api/metadata";
import { Schema } from "@antelopejs/interface-database";
import {
  BasicDataModel,
  Field,
  Model,
  RegisterSchema,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Column } from "@antelopejs/interface-dms/base/table-view";
import { expect } from "chai";
import { listWithSearch } from "../../implementations/dms-base/table-view";
import { defined } from "../helpers/defined";
import { requestContextFixture } from "../helpers/request-context";
import { userFixture } from "../helpers/user-fixture";

const SCHEMA = "date-span-filters";
const TABLE = "date_span_filters";

const STAY = new DefaultDataTypes.DateType({ range: true });
const VISITS = new DefaultDataTypes.DateType({ multiple: true });

@RegisterTable(TABLE, SCHEMA)
class Booking extends Table {
  @Field("string") declare name: string;
  @Field("any") declare stay?: { start: Date; end: Date };
  @Field("any") declare visits?: Date[];
}

class BookingModel extends BasicDataModel(Booking, TABLE) {}

class BookingAPI extends DataController(
  Booking,
  {},
  Controller("/date-span-filters"),
) {
  @ModelReference() @Model(BookingModel) declare model: BookingModel;

  @Listable() @Access(AccessMode.ReadWrite) declare name: string;

  @Listable()
  @Column({ name: "Stay", type: STAY, filterable: true })
  @Access(AccessMode.ReadWrite)
  declare stay?: { start: Date; end: Date };

  @Listable()
  @Column({ name: "Visits", type: VISITS, filterable: true })
  @Access(AccessMode.ReadWrite)
  declare visits?: Date[];
}

const january = (day: number, time = "00:00") =>
  new Date(`2026-01-${String(day).padStart(2, "0")}T${time}:00.000Z`);

const BOOKINGS: Pick<Booking, "name" | "stay" | "visits">[] = [
  {
    name: "10 to 20",
    stay: { start: january(10), end: january(20, "18:00") },
    visits: [january(1), january(15, "09:30")],
  },
  {
    name: "12 to 14",
    stay: { start: january(12), end: january(14) },
    visits: [january(10)],
  },
  {
    name: "1 to 5",
    stay: { start: january(1), end: january(5) },
    visits: [january(20), january(30)],
  },
  {
    name: "5 to 12",
    stay: { start: january(5), end: january(12) },
    visits: [],
  },
  { name: "25 to 30", stay: { start: january(25), end: january(30) } },
  { name: "none" },
];

const user = userFixture({ _id: "date-span-filters" });

describe("[integration] the filters of a column that holds a range of dates, or several", () => {
  let controller: BookingAPI;

  before(async () => {
    await RegisterSchema(SCHEMA);
    controller = new BookingAPI();
    controller.model = new BookingModel(defined(Schema.get(SCHEMA)).instance());
    for (const booking of BOOKINGS)
      await controller.model.insert(Object.assign(new Booking(), booking));
  });

  async function listed(field: string, mode: string, value: string) {
    const { results } = await listWithSearch(
      controller,
      requestContextFixture(),
      { filters: { [field]: [value, mode] } },
      user,
    );
    return results.map((row) => row.name);
  }

  const EVERY_STAY = ["10 to 20", "12 to 14", "1 to 5", "5 to 12", "25 to 30"];
  const stays: [mode: string, value: string, names: string[]][] = [
    ["is", "2026-01-10,2026-01-20", ["10 to 20"]],
    ["is", "2026-01-10", []],
    ["less_than", "2026-01-12", ["1 to 5"]],
    ["greater_than", "2026-01-10", ["12 to 14", "25 to 30"]],
    [
      "is_between",
      "2026-01-05,2026-01-20",
      ["10 to 20", "12 to 14", "5 to 12"],
    ],
    ["is_empty", "", ["none"]],
    ["is_not_empty", "", EVERY_STAY],
  ];
  for (const [mode, value, names] of stays) {
    it(`lists ${names.length} ranges for ${mode} "${value}" (fails when the range is read as one date)`, async () => {
      expect(await listed("stay", mode, value)).to.have.members(names);
    });
  }

  const visits: [mode: string, value: string, names: string[]][] = [
    ["is", "2026-01-10", ["12 to 14"]],
    ["is", "2026-01-15,2026-01-30", ["10 to 20", "1 to 5"]],
    ["less_than", "2026-01-10", ["10 to 20"]],
    ["greater_than", "2026-01-15", ["1 to 5"]],
    ["is_between", "2026-01-15,2026-01-20", ["10 to 20", "1 to 5"]],
    ["is_empty", "", ["25 to 30", "none"]],
  ];
  for (const [mode, value, names] of visits) {
    it(`lists ${names.length} lists of dates for ${mode} "${value}" (fails when the list is read as one date)`, async () => {
      expect(await listed("visits", mode, value)).to.have.members(names);
    });
  }
});
