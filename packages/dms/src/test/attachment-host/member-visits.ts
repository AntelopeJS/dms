import {
  BasicDataModel,
  Field,
  RegisterTable,
  Table,
} from "@antelopejs/interface-database-decorators";
import { CORE_SCHEMA_NAME } from "@antelopejs/interface-dms/constants";
import {
  EventField,
  Filterable,
  RegisterEventRollup,
  RegisterEventStream,
  TimeField,
  WorkspaceEvent,
} from "@antelopejs/interface-event-store";

const BADGES_TABLE = "member-badges";

/** The row a module keeps for each member. */
@RegisterTable(BADGES_TABLE, CORE_SCHEMA_NAME)
export class MemberBadge extends Table {
  @Field("string") declare memberId: string;
}

export class MemberBadgeModel extends BasicDataModel(
  MemberBadge,
  BADGES_TABLE,
) {}

/** The log the same module keeps of what each member opened. */
@RegisterEventStream("member_visits", { retention: "forever" })
export class MemberVisit extends WorkspaceEvent {
  @TimeField() declare at: Date;

  @Filterable()
  @EventField("string")
  declare memberId: string;
}

/** The figures of the log, which outlive its events. */
export const MemberVisitDays = RegisterEventRollup(
  MemberVisit,
  "member_visit_days",
  {
    every: "day",
    groupBy: { member: "memberId" },
    figures: { visits: "count" },
    retention: "forever",
  },
);
